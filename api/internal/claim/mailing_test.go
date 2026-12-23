package claim_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	boxCourt       = "2"
	boxOther       = "7"
	boxCorrected   = "11A"
	labelCorrected = "Any other correction of a paid Claim"
	boxAudit       = "11B"
	boxReplaced    = "11C"
	boxDisaster    = "15"
	mailedDay      = "2027-06-09"
	stepMailed     = "mailed"
)

func (e *env) mail(claimID string, want int, body claim.MailingRequest) {
	e.T.Helper()
	e.act(claimID, stepMailed, want, reqtest.JSON(body))
}

func courtMailing() claim.MailingRequest {
	return claim.MailingRequest{DelayReason: boxCourt, DelayEndedOn: letterDay, MailedOn: mailedDay}
}

func reasonOf(t *testing.T, v claim.View, code string) claim.LateReason {
	t.Helper()
	for _, r := range v.Late.Reasons {
		if r.Code == code {
			return r
		}
	}
	t.Fatalf("no reason %q in %+v", code, v.Late.Reasons)
	return claim.LateReason{}
}

func TestMailed_APaperReasonIsRecordedAsMailedAndSendsNothing(t *testing.T) {
	e := newEnv(t)
	v := e.lateDraft()
	if p := v.Late.Paper; p == nil || p.AccountField != "Field 32" || len(p.MailTo) != 2 || p.CorrectsNumber != "" {
		t.Fatalf("paper = %+v", p)
	}
	if r := reasonOf(t, v, boxCourt); !r.OnPaper || !r.Attach || r.Days != 30 {
		t.Fatalf("reason 2 = %+v", r)
	}
	if r := reasonOf(t, v, codeEligibility); r.OnPaper {
		t.Fatalf("reason 8 = %+v", r)
	}

	e.mail(v.ClaimID, http.StatusOK, courtMailing())
	e.mail(v.ClaimID, http.StatusOK, claim.MailingRequest{})
	e.drain()

	if e.submissions("pending")+e.submissions("sent") != 0 || len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != 0 {
		t.Fatal("a Claim that went on paper was sent electronically too")
	}
	if len(e.fake.Calls(clearinghouse.MethodCheckEligibility)) != 0 {
		t.Fatal("recording a mailing cost an eligibility check")
	}
	got := e.read(v.ClaimID)
	if got.Status != claim.StatusFrozen || got.ClaimStatus.State != claim.StateWithPayer || got.ClaimStatus.Since != "Jun 9, 2027" || got.Late != nil {
		t.Fatalf("claim = %+v", got.ClaimStatus)
	}
	if s := got.Submission; s == nil || s.MailedOn != mailedDay || s.RecordedOn != mailedDay || s.DelayReason != "A court case" || s.RequestedBy == "" || s.CanSendAgain {
		t.Fatalf("submission = %+v", got.Submission)
	}
	if testdb.Scalar[string](t, e.DB.Admin, `SELECT delay_reason || ' ' || delay_ended_on || ' ' || mailed_on || ' ' || recorded_by FROM claim_paper_filings`) !=
		"2 "+letterDay+" "+mailedDay+" "+e.Staff.ID {
		t.Fatal("the mailing was not kept as given")
	}
	if e.activityCount("claim_mailed") != 1 || testdb.Scalar[string](t, e.DB.Admin, `SELECT actor_staff_id::text FROM activity WHERE action = 'claim_mailed'`) != e.Staff.ID ||
		!testdb.Scalar[bool](t, e.DB.Admin, `SELECT diff ? 'enc' FROM activity WHERE action = 'claim_mailed'`) {
		t.Fatal("the mailing is not one sealed entry with who recorded it")
	}
}

func TestMailed_ThePayersAnswerFindsTheClaimByItsNumber(t *testing.T) {
	e := newEnv(t)
	v := e.lateDraft()
	e.mail(v.ClaimID, http.StatusOK, courtMailing())

	e.remit("TRN-P1", paying(v.PatientControlNumber, 8437))

	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StatePaid {
		t.Fatalf("status = %+v", st)
	}
}

func TestMailed_IsRefusedUntilWhatIsRecordedHolds(t *testing.T) {
	e := newEnv(t)
	v := e.lateDraft()
	for name, body := range map[string]claim.MailingRequest{
		"no reason":                      {DelayEndedOn: letterDay, MailedOn: mailedDay},
		"a reason for a correction":      {DelayReason: codeRejected, DelayEndedOn: letterDay, MailedOn: mailedDay},
		"a reason DoulaCloud can send":   {DelayReason: codeEligibility, DelayEndedOn: letterDay, MailedOn: mailedDay},
		"no day it was mailed":           {DelayReason: boxCourt, DelayEndedOn: letterDay},
		"a mailing still to come":        {DelayReason: boxCourt, DelayEndedOn: letterDay, MailedOn: "2027-06-10"},
		"no day the delay ended":         {DelayReason: boxCourt, MailedOn: mailedDay},
		"mailed before the delay ended":  {DelayReason: boxCourt, DelayEndedOn: "2027-06-05", MailedOn: "2027-06-04"},
		"mailed after the reason's days": {DelayReason: boxCourt, DelayEndedOn: "2027-05-09", MailedOn: mailedDay},
	} {
		t.Run(name, func(*testing.T) { e.mail(v.ClaimID, http.StatusBadRequest, body) })
	}
	e.send(v.ClaimID, http.StatusBadRequest, claim.SendRequest{DelayReason: boxCourt, DelayEndedOn: letterDay})
	if e.activityCount("claim_mailed") != 0 || e.read(v.ClaimID).Status != claim.StatusDraft {
		t.Fatal("a refused mailing was recorded")
	}
}

