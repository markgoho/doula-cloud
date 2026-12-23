package claim_test

import (
	"encoding/json/v2"
	"maps"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	noMailing       = "00000000-0000-0000-0000-000000000000"
	stepAgain       = "mailed-again"
	actionMailFix   = "claim_mailing_corrected"
	labelCourt      = "A court case"
	labelInsurer    = "Medicare or another insurer decided late"
	secondMailing   = "2027-06-18"
	lastDayOfCare   = "2029-03-10"
	inTimeMailing   = "2029-03-09"
	inTimeCause     = "2029-03-01"
	pastTwoYearsDay = "2029-03-11"
	earlyVisitDay   = "2027-03-01"
	denialDay       = "2027-06-01"
	labelCourtOrder = "A court order to pay"
	insurerDay      = "2027-05-25"
	correctionEnds  = "2027-07-31"
)

// day100 is 2027-06-18 in New York.
var day100 = time.Date(2027, 6, 18, 16, 0, 0, 0, time.UTC)

func (e *env) mailAgain(claimID string, want int, body claim.MailingRequest) {
	e.T.Helper()
	e.act(claimID, stepAgain, want, reqtest.JSON(body))
}

func (e *env) correctMailing(claimID, mailingID string, want int, body claim.MailingRequest) {
	e.T.Helper()
	e.act(claimID, "mailings/"+mailingID+"/correct", want, reqtest.JSON(body))
}

func (e *env) mailings(claimID string) []claim.Mailing {
	e.T.Helper()
	return e.read(claimID).Submission.Mailings
}

func (e *env) mailed() claim.View {
	e.T.Helper()
	v := e.lateDraft()
	e.mail(v.ClaimID, http.StatusOK, courtMailing())
	return e.read(v.ClaimID)
}

func (e *env) wantPaid(claimID, pcn string) {
	e.T.Helper()
	e.remit("TRN-M1", paying(pcn, 8437))
	if st := e.read(claimID).ClaimStatus; st.State != claim.StatePaid {
		e.T.Fatalf("the payer's answer did not find the Claim: %+v", st)
	}
}

// entryOf is the newest entry of an action as the Practice's Activity gives it.
func (e *env) entryOf(action string) activityfeed.PracticeEntry {
	e.T.Helper()
	feed := reqtest.Expect[activityfeed.PracticeListResponse](e.T, http.MethodGet, e.PracticeURL("/activity?engagement="+e.Engagement.ID), http.StatusOK, e.SignedIn)
	for _, entry := range feed.Items {
		if entry.Action == action {
			return entry
		}
	}
	e.T.Fatalf("Activity has no %s", action)
	return activityfeed.PracticeEntry{}
}

func plainValues(entry activityfeed.PracticeEntry) map[string]any {
	values := map[string]any{}
	for key, value := range entry.Facts.Values {
		values[key] = value
	}
	return values
}

func TestMailings_ASecondMailingKeepsBothAndTheNewestCounts(t *testing.T) {
	e := newEnv(t)
	v := e.mailed()
	if v.Mailing == nil || !v.Mailing.Again || v.Mailing.LastDay != "" || v.Mailing.Before == nil || v.Mailing.After != nil {
		t.Fatalf("mailing = %+v", v.Mailing)
	}
	e.moveTo(day100)
	next := courtMailing()
	e.mailAgain(v.ClaimID, http.StatusBadRequest, next)
	next.MailedOn = secondMailing

	e.mailAgain(v.ClaimID, http.StatusOK, next)

	got := e.read(v.ClaimID)
	all := got.Submission.Mailings
	if len(all) != 2 || all[0].Says.MailedOn != secondMailing || all[1].Says.MailedOn != mailedDay || all[1].Says.RecordedByName == "" {
		t.Fatalf("mailings = %+v", all)
	}
	if got.ClaimStatus.Since != "Jun 18, 2027" || got.Submission.MailedOn != secondMailing || got.Submission.RecordedOn != secondMailing {
		t.Fatalf("status = %+v, submission = %+v", got.ClaimStatus, got.Submission)
	}
	if e.activityCount("claim_mailed") != 2 {
		t.Fatal("Activity does not hold both mailings")
	}
	e.wantPaid(v.ClaimID, v.PatientControlNumber)
	next.MailedOn = "2027-06-17"
	e.mailAgain(v.ClaimID, http.StatusConflict, next)
}

func TestMailings_OnlyAMailedClaimIsMailedAgain(t *testing.T) {
	e := newEnv(t)
	e.mailAgain(noMailing, http.StatusNotFound, courtMailing())
	v := e.lateDraft()
	e.mailAgain(v.ClaimID, http.StatusConflict, courtMailing())
	e.correctMailing(v.ClaimID, noMailing, http.StatusNotFound, courtMailing())
	e.correctMailing(noMailing, noMailing, http.StatusNotFound, courtMailing())
}

