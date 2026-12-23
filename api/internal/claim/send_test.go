package claim_test

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"slices"
	"sync/atomic"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

var sends atomic.Int64

type liveEnrollment struct{ off *atomic.Bool }

func (l liveEnrollment) Live(context.Context, *sql.Tx, string, string, string) (bool, error) {
	return !l.off.Load(), nil
}

func (e *env) sendURL(claimID string) string { return e.base() + "/" + claimID + "/send" }

func (e *env) send(claimID string, want int, body claim.SendRequest) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPost, e.sendURL(claimID), want, e.SignedIn, reqtest.JSON(body),
		reqtest.Header("Idempotency-Key", fmt.Sprintf("send-%d", sends.Add(1))))
}

func (e *env) drain() {
	e.T.Helper()
	e.DB.RunAsWorker(e.T, claim.Worker{Client: e.fake, Now: func() time.Time { return e.now }}.ProcessPending)
}

func (e *env) makeDue() {
	e.T.Helper()
	e.Exec(`UPDATE claim_submissions SET next_attempt_at = now() WHERE status = 'pending'`)
}

func (e *env) unconfirmed() {
	e.T.Helper()
	e.clearPayers()
	e.payer("medicaid_ffs", "medicaid-ny", "2027-01-01", false)
}

func (e *env) readyDraft() claim.View {
	e.T.Helper()
	return e.draft(e.visit(visitDay, 45))
}