func TestMailed_MayBeRecordedAfterTheReasonsDaysWhenItWentInTime(t *testing.T) {
	e := newEnv(t)
	v := e.lateDraft()
	e.moveTo(day91.AddDate(0, 0, 40))

	e.mail(v.ClaimID, http.StatusOK, courtMailing())
}

func TestMailed_IsNotForAClaimInTimeOrOneStillStopped(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.mail(v.ClaimID, http.StatusConflict, courtMailing())

	e.moveTo(day91)
	e.Exec(`DELETE FROM practice_claim_charges`)
	e.mail(v.ClaimID, http.StatusConflict, courtMailing())
}

func TestMailed_NeedsNoClearinghouseEnrollment(t *testing.T) {
	e := newEnv(t)
	v := e.lateDraft()
	e.Exec(`DELETE FROM payer_enrollments`)

	e.mail(v.ClaimID, http.StatusOK, courtMailing())
}

func TestMailed_AClaimThatDidNotGetThroughCanGoOnPaper(t *testing.T) {
	e := newEnv(t)
	v := e.waitedPastDay90()

	e.mail(v.ClaimID, http.StatusOK, courtMailing())

	if s := e.read(v.ClaimID).Submission; s.MailedOn != mailedDay || s.CanSendAgain {
		t.Fatalf("submission = %+v", s)
	}
}

func TestMailed_IsRefusedForNoClaimAndWithoutACertificationStatement(t *testing.T) {
	e := newEnv(t)
	e.mail("00000000-0000-0000-0000-000000000000", http.StatusNotFound, courtMailing())
	v := e.waitedPastDay90()
	e.Exec(`UPDATE certification_statements SET group_npi = '1999999984' WHERE group_npi IS NOT NULL`)

	e.mail(v.ClaimID, http.StatusConflict, courtMailing())
}

func TestMailed_ACorrectionNamesThePaidClaimAndUsesATry(t *testing.T) {
	e := newEnv(t)
	draft := e.lateCorrection()
	if draft.Late.Paper.CorrectsNumber == "" || reasonOf(t, draft, boxCorrected).Label != labelCorrected {
		t.Fatalf("late = %+v", draft.Late)
	}
	left := *draft.ClaimStatus.TriesLeft

	e.mail(draft.ClaimID, http.StatusOK, claim.MailingRequest{DelayReason: boxCorrected, DelayEndedOn: "2027-06-01", MailedOn: "2027-06-19"})

	got := e.read(draft.ClaimID)
	if got.Submission.DelayReason != labelCorrected {
		t.Fatalf("submission = %+v", got.Submission)
	}
	e.remit("TRN-P2", remitted("4", got.PatientControlNumber, "TCN-9", 0, otherDenial))
	if after := e.read(draft.ClaimID).ClaimStatus.TriesLeft; after == nil || *after != left-1 {
		t.Fatalf("corrections left = %v, want %d", after, left-1)
	}
}

// billedAgain is a new draft for care whose first Claim was paid, then
// withdrawn.
func (e *env) billedAgain() claim.View {
	e.T.Helper()
	paid := e.partlyPaid()
	e.void(paid.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()
	e.acknowledge(e.read(paid.ClaimID).PatientControlNumber, accepted())
	return e.draft(testdb.Scalar[string](e.T, e.DB.Admin, `SELECT id::text FROM visits`))
}

func TestMailed_AReplacementGivesTheWithdrawnClaimsNumber(t *testing.T) {
	e := newEnv(t)
	second := e.billedAgain()
	number := testdb.Scalar[string](t, e.DB.Admin, `SELECT payer_claim_number FROM claim_versions WHERE frequency_code = '8'`)
	e.moveTo(day91)

	v := e.read(second.ClaimID)
	for _, box := range []string{boxAudit, boxReplaced} {
		if r := reasonOf(t, v, box); r.Number != number || r.NumberLabel == "" || r.Days != 60 {
			t.Fatalf("reason %s = %+v, want number %q", box, r, number)
		}
	}
}

func TestMailed_AMailedClaimIsOneThePayerHas(t *testing.T) {
	e := newEnv(t)
	first := e.draft(e.visit(visitDay, 45))
	second := e.draft(e.visit("2027-03-12", 45))
	e.moveTo(day91.AddDate(0, 0, 3))
	if reasonOf(t, e.read(second.ClaimID), codeUnknown).OnPaper {
		t.Fatal("reason 1 goes on paper")
	}

	e.mail(first.ClaimID, http.StatusOK, courtMailing())

	v := e.wantOffered(second.ClaimID, codeEnrollment, codeEligibility)
	if r := reasonOf(t, v, boxCorrected); r.Label != "A Medicaid plan paid, then took the money back" {
		t.Fatalf("reason 11A on a first Claim = %+v", r)
	}
	for _, box := range []string{boxOther, boxDisaster} {
		if r := reasonOf(t, v, box); !r.Attach || r.Days != 30 {
			t.Fatalf("reason %s = %+v", box, r)
		}
	}
}
