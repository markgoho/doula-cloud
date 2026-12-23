package claim_test

import (
	"database/sql"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	heldFamily = "Okafor"
	heldBirth  = "1992-04-01"
	heldZIP    = "14604"
	heldMember = "AB12345C"
	msgEdits   = "Subscriber Okafor could not be read"

	payersBirth = "1992-04-10"
)

// payersName is the Client's name as the payer spells it.
var payersName = clearinghouse.Person{FirstName: "ADAEZE", LastName: "OKAFOR-BELL"}

func newErasableEnv(t *testing.T) *env {
	t.Helper()
	return newEnv(t, fixture.AlsoMounting(fixture.Routes(func(g *staffauth.GatedRouter, ir *idempotency.Router) {
		client.Mount(g, ir)
	})))
}

func (e *env) eraseHeld() {
	e.T.Helper()
	if e.eraseClient().Held == nil {
		e.T.Fatal("the Erasure held nothing for a submitted Claim")
	}
}

func (e *env) finishHold() {
	e.T.Helper()
	e.inPractice(func(tx *sql.Tx) error {
		_, _, err := client.FinishHoldsOfPractice(e.T.Context(), tx, e.Practice.ID, clock.Now(e.T.Context()))
		return err //nolint:wrapcheck // a test fails on it as it is
	})
}

func (e *env) cascadeErasure() {
	e.T.Helper()
	e.inPractice(func(tx *sql.Tx) error {
		_, err := client.Erase(e.T.Context(), tx, e.Practice.ID, e.Engagement.Client.ID, activity.SystemActor(), clock.Now(e.T.Context()))
		return err //nolint:wrapcheck // a test fails on it as it is
	})
}