func (e *env) submissions(status string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM claim_submissions WHERE status::text = $1`, status)
}

func TestSend_FreezesTheVersionChecksEachDateAndFilesItOnce(t *testing.T) {
	e := newEnv(t)
	v := e.draft(e.visit(visitDay, 45), e.visit("2027-03-12", 60))

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})

	if n := len(e.fake.Calls(clearinghouse.MethodCheckEligibility)); n != 2 {
		t.Fatalf("eligibility checks = %d, want one for each of the two dates of service", n)
	}
	got := e.read(v.ClaimID)
	if got.Status != claim.StatusFrozen || got.Submission == nil || got.Submission.Status != claim.SubmissionSending || len(got.Problems) != 0 {
		t.Fatalf("after send = %+v", got)
	}
	if got.Lines[0].Minutes == nil || *got.Lines[0].Minutes != 45 || got.Lines[0].RenderingNPI == nil || *got.Lines[0].RenderingNPI != doulaNPI {
		t.Fatalf("frozen line = %+v", got.Lines[0])
	}
	if testdb.Scalar[string](t, e.DB.Admin, `SELECT frozen_by::text FROM claim_versions WHERE id = $1`, v.VersionID) != e.Staff.ID {
		t.Fatal("the version does not name who froze it")
	}
	if e.activityCount("claim_submitted") != 1 || e.activityCount("eligibility_override") != 0 {
		t.Fatal("want one claim_submitted entry and no override")
	}
	if testdb.Scalar[bool](t, e.DB.Admin, `SELECT diff ? 'enc' FROM activity WHERE action = 'claim_submitted'`) != true {
		t.Fatal("the submission entry is not sealed under the Client's key")
	}

	e.drain()
	e.drain()
	calls := e.fake.Calls(clearinghouse.MethodSubmitClaim)
	if len(calls) != 1 {
		t.Fatalf("SubmitClaim calls = %d, want exactly one", len(calls))
	}
	sent := calls[0].Arg.(clearinghouse.ClaimSubmission)
	if sent.IdempotencyKey != v.PatientControlNumber || sent.PatientControlNumber != v.PatientControlNumber {
		t.Fatalf("idempotency key %q, pcn %q, want the version's %q", sent.IdempotencyKey, sent.PatientControlNumber, v.PatientControlNumber)
	}
	if sent.PayerID != "MCDNY" || sent.MemberID != "AB12345C" || len(sent.Lines) != 2 || sent.BillingProvider.NPI != groupNPI || sent.Lines[0].RenderingNPI != doulaNPI {
		t.Fatalf("submission = %+v", sent)
	}
	if after := e.read(v.ClaimID); after.Submission.Status != claim.SubmissionSent || after.Submission.CanSendAgain {
		t.Fatalf("after drain = %+v", after.Submission)
	}
}

func TestSend_RefusesWhileTheClaimHasAProblem(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.Exec(`UPDATE staff SET npi = NULL WHERE id = $1`, e.Staff.ID)

	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{CoverageConfirmedElsewhere: true})

	if got := e.read(v.ClaimID); got.Status != claim.StatusDraft || got.Submission != nil {
		t.Fatalf("a refused send froze the version: %+v", got)
	}
	if e.submissions("pending") != 0 {
		t.Fatal("a refused send queued a submission")
	}
	if n := len(e.fake.Calls(clearinghouse.MethodCheckEligibility)); n != 0 {
		t.Fatalf("a Claim with a problem of its own cost %d eligibility calls", n)
	}
}

func TestSend_RefusesWithoutTheAgreement(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.Exec(`DELETE FROM activity WHERE practice_id = $1 AND subject_kind = 'practice' AND (action LIKE 'claims_agreement%' OR action LIKE 'baa%')`, e.Practice.ID)

	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})

	if len(e.fake.Calls(clearinghouse.MethodCheckEligibility)) != 0 {
		t.Fatal("a check ran before the agreement was accepted")
	}
}

func TestSend_RefusesWhenNoCheckCanBeMade(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.eligibilityOff.Store(true)

	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{CoverageConfirmedElsewhere: true})

	if e.submissions("pending") != 0 || len(e.fake.Calls(clearinghouse.MethodCheckEligibility)) != 0 {
		t.Fatal("a Claim went on when the Practice is not enrolled for the check")
	}
}

func TestSend_NotCoveredCanNeverBeOverridden(t *testing.T) {
	e := newEnv(t)
	e.unconfirmed()
	v := e.readyDraft()
	clearinghouse.Script(e.fake, clearinghouse.MethodCheckEligibility, clearinghouse.EligibilityResult{
		Plans: []clearinghouse.Plan{{Name: "Medicaid", Active: false}},
	}, nil)

	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{CoverageConfirmedElsewhere: true})

	if e.submissions("pending") != 0 || e.activityCount("eligibility_override") != 0 {
		t.Fatal("a Client who is not covered was let through")
	}
}

func TestSend_ACheckOutageCanBeOverriddenByStatingCoverageWasConfirmed(t *testing.T) {
	e := newEnv(t)
	e.unconfirmed()
	v := e.readyDraft()
	e.fake.Fail(clearinghouse.MethodCheckEligibility, &clearinghouse.Error{Kind: clearinghouse.Unavailable, Message: msgDown})

	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})
	if e.submissions("pending") != 0 {
		t.Fatal("an unanswered check let the Claim through without the override")
	}
	if p := e.read(v.ClaimID).Problems; len(p) != 1 || !p[0].Overridable {
		t.Fatalf("problems = %+v, want the one overridable Problem", p)
	}

	e.fake.Fail(clearinghouse.MethodCheckEligibility, &clearinghouse.Error{Kind: clearinghouse.Unavailable, Message: msgDown})
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{CoverageConfirmedElsewhere: true})

	if e.activityCount("eligibility_override") != 1 || e.activityCount("claim_submitted") != 1 {
		t.Fatal("want one eligibility_override and one claim_submitted entry")
	}
	got := e.read(v.ClaimID)
	if got.Submission == nil || got.Submission.OverriddenBy != doulaName || got.Submission.OverriddenAt == nil {
		t.Fatalf("submission = %+v, want who and when of the override", got.Submission)
	}
}

func TestSend_AConfirmedPayerStillNeedsTheCheckForEachDate(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.fake.Fail(clearinghouse.MethodCheckEligibility, &clearinghouse.Error{Kind: clearinghouse.Timeout, Message: msgSlow})

	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})

	if e.submissions("pending") != 0 {
		t.Fatal("an old confirmation let a Claim through a failed check")
	}
}

func TestSend_FilingRefusedByTheClearinghouseShowsNotSentWithTheReason(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	clearinghouse.Script(e.fake, clearinghouse.MethodSubmitClaim, clearinghouse.SubmissionReceipt{
		Accepted: false, Problems: []string{zipProblem},
	}, nil)

	e.drain()
	e.makeDue()
	e.drain()

	s := e.read(v.ClaimID).Submission
	if s.Status != claim.SubmissionNotSent || !slices.Equal(s.NotSentReasons, []string{zipProblem}) || s.TimelyBy == nil || *s.TimelyBy != timelyDay || s.CanSendAgain {
		t.Fatalf("submission = %+v", s)
	}
	if e.activityCount("claim_not_sent") != 1 || len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != 1 {
		t.Fatal("a refusal is an answer: recorded once, never retried")
	}
}

func TestWorker_RetriesOnlyTransportFailuresOnTheOutboxSchedule(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.fake.Fail(clearinghouse.MethodSubmitClaim, &clearinghouse.Error{Kind: clearinghouse.Unavailable, Message: "503"})
	e.fake.Fail(clearinghouse.MethodSubmitClaim, &clearinghouse.Error{Kind: clearinghouse.InFlight, Message: "409"})

	e.drain()
	e.drain()
	if testdb.Scalar[int](t, e.DB.Admin, `SELECT attempt_count FROM claim_submissions`) != 1 {
		t.Fatal("a transport failure did not schedule a retry")
	}
	e.makeDue()
	e.drain()
	e.makeDue()
	e.drain()

	if e.submissions("sent") != 1 || len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != 3 {
		t.Fatalf("sent = %d, calls = %d", e.submissions("sent"), len(e.fake.Calls(clearinghouse.MethodSubmitClaim)))
	}
	for _, call := range e.fake.Calls(clearinghouse.MethodSubmitClaim) {
		if call.Arg.(clearinghouse.ClaimSubmission).IdempotencyKey != v.PatientControlNumber {
			t.Fatal("a retry used another Idempotency-Key")
		}
	}
}

func TestWorker_ARefusedCallIsNotRetriedAndCanBeSentAgain(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.fake.Fail(clearinghouse.MethodSubmitClaim, &clearinghouse.Error{Kind: clearinghouse.Refused, Status: http.StatusBadRequest, Message: "bad request"})

	e.drain()

	s := e.read(v.ClaimID).Submission
	if s.Status != claim.SubmissionFailed || !s.CanSendAgain || e.submissions("dead_lettered") != 1 || e.activityCount("claim_send_failed") != 1 {
		t.Fatalf("submission = %+v", s)
	}
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	if e.submissions("pending") != 1 {
		t.Fatalf("pending = %d, want Send again to queue exactly one", e.submissions("pending"))
	}
	e.drain()
	if e.read(v.ClaimID).Submission.Status != claim.SubmissionSent {
		t.Fatal("the second send did not file")
	}
}

func TestWorker_AFaultOfDoulaCloudsOwnKeyIsTriedAgain(t *testing.T) {
	for name, fault := range map[string]*clearinghouse.Error{
		"key refused":   {Kind: clearinghouse.Refused, Status: http.StatusUnauthorized, Message: "bad key"},
		"key forbidden": {Kind: clearinghouse.Refused, Status: http.StatusForbidden, Message: "bad key"},
		"no key":        {Kind: clearinghouse.NotConfigured, Message: "no key"},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			v := e.readyDraft()
			e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
			e.fake.Fail(clearinghouse.MethodSubmitClaim, fault)

			e.drain()

			if e.submissions("pending") != 1 || e.activityCount("claim_send_failed") != 0 {
				t.Fatal("a Claim was given up on for a fault that is not its own")
			}
		})
	}
}

func TestWorker_GivesUpAfterTheBackoffSchedule(t *testing.T) {
	e := newEnv(t)
	v := e.sendGaveUp(e.readyDraft())

	if e.submissions("dead_lettered") != 1 || e.activityCount("claim_send_failed") != 1 || !e.read(v.ClaimID).Submission.CanSendAgain {
		t.Fatalf("submission = %+v", e.read(v.ClaimID).Submission)
	}
}

func TestWorker_AFailedReadIsTriedAgainAndNotGivenUpOn(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.Exec(`ALTER TABLE claim_lines RENAME TO claim_lines_away`)

	e.drain()

	e.Exec(`ALTER TABLE claim_lines_away RENAME TO claim_lines`)
	if e.submissions("pending") != 1 || e.submissions("dead_lettered") != 0 || e.activityCount("claim_send_failed") != 0 {
		t.Fatal("a failed read gave the Claim up")
	}
	e.Exec(`UPDATE claim_submissions SET next_attempt_at = now() - interval '1 minute'`)
	e.drain()
	if e.read(v.ClaimID).Submission.Status != claim.SubmissionSent {
		t.Fatal("the next attempt did not file the Claim")
	}
}

func TestSend_ADoulaSendsOnlyHerOwnVisitsAndTheClaimMustExist(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	colleague := e.Colleague(fixture.Doula())
	e.Exec(`UPDATE practice_memberships SET roles = '{}' WHERE staff_id = $1`, e.Staff.ID)
	e.send(v.ClaimID, http.StatusForbidden, claim.SendRequest{})
	e.Exec(`UPDATE visits SET staff_id = $1`, colleague.ID)
	e.Exec(`UPDATE practice_memberships SET roles = '{doula}' WHERE staff_id = $1`, e.Staff.ID)

	e.send(v.ClaimID, http.StatusForbidden, claim.SendRequest{})
	e.send("00000000-0000-0000-0000-000000000000", http.StatusNotFound, claim.SendRequest{})
}

func TestWorker_ADataFaultDeadLettersWithoutCallingOut(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.Exec(`ALTER TABLE claim_lines DISABLE TRIGGER claim_lines_frozen`)
	e.Exec(`UPDATE claim_lines SET payer_id = 'mmc-ny-unknown'`)
	e.Exec(`ALTER TABLE claim_lines ENABLE TRIGGER claim_lines_frozen`)

	e.drain()

	if len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != 0 || e.submissions("dead_lettered") != 1 {
		t.Fatal("a Claim with no payer id to send to was filed")
	}
}