func TestMailings_ASecondMailingNeedsTheReasonsDaysAndACertificationStatement(t *testing.T) {
	e := newEnv(t)
	v := e.mailed()
	e.moveTo(day100.AddDate(0, 0, 2))
	late := courtMailing()
	late.MailedOn = "2027-06-20"
	e.mailAgain(v.ClaimID, http.StatusBadRequest, late)

	e.Exec(`UPDATE certification_statements SET group_npi = '1999999984' WHERE group_npi IS NOT NULL`)
	late.MailedOn = secondMailing
	e.mailAgain(v.ClaimID, http.StatusConflict, late)
}

func TestMailings_ACorrectionKeepsWhatItSaidBeforeAndWhoChangedIt(t *testing.T) {
	e := newEnv(t)
	v := e.mailed()
	id := v.Submission.Mailings[0].MailingID
	e.moveTo(day100)
	fixed := claim.MailingRequest{DelayReason: boxOther, DelayEndedOn: insurerDay, MailedOn: afterOrderDay}

	e.correctMailing(v.ClaimID, id, http.StatusOK, fixed)
	e.correctMailing(v.ClaimID, id, http.StatusOK, fixed)

	got := e.read(v.ClaimID)
	all := got.Submission.Mailings
	if len(all) != 1 || len(all[0].Before) != 1 || all[0].MailingID != id {
		t.Fatalf("mailings = %+v", all)
	}
	says, before := all[0].Says, all[0].Before[0]
	if says.MailedOn != afterOrderDay || says.DelayReason != labelInsurer || says.DelayReasonCode != boxOther || says.DelayEndedOn != insurerDay ||
		says.RecordedOn != secondMailing || says.RecordedByName == "" {
		t.Fatalf("says = %+v", says)
	}
	if before.MailedOn != mailedDay || before.DelayReason != labelCourt || before.DelayEndedOn != letterDay || before.RecordedOn != mailedDay {
		t.Fatalf("before = %+v", before)
	}
	if got.ClaimStatus.Since != "Jun 10, 2027" || got.PatientControlNumber != v.PatientControlNumber || got.Version != v.Version {
		t.Fatalf("claim = %+v", got.ClaimStatus)
	}
	if e.activityCount(actionMailFix) != 1 || e.activityCount("claim_mailed") != 1 ||
		!testdb.Scalar[bool](t, e.DB.Admin, `SELECT diff ? 'enc' AND actor_staff_id = $1 FROM activity WHERE action = 'claim_mailing_corrected'`, e.Staff.ID) {
		t.Fatal("the correction is not one sealed entry with who made it")
	}
	want := map[string]any{"mailedOnBefore": mailedDay, "mailedOnAfter": afterOrderDay, "delayReasonBefore": labelCourt, "delayReasonAfter": labelInsurer,
		"delayEndedOnBefore": letterDay, "delayEndedOnAfter": insurerDay}
	if entry := e.entryOf(actionMailFix); entry.ActorName == "" || entry.Facts == nil || entry.Facts.Kind != activity.DetailMailing || !maps.Equal(plainValues(entry), want) {
		t.Fatalf("entry = %+v, facts = %+v, want %v", entry, entry.Facts, want)
	}

	fixed.MailedOn = "2027-06-11"
	e.correctMailing(v.ClaimID, id, http.StatusOK, fixed)
	if all := e.mailings(v.ClaimID); len(all[0].Before) != 2 || all[0].Before[0].MailedOn != afterOrderDay {
		t.Fatalf("mailings = %+v", all)
	}
	e.wantPaid(v.ClaimID, v.PatientControlNumber)
	fixed.MailedOn = "2027-06-12"
	e.correctMailing(v.ClaimID, id, http.StatusOK, fixed)
}

func TestMailings_ACorrectionIsHeldToTheSameChecks(t *testing.T) {
	e := newEnv(t)
	v := e.mailed()
	e.moveTo(day100)
	again := courtMailing()
	again.MailedOn = secondMailing
	e.mailAgain(v.ClaimID, http.StatusOK, again)
	id := e.mailings(v.ClaimID)[0].MailingID

	for name, change := range map[string]func(*claim.MailingRequest){
		"the other mailing's day":    func(r *claim.MailingRequest) { r.MailedOn = mailedDay },
		"a day to come":              func(r *claim.MailingRequest) { r.MailedOn = "2027-06-19" },
		"no day":                     func(r *claim.MailingRequest) { r.MailedOn = "" },
		"a day before the care":      func(r *claim.MailingRequest) { r.DelayEndedOn, r.MailedOn = earlyVisitDay, "2027-03-09" },
		"a reason DoulaCloud sends":  func(r *claim.MailingRequest) { r.DelayReason = codeEligibility },
		"a delay that ended too far": func(r *claim.MailingRequest) { r.DelayEndedOn = "2027-05-01" },
	} {
		t.Run(name, func(*testing.T) {
			req := again
			change(&req)
			e.correctMailing(v.ClaimID, id, http.StatusBadRequest, req)
		})
	}
}