func (e *env) inPractice(act func(tx *sql.Tx) error) {
	e.T.Helper()
	tx, err := e.DB.App.BeginTx(e.T.Context(), nil)
	if err != nil {
		e.T.Fatal(err)
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(e.T.Context(), `SELECT set_config('app.current_practice_id', $1, true)`, e.Practice.ID); err != nil {
		e.T.Fatal(err)
	}
	if err := act(tx); err != nil {
		e.T.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		e.T.Fatal(err)
	}
}

// payerSpells makes an Eligibility answer that spells the Client the payer's
// way, on every Payer period, as of the instant.
func (e *env) payerSpells(first, last, born string, at time.Time) {
	e.T.Helper()
	e.Exec(`INSERT INTO eligibility_checks (practice_id, engagement_id, payer_period_id, checked_at, date_of_service, clearinghouse_payer_id, outcome,
	                                        reported_first_name, reported_last_name, reported_date_of_birth, raw)
	        SELECT practice_id, engagement_id, id, $1, '2027-03-01', 'MCDNY', 'covered', $2, $3, NULLIF($4, '')::date, '\x7b7d' FROM payer_periods`,
		at, first, last, born)
}

func (e *env) wantFiledAsSpelled(born clearinghouse.Date) {
	e.T.Helper()
	if got := e.lastSubmission(); got.Subscriber != payersName || got.DateOfBirth != born {
		e.T.Fatalf("filed as %+v born %s, want %+v born %s", got.Subscriber, got.DateOfBirth, payersName, born)
	}
}

func (e *env) wantSubmittedAsHeld() clearinghouse.ClaimSubmission {
	e.T.Helper()
	got := e.lastSubmission()
	if got.Subscriber.LastName != heldFamily || got.Subscriber.FirstName == "" || got.Subscriber.FirstName == client.ErasedGivenName ||
		got.DateOfBirth != heldBirth || got.MemberID != heldMember || got.Gender != "F" || got.SubscriberAddress.PostalCode != heldZIP {
		e.T.Fatalf("subscriber = %+v, born %s, member %s, at %+v, want the held values", got.Subscriber, got.DateOfBirth, got.MemberID, got.SubscriberAddress)
	}
	return got
}

func (e *env) wantClearEntry(action, claimID, actor string) string {
	e.T.Helper()
	diff := testdb.Scalar[string](e.T, e.DB.Admin, `SELECT diff::text FROM activity WHERE action = $1 AND subject_id = $2 ORDER BY created_at DESC, id DESC LIMIT 1`, action, e.Engagement.ID)
	by := testdb.Scalar[*string](e.T, e.DB.Admin, `SELECT actor_staff_id::text FROM activity WHERE action = $1 AND subject_id = $2 ORDER BY created_at DESC, id DESC LIMIT 1`, action, e.Engagement.ID)
	if !strings.Contains(diff, claimID) || !strings.Contains(diff, `"clientErased": true`) {
		e.T.Fatalf("%s = %s, want the Claim named in the clear", action, diff)
	}
	for _, held := range []string{heldFamily, heldBirth, heldMember, reasonWithdraw, msgEdits} {
		if strings.Contains(diff, held) {
			e.T.Fatalf("%s = %s, which holds %q", action, diff, held)
		}
	}
	if actor == "" && by != nil || actor != "" && (by == nil || *by != actor) {
		e.T.Fatalf("%s was by %v, want %q", action, by, actor)
	}
	return diff
}

func (e *env) wantErasedRefusal(claimID, step string, body any) {
	e.T.Helper()
	refused := reqtest.Expect[apierr.APIError](e.T, http.MethodPost, e.base()+"/"+claimID+"/"+step, http.StatusConflict, e.SignedIn, reqtest.JSON(body))
	if refused.Message != claim.MsgClientErased {
		e.T.Fatalf("%s refused with %q", step, refused.Message)
	}
}

func TestErased_ASubmissionQueuedBeforeTheErasureGoesWithTheHeldValues(t *testing.T) {
	e := newErasableEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.eraseHeld()

	e.drain()

	e.wantSubmittedAsHeld()
	if e.submissions("sent") != 1 {
		t.Fatal("the queued Claim was not marked sent")
	}
}

func TestErased_AQueuedSubmissionTheClearinghouseRefusesIsRecordedAndHoldsUpNothing(t *testing.T) {
	e := newErasableEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.eraseHeld()
	clearinghouse.Script(e.fake, clearinghouse.MethodSubmitClaim, clearinghouse.SubmissionReceipt{Problems: []string{msgEdits}}, nil)

	e.drain()

	e.wantClearEntry("claim_not_sent", v.ClaimID, "")
	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateCannotSend || st.Action != nil || !strings.Contains(st.Reason, claim.MsgClientErased) {
		t.Fatalf("status = %+v, want a Claim no payer saw closed", st)
	}
	e.wantWords(0)
	e.wantErasedRefusal(v.ClaimID, "refile", nil)
}

func TestErased_AQueuedSubmissionWithNothingHeldIsStoppedAndRecorded(t *testing.T) {
	e := newErasableEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.cascadeErasure()

	e.drain()

	if n := len(e.fake.Calls(clearinghouse.MethodSubmitClaim)); n != 0 {
		t.Fatalf("filed %d times for a Client erased with nothing held", n)
	}
	if e.submissions("dead_lettered") != 1 || e.submissions("pending") != 0 {
		t.Fatal("the submission was not stopped")
	}
	e.wantClearEntry("claim_send_failed", v.ClaimID, "")
	e.wantErasedRefusal(v.ClaimID, "send", claim.SendRequest{})
}

func TestErased_CheckStatusAsksWithTheHeldValuesAndKeepsTheAnswer(t *testing.T) {
	e := newErasableEnv(t)
	v := e.sentAndEnrolled()
	e.eraseHeld()

	e.payerSays(v, "P1")

	calls := e.fake.Calls(clearinghouse.MethodCheckClaimStatus)
	asked := calls[len(calls)-1].Arg.(clearinghouse.ClaimStatusRequest)
	if asked.Name.LastName != heldFamily || asked.Name.FirstName == client.ErasedGivenName || asked.DateOfBirth != heldBirth || asked.MemberID != heldMember {
		t.Fatalf("asked = %+v, want the held values", asked)
	}
	if st := e.read(v.ClaimID).ClaimStatus; st.LastCheck == nil {
		t.Fatalf("status = %+v, want the answer kept", st)
	}
	if diff := e.wantClearEntry("claim_status_checked", v.ClaimID, e.Staff.ID); !strings.Contains(diff, `"heldValues": true`) {
		t.Fatalf("entry = %s, want it to say held values were used", diff)
	}
}

func TestErased_AnUnsentDraftIsClosedAndNothingIsAskedOfThePayer(t *testing.T) {
	e := newErasableEnv(t)
	v := e.readyDraft()
	if held := e.eraseClient().Held; held != nil {
		t.Fatalf("held = %+v for a Claim never sent", held)
	}

	e.wantErasedRefusal(v.ClaimID, "send", claim.SendRequest{})

	if len(e.fake.Calls(clearinghouse.MethodCheckEligibility)) != 0 || e.count("claim_submissions") != 0 {
		t.Fatal("the payer was asked about an erased Client")
	}
	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateCannotSend || st.Label != "Can't be sent" || st.Action != nil || st.Reason != claim.MsgClientErased+"." {
		t.Fatalf("status = %+v", st)
	}
	list := reqtest.Expect[claim.ListResponse](t, http.MethodGet, e.base(), http.StatusOK, e.SignedIn)
	if list.Items[0].StatusState != claim.StateCannotSend {
		t.Fatalf("list = %+v, want the same standing as the Claim", list.Items[0])
	}
	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+v.ClaimID, http.StatusNoContent, e.SignedIn)
}

func TestErased_AFirstClaimIsNotDraftedEvenUnderAHoldForAnother(t *testing.T) {
	e := newErasableEnv(t)
	waiting := e.draft(e.visit("2027-03-12", 45))
	later := e.visit("2027-03-14", 45)
	e.sent()
	e.eraseHeld()

	e.draftRefused(http.StatusConflict, later)
	e.wantErasedRefusal(waiting.ClaimID, "send", claim.SendRequest{})
}

func TestErased_AClaimThePayerReturnedIsFiledAgainWithTheHeldValues(t *testing.T) {
	e := newErasableEnv(t)
	v := e.sent()
	e.acknowledge(v.PatientControlNumber, rejected("Wrong place"))
	e.eraseHeld()

	e.act(v.ClaimID, "refile", http.StatusOK)
	e.wantClearEntry("claim_refiled", v.ClaimID, e.Staff.ID)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()

	if got := e.wantSubmittedAsHeld(); got.PatientControlNumber != v.PatientControlNumber || got.Resubmission != nil {
		t.Fatalf("submission = %+v, want the same Claim filed again", got)
	}
	e.wantClearEntry("claim_submitted", v.ClaimID, e.Staff.ID)
}

func TestErased_ACorrectionIsOpenedChangedAndSentWithTheHeldValues(t *testing.T) {
	e := newErasableEnv(t)
	paid := e.partlyPaid()
	checks := len(e.fake.Calls(clearinghouse.MethodCheckEligibility))
	e.eraseHeld()

	draft := e.correct(paid.ClaimID)
	e.wantClearEntry("claim_corrected", paid.ClaimID, e.Staff.ID)
	two := 2
	e.editLine(paid.ClaimID, draft.Lines[0].LineID, http.StatusOK, claim.LineEdit{Units: &two})
	if diff := e.wantClearEntry("claim_line_changed", paid.ClaimID, e.Staff.ID); !strings.Contains(diff, `"field": "units"`) {
		t.Fatalf("entry = %s, want the field that changed", diff)
	}
	e.send(paid.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()

	got := e.wantSubmittedAsHeld()
	if got.Resubmission == nil || got.Resubmission.PayerClaimNumber != payerNumber || got.Lines[0].Units != 2 {
		t.Fatalf("submission = %+v, want the correction", got)
	}
	if n := len(e.fake.Calls(clearinghouse.MethodCheckEligibility)); n != checks {
		t.Fatalf("eligibility was asked %d more times about an erased Client", n-checks)
	}
	if diff := e.wantClearEntry("claim_submitted", paid.ClaimID, e.Staff.ID); !strings.Contains(diff, `"heldValues": true`) {
		t.Fatalf("entry = %s, want it to say held values were used", diff)
	}
}

func TestErased_ACorrectionOfAClaimSentWithoutAnAnswerStillNeedsTheSendersWord(t *testing.T) {
	e := newErasableEnv(t)
	e.unconfirmed()
	e.fake.Fail(clearinghouse.MethodCheckEligibility, &clearinghouse.Error{Kind: clearinghouse.Timeout, Message: msgSlow})
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{CoverageConfirmedElsewhere: true})
	e.drain()
	e.remit("TRN-1", paying(v.PatientControlNumber, 5000))
	e.eraseHeld()
	e.correct(v.ClaimID)

	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{CoverageConfirmedElsewhere: true})

	e.wantClearEntry("eligibility_override", v.ClaimID, e.Staff.ID)
	if dates := testdb.Scalar[string](t, e.DB.Admin, `SELECT override_dates::text FROM claim_submissions ORDER BY created_at DESC, id DESC LIMIT 1`); dates != "{"+visitDay+"}" {
		t.Fatalf("override dates = %s", dates)
	}
}