func TestMailings_ACorrectedDayAfterTwoYearsNeedsTheCause(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.moveSigned(overTwo.AddDate(0, 0, -1))
	e.mail(v.ClaimID, http.StatusOK, claim.MailingRequest{DelayReason: boxCourt, DelayEndedOn: inTimeCause, MailedOn: inTimeMailing})
	e.moveTo(overTwo)
	got := e.read(v.ClaimID)
	if q := got.Mailing; q == nil || q.LastDay != lastDayOfCare || q.Before == nil || q.Before.ForReview != nil || q.After == nil || q.After.ForReview == nil {
		t.Fatalf("mailing = %+v", q)
	}
	fixed := claim.MailingRequest{DelayReason: boxCourt, DelayEndedOn: causeDay, MailedOn: pastTwoYearsDay}
	id := got.Submission.Mailings[0].MailingID
	e.correctMailing(v.ClaimID, id, http.StatusBadRequest, fixed)
	fixed.ReviewCause = causeCourt

	e.correctMailing(v.ClaimID, id, http.StatusOK, fixed)

	if s := e.mailings(v.ClaimID)[0]; s.Says.ReviewCause != labelCourtOrder || s.Before[0].ReviewCause != "" {
		t.Fatalf("mailing = %+v", s)
	}
}

func TestMailings_AClaimMailedInTimeIsRecordedAfterTwoYears(t *testing.T) {
	e := newEnv(t)
	v := e.overTwoYears()
	q := v.Mailing
	if q == nil || q.LastDay != lastDayOfCare || q.Again || q.After != nil || q.Before == nil || q.Before.ForReview != nil {
		t.Fatalf("mailing = %+v", q)
	}

	e.mail(v.ClaimID, http.StatusOK, claim.MailingRequest{DelayReason: boxCourt, DelayEndedOn: inTimeCause, MailedOn: inTimeMailing})

	got := e.read(v.ClaimID)
	if s := got.Submission; s.MailedOn != inTimeMailing || s.RecordedOn != pastTwoYearsDay || s.ReviewCause != "" {
		t.Fatalf("submission = %+v", s)
	}
	e.wantPaid(v.ClaimID, v.PatientControlNumber)
}

func TestMailings_CareBilledAgainAndMailedInTimeIsRecordedAfterTwoYears(t *testing.T) {
	e := newEnv(t)
	second := e.billedAgain()
	e.moveSigned(overTwo)
	req := claim.MailingRequest{DelayReason: boxCourt, DelayEndedOn: inTimeCause, MailedOn: pastTwoYearsDay}
	e.mail(second.ClaimID, http.StatusBadRequest, req)
	req.MailedOn = lastDayOfCare

	e.mail(second.ClaimID, http.StatusOK, req)

	if q := e.read(second.ClaimID).Mailing; q == nil || q.LastDay != lastDayOfCare || q.After != nil {
		t.Fatalf("mailing = %+v", q)
	}
	e.wantPaid(second.ClaimID, second.PatientControlNumber)
}

func TestMailings_ACorrectionMailedInTimeIsRecordedAfterItsSixtyDays(t *testing.T) {
	e := newEnv(t)
	draft := e.lateCorrection()
	e.moveTo(time.Date(2027, 8, 15, 16, 0, 0, 0, time.UTC))
	v := e.read(draft.ClaimID)
	if v.ClaimStatus.State != claim.StateCannotSend || v.Mailing == nil || v.Mailing.LastDay != correctionEnds {
		t.Fatalf("status = %+v, mailing = %+v", v.ClaimStatus, v.Mailing)
	}
	req := claim.MailingRequest{DelayReason: boxCorrected, DelayEndedOn: "2027-06-15", MailedOn: "2027-08-01"}
	e.mail(v.ClaimID, http.StatusBadRequest, req)
	req.MailedOn = correctionEnds

	e.mail(v.ClaimID, http.StatusOK, req)

	req.MailedOn = "2027-08-02"
	e.mailAgain(v.ClaimID, http.StatusBadRequest, req)
	e.wantPaid(v.ClaimID, v.PatientControlNumber)
}