func TestErased_ACorrectionLineFilledAgainFromItsVisitKeepsItsRegionAndPayer(t *testing.T) {
	e := newErasableEnv(t)
	paid := e.partlyPaid()
	draft := e.correct(paid.ClaimID)
	e.eraseHeld()
	e.Exec(`UPDATE visits SET started_at = '2027-03-11T15:00:00Z', scheduled_at = '2027-03-11T15:00:00Z' WHERE id = $1`, draft.Lines[0].VisitID)

	e.refill(draft, 0, http.StatusOK)

	l := e.read(paid.ClaimID).Lines[0]
	if l.ServiceDate != "2027-03-11" || l.Region != restOfState || l.RegionPlace == nil || *l.RegionPlace != heldZIP || l.RateCents == nil {
		t.Fatalf("line = %+v, want it moved a day and priced where it was", l)
	}
	e.wantClearEntry("claim_line_changed", paid.ClaimID, e.Staff.ID)

	e.send(paid.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	if got := e.wantSubmittedAsHeld(); got.Resubmission == nil || got.Lines[0].ServiceDate != "2027-03-11" {
		t.Fatalf("submission = %+v, want the correction on its new day", got)
	}
}

func TestErased_AClaimWithThePayerSaysWhyItIsClosedOnceTheHoldIsFinished(t *testing.T) {
	e := newErasableEnv(t)
	v := e.sent()
	e.eraseHeld()
	e.finishHold()

	if st := e.read(v.ClaimID).ClaimStatus; st.Action != nil || st.CanVoid || strings.HasPrefix(st.Reason, " ") {
		t.Fatalf("status = %+v", st)
	}
}

func TestErased_ALiveClientsEntryIsSealedAndSaysNothingOfHeldValues(t *testing.T) {
	e := newErasableEnv(t)
	e.sent()

	diff := testdb.Scalar[string](t, e.DB.Admin, `SELECT diff::text FROM activity WHERE action = 'claim_submitted'`)
	if strings.Contains(diff, "heldValues") || strings.Contains(diff, "clientErased") {
		t.Fatalf("entry = %s", diff)
	}
}

func TestErased_ADroppedCorrectionIsRecorded(t *testing.T) {
	e := newErasableEnv(t)
	paid := e.partlyPaid()
	e.correct(paid.ClaimID)
	e.eraseHeld()

	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+paid.ClaimID, http.StatusNoContent, e.SignedIn)

	e.wantClearEntry("claim_correction_discarded", paid.ClaimID, e.Staff.ID)
}

func TestErased_APaidClaimIsWithdrawnWithTheHeldValues(t *testing.T) {
	e := newErasableEnv(t)
	paid := e.partlyPaid()
	e.eraseHeld()

	e.void(paid.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()

	if got := e.wantSubmittedAsHeld(); got.Resubmission == nil || !got.Resubmission.Void || got.Resubmission.PayerClaimNumber != payerNumber {
		t.Fatalf("submission = %+v, want the withdrawal", got)
	}
	if diff := e.wantClearEntry("claim_voided", paid.ClaimID, e.Staff.ID); !strings.Contains(diff, `"reasonNotKept": true`) {
		t.Fatalf("entry = %s, want it to say the reason was not kept", diff)
	}
	for _, feed := range []string{"/activity", "/activity?engagement=" + e.Engagement.ID} {
		page := reqtest.Expect[activityfeed.PracticeListResponse](t, http.MethodGet, e.PracticeURL(feed), http.StatusOK, e.SignedIn)
		if !slices.ContainsFunc(page.Items, func(i activityfeed.PracticeEntry) bool { return i.Action == "claim_voided" && i.ActorName == doulaName }) {
			t.Fatalf("%s = %+v, want the withdrawal and who made it", feed, page.Items)
		}
	}
}

func TestErased_NothingRunsOnceTheHoldIsFinished(t *testing.T) {
	e := newErasableEnv(t)
	paid := e.partlyPaid()
	e.eraseHeld()
	e.finishHold()

	st := e.read(paid.ClaimID).ClaimStatus
	if st.State != claim.StatePaidInPart || st.Action != nil || st.CanVoid || !strings.HasSuffix(st.Reason, claim.MsgClientErased+".") {
		t.Fatalf("status = %+v, want what was paid and nothing to do", st)
	}
	e.wantErasedRefusal(paid.ClaimID, "correct", nil)
	e.wantErasedRefusal(paid.ClaimID, "void", claim.VoidRequest{Reason: reasonWithdraw})
	e.wantErasedRefusal(paid.ClaimID, "check-status", nil)
	if n := len(e.fake.Calls(clearinghouse.MethodCheckClaimStatus)); n != 0 {
		t.Fatalf("the payer was asked %d times", n)
	}
}

func TestErased_AWithdrawalWaitingWhenTheHoldEndsIsStoppedAndRecorded(t *testing.T) {
	e := newErasableEnv(t)
	paid := e.partlyPaid()
	e.eraseHeld()
	e.void(paid.ClaimID, http.StatusOK, reasonWithdraw)
	e.finishHold()
	before := len(e.fake.Calls(clearinghouse.MethodSubmitClaim))

	e.drain()

	if n := len(e.fake.Calls(clearinghouse.MethodSubmitClaim)); n != before {
		t.Fatal("a withdrawal went with nothing held to send it with")
	}
	e.wantClearEntry("claim_send_failed", paid.ClaimID, "")
	if e.submissions("dead_lettered") != 1 {
		t.Fatal("the withdrawal was not stopped")
	}
}

func TestErased_AHeldClaimKeepsTheNameItWasFiledWithWhereThePayerSpelledItDifferently(t *testing.T) {
	e := newErasableEnv(t)
	clearinghouse.Script(e.fake, clearinghouse.MethodCheckEligibility, clearinghouse.EligibilityResult{
		Plans: []clearinghouse.Plan{{Name: "Medicaid", Active: true}},
		Name:  payersName, DateOfBirth: payersBirth, Raw: []byte(`{"name":"OKAFOR-BELL"}`),
	}, nil)
	v := e.sentAndEnrolled()
	e.wantFiledAsSpelled(payersBirth)
	e.payerSpells("ADA", "BELL", "1992-04-11", e.now.Add(time.Hour))
	e.eraseHeld()

	hold := reqtest.Expect[client.Hold](t, http.MethodGet, e.PracticeURL("/clients/"+e.Engagement.Client.ID+"/erasure-hold"), http.StatusOK, e.SignedIn)
	if len(hold.PayerSpellings) != 1 || *hold.PayerSpellings[0].GivenName != payersName.FirstName ||
		*hold.PayerSpellings[0].FamilyName != payersName.LastName || *hold.PayerSpellings[0].DateOfBirth != payersBirth {
		t.Fatalf("spellings = %+v, want the one the Claim was filed with", hold.PayerSpellings)
	}
	if kept := e.keptSpellings(); kept != payersName.LastName {
		t.Fatalf("kept %q, want only the spelling the Claim was filed with", kept)
	}

	e.payerSays(v, "P1")
	calls := e.fake.Calls(clearinghouse.MethodCheckClaimStatus)
	if asked := calls[len(calls)-1].Arg.(clearinghouse.ClaimStatusRequest); asked.Name != payersName || asked.DateOfBirth != payersBirth {
		t.Fatalf("asked about %+v born %s, want the Claim's own spelling", asked.Name, asked.DateOfBirth)
	}
	e.remit("TRN-1", paying(v.PatientControlNumber, 5000))
	e.correctAndSend(v)
	e.wantFiledAsSpelled(payersBirth)
	e.remit("TRN-2", paying(e.lastSubmission().PatientControlNumber, 5000))
	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()
	if got := e.lastSubmission(); got.Resubmission == nil || !got.Resubmission.Void {
		t.Fatalf("submission = %+v, want the withdrawal", got)
	}
	e.wantFiledAsSpelled(payersBirth)

	e.finishHold()
	if kept := e.keptSpellings(); kept != "" {
		t.Fatalf("kept %q once the hold was finished", kept)
	}
}

// keptSpellings is every surname an Eligibility check still holds.
func (e *env) keptSpellings() string {
	e.T.Helper()
	if n := testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM eligibility_checks WHERE raw IS NOT NULL`); n != 0 {
		e.T.Fatalf("%d raw Eligibility responses outlived the Erasure", n)
	}
	return testdb.Scalar[string](e.T, e.DB.Admin, `SELECT COALESCE(string_agg(DISTINCT reported_last_name, ','), '') FROM eligibility_checks`)
}

func TestErased_AClaimStillQueuedGoesWithThePayersNewestSpelling(t *testing.T) {
	e := newErasableEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.payerSpells(payersName.FirstName, payersName.LastName, "", e.now.Add(time.Hour))
	e.eraseHeld()

	e.drain()

	e.wantFiledAsSpelled(heldBirth)
}

func TestErased_AnUnsentClaimKeepsNoSpelling(t *testing.T) {
	e := newErasableEnv(t)
	e.readyDraft()
	e.payerSpells(payersName.FirstName, payersName.LastName, payersBirth, e.now)
	e.eraseClient()

	if kept := e.keptSpellings(); kept != "" {
		t.Fatalf("kept %q for a Claim never sent", kept)
	}
}

// wantWords counts the rows whose stored text still names the Client in words
// a payer or the clearinghouse wrote.
func (e *env) wantWords(want int) {
	e.T.Helper()
	got := testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM (
	        SELECT to_jsonb(s)::text AS words FROM claim_submissions s UNION ALL SELECT to_jsonb(a)::text FROM claim_acknowledgments a
	        UNION ALL SELECT to_jsonb(k)::text FROM claim_status_checks k UNION ALL SELECT to_jsonb(p)::text FROM claim_payments p
	        UNION ALL SELECT to_jsonb(l)::text FROM claim_payment_lines l UNION ALL SELECT contents::text FROM claim_files) stored
	  WHERE words LIKE '%Okafor%'`)
	if got != want {
		e.T.Fatalf("%d rows hold a payer's words about the Client, want %d", got, want)
	}
}