func TestMailings_ADeniedClaimMailedAgainInTimeIsRecordedAfterTwoYears(t *testing.T) {
	e := newEnv(t)
	draft := e.correct(e.deniedOn(inTimeCause, otherDenial).ClaimID)
	e.moveSigned(time.Date(2029, 5, 5, 16, 0, 0, 0, time.UTC))
	if q := e.read(draft.ClaimID).Mailing; q == nil || q.LastDay != lastDayOfCare {
		t.Fatalf("mailing = %+v", q)
	}

	e.mail(draft.ClaimID, http.StatusOK, claim.MailingRequest{DelayReason: boxCourt, DelayEndedOn: inTimeCause, MailedOn: inTimeMailing})

	e.wantPaid(draft.ClaimID, e.read(draft.ClaimID).PatientControlNumber)
}

func TestMailings_ACorrectionWithNoTriesLeftIsNotOffered(t *testing.T) {
	e := newEnv(t)
	draft := e.lateCorrection()
	e.moveTo(time.Date(2027, 8, 15, 16, 0, 0, 0, time.UTC))
	e.Exec(`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, created_by, created_at, corrects_version_id, payer_claim_number, status, frozen_at, frozen_by)
	        SELECT practice_id, claim_id, version + 10 * n, '7', 'SPENT' || n, created_by, created_at, corrects_version_id, payer_claim_number, 'frozen', created_at, created_by
	          FROM claim_versions, generate_series(1, 2) n WHERE id = $1`, draft.VersionID)
	e.Exec(`UPDATE claim_versions SET version = version + 100 WHERE id = $1`, draft.VersionID)
	e.Exec(`INSERT INTO claim_paper_filings (practice_id, claim_id, version_id, delay_reason, delay_ended_on, mailed_on, recorded_by, recorded_at)
	        SELECT practice_id, claim_id, id, '11A', '2027-06-01', '2027-06-20', created_by, created_at FROM claim_versions WHERE patient_control_number LIKE 'SPENT%'`)

	if v := e.read(draft.ClaimID); v.Mailing != nil || *v.ClaimStatus.TriesLeft != 0 {
		t.Fatalf("mailing = %+v, status = %+v", v.Mailing, v.ClaimStatus)
	}
}

func TestMailings_AClaimWithAVisitMovedAheadIsNotRecordedAsMailed(t *testing.T) {
	e := newEnv(t)
	v := e.lateDraft()
	e.Exec(`UPDATE visits SET started_at = NULL, duration_minutes = NULL, scheduled_at = $2 WHERE id = $1`, v.Lines[0].VisitID, day100)

	e.mail(v.ClaimID, http.StatusConflict, courtMailing())
}

func TestMailings_AClaimThePayerTookElectronicallyIsNotRecordedAsMailed(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.moveTo(overTwo)
	e.mail(v.ClaimID, http.StatusConflict, courtMailing())
}

func TestMailings_ADayBeforeTheFilingWindowEndedCountsAsTheFirstLateOne(t *testing.T) {
	e := newEnv(t)
	v := e.lateDraft()
	req := courtMailing()
	req.MailedOn = denialDay

	e.mail(v.ClaimID, http.StatusOK, req)
}

func TestMailingFacts_AreWhatChangedInPlainWords(t *testing.T) {
	diff, err := json.Marshal(map[string]any{
		"payerId": medicaidNY, "frequencyCode": "1", "patientControlNumber": "PCN",
		"before": map[string]string{"mailedOn": mailedDay, "delayReason": boxCourt, "delayEndedOn": letterDay, "reviewCause": ""},
		"after":  map[string]string{"mailedOn": secondMailing, "delayReason": boxOther, "delayEndedOn": denialDay, "reviewCause": causeCourt},
	})
	if err != nil {
		t.Fatal(err)
	}
	got := claim.MailingFacts(diff)
	want := map[string]string{
		"mailedOnBefore": mailedDay, "mailedOnAfter": secondMailing, "delayReasonBefore": labelCourt, "delayReasonAfter": labelInsurer,
		"reviewCauseBefore": "", "reviewCauseAfter": labelCourtOrder, "delayEndedOnBefore": letterDay, "delayEndedOnAfter": denialDay,
	}
	if len(got) != len(want) {
		t.Fatalf("facts = %v", got)
	}
	for key, value := range want {
		if got[key] != value {
			t.Errorf("%s = %q, want %q", key, got[key], value)
		}
	}
	if claim.MailingFacts([]byte("not json")) != nil {
		t.Error("a diff that is not one says something")
	}
}

func TestMailings_NothingIsRecordedWithoutTheClaimsAgreement(t *testing.T) {
	e := newEnv(t)
	v := e.mailed()
	e.Exec(`DELETE FROM activity WHERE practice_id = $1 AND subject_kind = 'practice' AND (action LIKE 'claims_agreement%' OR action LIKE 'baa%')`, e.Practice.ID)

	e.correctMailing(v.ClaimID, v.Submission.Mailings[0].MailingID, http.StatusConflict, courtMailing())
}