func (e *env) answeredInWords(v claim.View) {
	e.T.Helper()
	e.acknowledge(v.PatientControlNumber, clearinghouse.StatusMessage{CategoryCode: "A2", StatusCode: "20", Message: "Accepted for Okafor"})
	clearinghouse.Script(e.fake, clearinghouse.MethodCheckClaimStatus, clearinghouse.ClaimStatusResult{Claims: []clearinghouse.ClaimStatus{
		{PatientControlNumber: v.PatientControlNumber, CategoryCode: "P1", StatusCode: "20", Category: "Pending for Okafor", Status: "Okafor in process"},
	}}, nil)
	e.checkStatus(v.ClaimID, http.StatusOK)
	paid := paying(v.PatientControlNumber, 5000, clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "999", AmountCents: 3437, Description: "Okafor is over the limit"})
	paid.Lines[0].Adjustments = append(paid.Lines[0].Adjustments, clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "998", Description: "Okafor again"})
	e.remit("TRN-1", paid)
}

func TestErased_WhatAPayerWroteStaysUnderTheHoldAndGoesWhenItIsFinished(t *testing.T) {
	e := newErasableEnv(t)
	v := e.sentAndEnrolled()
	e.answeredInWords(v)
	e.wantWords(7)

	e.eraseHeld()

	e.wantWords(7)
	if st := e.read(v.ClaimID).ClaimStatus; !strings.Contains(st.Reason, "Okafor is over the limit") {
		t.Fatalf("status = %+v, want the payer's words while they are held", st)
	}
	e.finishHold()

	e.wantWords(0)
	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StatePaidInPart || !strings.Contains(st.Reason, "The payer gave code 999") {
		t.Fatalf("status = %+v, want the code and the payment kept", st)
	}
	if kept := testdb.Scalar[string](t, e.DB.Admin, `SELECT (messages -> 0 ->> 'categoryCode') || (SELECT category_code FROM claim_status_checks) FROM claim_acknowledgments`); kept != "A2P1" {
		t.Fatalf("codes = %s, want both kept", kept)
	}
}

func TestErased_WhatAPayerWritesAfterTheHoldIsFinishedIsNotKept(t *testing.T) {
	e := newErasableEnv(t)
	v := e.sent()
	e.eraseHeld()
	e.finishHold()

	e.acknowledge(v.PatientControlNumber, rejected(msgEdits))
	e.remit("TRN-1", paying(v.PatientControlNumber, 5000, clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "999", Description: msgEdits}))

	e.wantWords(0)
	if e.count("claim_acknowledgments") != 1 || e.count("claim_payments") != 1 {
		t.Fatal("the answers were not applied")
	}
}

func TestErased_ARefusedClaimLosesTheClearinghousesWordsAndStillSaysItWasNotSent(t *testing.T) {
	e := newErasableEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	clearinghouse.Script(e.fake, clearinghouse.MethodSubmitClaim, clearinghouse.SubmissionReceipt{Problems: []string{msgEdits}}, nil)
	e.drain()
	e.wantWords(1)

	e.eraseClient()

	e.wantWords(0)
	got := e.read(v.ClaimID)
	if got.Submission.Status != claim.SubmissionNotSent || len(got.Submission.NotSentReasons) != 0 ||
		!strings.HasSuffix(got.ClaimStatus.Reason, "The clearinghouse refused the Claim before the payer saw it.") {
		t.Fatalf("submission = %+v, status = %+v, want it to say it was not sent", got.Submission, got.ClaimStatus)
	}
}

func TestErased_ARefusedCorrectionOfAHeldClaimKeepsTheWordsUntilTheHoldIsFinished(t *testing.T) {
	e := newErasableEnv(t)
	paid := e.partlyPaid()
	e.eraseHeld()
	clearinghouse.Script(e.fake, clearinghouse.MethodSubmitClaim, clearinghouse.SubmissionReceipt{Problems: []string{msgEdits}}, nil)

	e.correctAndSend(paid)

	e.wantWords(1)
	e.finishHold()
	e.wantWords(0)
}

func TestErased_WhoWasSpokenToGoesWithTheHoldAndTheAnswerStays(t *testing.T) {
	e := newErasableEnv(t)
	v := e.undecided()
	e.callSaid(v, claim.AnswerDenied)
	e.eraseHeld()
	if said := e.read(v.ClaimID).SpokenAnswers; len(said) != 1 || said[0].SpokeTo == "" || said[0].Reference == "" {
		t.Fatalf("spoken answers = %+v, want them whole under the hold", said)
	}

	e.finishHold()

	if said := e.read(v.ClaimID).SpokenAnswers; len(said) != 1 || said[0].Answer != claim.AnswerDenied || said[0].AnsweredOn != callDay || said[0].SpokeTo != "" || said[0].Reference != "" {
		t.Fatalf("spoken answers = %+v, want the answer and the day alone", said)
	}
}

func TestErased_WhatIsSentToThePayerIsRecordedAsARead(t *testing.T) {
	e := newErasableEnv(t)
	v := e.sentAndEnrolled()
	e.eraseHeld()
	e.payerSays(v, "P1")

	got := testdb.Column[string](t, e.DB.Admin,
		`SELECT COALESCE(staff_id::text, 'DoulaCloud') || ' ' || claim_id || ' ' || array_to_string(fields, ',') FROM sealed_reads
		  WHERE source = 'claim_to_payer' AND client_id = $1 ORDER BY staff_id IS NOT NULL`, e.Engagement.Client.ID)
	const fields = "address,date_of_birth,member_id,name,sex"
	if want := []string{"DoulaCloud " + v.ClaimID + " " + fields, e.Staff.ID + " " + v.ClaimID + " " + fields}; !slices.Equal(got, want) {
		t.Errorf("reads = %v, want the worker's send and the status check: %v", got, want)
	}
}
