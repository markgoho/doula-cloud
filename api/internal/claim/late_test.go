package claim_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/testdb"
)

const (
	codeEligibility = "8"
	codeEnrollment  = "4"
	codeUnknown     = "1"
	codeRejected    = "9"
	otherDenial     = "16"
	letterDay       = "2027-05-20"
	labelNinety     = "90 days ended"
	labelCorrect    = "Correct by"
)

// day90 is the last instant of 2027-06-08 in New York, day 90 after visitDay:
// it is already June 9 in UTC. day91 is a second later.
var (
	day90 = time.Date(2027, 6, 9, 3, 59, 59, 0, time.UTC)
	day91 = day90.Add(time.Second)
)

func (e *env) moveTo(at time.Time) {
	e.T.Helper()
	e.now = at
	e.MoveClockTo(at)
	e.Exec(`UPDATE sessions SET expires_at = $1`, at.Add(time.Hour))
}

func (e *env) lateDraft() claim.View {
	e.T.Helper()
	v := e.readyDraft()
	e.moveTo(day91)
	return e.read(v.ClaimID)
}

func eligibilityDelay() claim.SendRequest {
	return claim.SendRequest{DelayReason: codeEligibility, DelayEndedOn: letterDay}
}

// offered is the reasons a Claim may be sent with here, not the ones that go
// on paper.
func offered(v claim.View) []string {
	if v.Late == nil {
		return nil
	}
	reasons := []string{}
	for _, r := range v.Late.Reasons {
		if !r.OnPaper {
			reasons = append(reasons, r.Code)
		}
	}
	return reasons
}

func (e *env) wantOffered(claimID string, want ...string) claim.View {
	e.T.Helper()
	v := e.read(claimID)
	if got := offered(v); !slices.Equal(got, want) {
		e.T.Fatalf("reasons offered = %v, want %v (standing %+v)", got, want, v.ClaimStatus)
	}
	return v
}

func TestLate_Day90AsksNothingAndDay91AsksWhy(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.moveTo(day90)
	if got := e.read(v.ClaimID); got.Late != nil || got.ClaimStatus.Deadline.Label != "Send by" || got.ClaimStatus.Deadline.Date != timelyDay {
		t.Fatalf("on day 90: late = %+v, deadline = %+v", got.Late, got.ClaimStatus.Deadline)
	}

	e.moveTo(day91)
	got := e.wantOffered(v.ClaimID, codeUnknown, codeEnrollment, codeEligibility)
	if got.Late.WindowDays != 90 || got.Late.EndedOn != timelyDay || got.Late.RecordsYears != 6 ||
		got.ClaimStatus.Deadline.Label != labelNinety || got.ClaimStatus.Deadline.Date != timelyDay {
		t.Fatalf("on day 91: late = %+v, deadline = %+v", got.Late, got.ClaimStatus.Deadline)
	}
}

func TestLate_NinetyDaysAcrossALeapDay(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.Exec(`UPDATE claim_lines SET service_date = '2028-01-15'`)
	e.moveTo(time.Date(2028, 4, 14, 16, 0, 0, 0, time.UTC))
	if got := e.read(v.ClaimID); got.Late != nil || got.ClaimStatus.Deadline.Date != "2028-04-14" {
		t.Fatalf("on day 90 = %+v, %+v", got.Late, got.ClaimStatus.Deadline)
	}
	e.moveTo(time.Date(2028, 4, 15, 16, 0, 0, 0, time.UTC))
	if got := e.read(v.ClaimID); got.Late == nil {
		t.Fatal("day 91 asks nothing")
	}
}

func TestLate_IsNotSentWithoutAReasonThatHolds(t *testing.T) {
	e := newEnv(t)
	v := e.lateDraft()

	for name, body := range map[string]claim.SendRequest{
		"no reason":                  {},
		"a reason only paper takes":  {DelayReason: "2", DelayEndedOn: letterDay},
		"a resend's reason":          {DelayReason: codeRejected, DelayEndedOn: letterDay},
		"no date":                    {DelayReason: codeEligibility},
		"a date that is not one":     {DelayReason: codeEligibility, DelayEndedOn: "May"},
		"a date still to come":       {DelayReason: codeEligibility, DelayEndedOn: "2027-06-10"},
		"a delay that ended 31 days": {DelayReason: codeEligibility, DelayEndedOn: "2027-05-09"},
	} {
		t.Run(name, func(*testing.T) { e.send(v.ClaimID, http.StatusBadRequest, body) })
	}

	if e.submissions("pending") != 0 || e.activityCount("delay_reason_given") != 0 || e.read(v.ClaimID).Status != claim.StatusDraft {
		t.Fatal("a refused late Claim was queued or recorded")
	}
	if len(e.fake.Calls(clearinghouse.MethodCheckEligibility)) != 0 {
		t.Fatal("a late Claim with no reason cost an eligibility check")
	}
}

func TestLate_TheReasonGoesOnTheClaimAndIsKeptWithWhoGaveIt(t *testing.T) {
	e := newEnv(t)
	v := e.lateDraft()

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{DelayReason: codeEligibility, DelayEndedOn: "2027-05-10"})
	e.drain()

	if got := e.lastSubmission(); got.DelayReasonCode != codeEligibility {
		t.Fatalf("delay reason sent = %q", got.DelayReasonCode)
	}
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT delay_reason || ' ' || delay_ended_on || ' ' || requested_by FROM claim_submissions`); got != "8 2027-05-10 "+e.Staff.ID {
		t.Fatalf("kept = %q", got)
	}
	if testdb.Scalar[string](t, e.DB.Admin, `SELECT actor_staff_id::text FROM activity WHERE action = 'delay_reason_given'`) != e.Staff.ID ||
		!testdb.Scalar[bool](t, e.DB.Admin, `SELECT diff ? 'enc' FROM activity WHERE action = 'delay_reason_given'`) {
		t.Fatal("the reason is not a sealed entry with who gave it")
	}
	if s := e.read(v.ClaimID).Submission; !strings.Contains(s.DelayReason, "eligibility") {
		t.Fatalf("submission = %+v", s)
	}
}

func TestLate_AReasonGivenForAClaimInTimeIsNotRecorded(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{DelayReason: codeEligibility, DelayEndedOn: "2027-03-01"})
	e.drain()

	if e.activityCount("delay_reason_given") != 0 || e.lastSubmission().DelayReasonCode != "" {
		t.Fatal("a Claim in time carries a delay reason")
	}
}

// waitedPastDay90 is a Claim sent in time that was still queued when its window
// ended, so it never went.
func (e *env) waitedPastDay90() claim.View {
	e.T.Helper()
	v := e.readyDraft()
	e.moveTo(day90)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.moveTo(day91)
	e.drain()
	return v
}

// lateCorrection is the draft correction of a Claim paid in part, past the
// filing window.
func (e *env) lateCorrection() claim.View {
	e.T.Helper()
	paid := e.partlyPaid()
	e.moveTo(time.Date(2027, 6, 20, 16, 0, 0, 0, time.UTC))
	e.Exec(`UPDATE claim_payments SET paid_on = '2027-06-01'`)
	return e.correct(paid.ClaimID)
}

func TestLate_AClaimThatWaitedPastDay90IsHeldAndAsksWhyBeforeItGoesAgain(t *testing.T) {
	e := newEnv(t)
	v := e.waitedPastDay90()

	if len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != 0 || e.submissions("dead_lettered") != 1 {
		t.Fatal("a Claim went late with no reason")
	}
	e.wantOffered(v.ClaimID, codeUnknown, codeEnrollment, codeEligibility)
	e.send(v.ClaimID, http.StatusBadRequest, claim.SendRequest{})
	e.send(v.ClaimID, http.StatusOK, eligibilityDelay())

	e.moveTo(day91.AddDate(0, 0, 30))
	e.drain()
	if len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != 0 || e.submissions("dead_lettered") != 2 {
		t.Fatal("a Claim went after its reason's 30 days")
	}
}

func TestLate_NotKnowingOfTheCoverageIsNotOfferedOnceThePayerHasAClaimForTheClient(t *testing.T) {
	e := newEnv(t)
	e.sent()
	second := e.draft(e.visit("2027-03-12", 45))
	e.moveTo(day91.AddDate(0, 0, 3))

	e.wantOffered(second.ClaimID, codeEnrollment, codeEligibility)
}

func TestLate_ADeniedClaimMayGoAgainAsOneThePayerDenied(t *testing.T) {
	e := newEnv(t)
	v := e.sentAndEnrolled()
	e.moveTo(time.Date(2027, 6, 20, 16, 0, 0, 0, time.UTC))
	e.remit("TRN-D1", remitted("4", v.PatientControlNumber, "TCN-1", 0, otherDenial))
	e.Exec(`UPDATE claim_payments SET paid_on = '2027-06-01'`)
	e.correct(v.ClaimID)

	draft := e.wantOffered(v.ClaimID, codeEnrollment, codeEligibility, codeRejected)
	if last := draft.Late.Reasons[2]; last.AnsweredOn != "2027-06-01" || last.DateLabel != "" || last.Days != 60 {
		t.Fatalf("reason 9 = %+v, want the payer's own date", last)
	}
	if draft.ClaimStatus.Deadline.Label != labelCorrect || draft.ClaimStatus.Deadline.Date != "2027-07-31" {
		t.Fatalf("deadline = %+v", draft.ClaimStatus.Deadline)
	}
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{DelayReason: codeRejected})
	e.drain()
	if got := e.lastSubmission(); got.DelayReasonCode != codeRejected || got.Resubmission != nil {
		t.Fatalf("submission = %+v", got)
	}
}

func TestLate_ADenialForLatenessRulesOutTheDeniedReason(t *testing.T) {
	e := newEnv(t)
	v := e.sentAndEnrolled()
	e.moveTo(time.Date(2027, 6, 20, 16, 0, 0, 0, time.UTC))
	e.remit("TRN-D1", remitted("4", v.PatientControlNumber, "TCN-1", 0, deniedCode))
	e.Exec(`UPDATE claim_payments SET paid_on = '2027-06-01'`)
	e.correct(v.ClaimID)

	e.wantOffered(v.ClaimID, codeEnrollment, codeEligibility)
	e.send(v.ClaimID, http.StatusBadRequest, claim.SendRequest{DelayReason: codeRejected})
}

func TestLate_AReturnedClaimCountsItsDaysFromTheReturn(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.moveTo(time.Date(2027, 5, 2, 2, 0, 0, 0, time.UTC))
	e.acknowledge(v.PatientControlNumber, rejected("Invalid diagnosis code"))
	e.act(v.ClaimID, "refile", http.StatusOK)

	e.moveTo(time.Date(2027, 6, 30, 16, 0, 0, 0, time.UTC))
	if got := e.wantOffered(v.ClaimID, codeEnrollment, codeEligibility, codeRejected); got.Late.Reasons[2].AnsweredOn != "2027-05-01" {
		t.Fatalf("answered = %q, want the day in the Practice's zone", got.Late.Reasons[2].AnsweredOn)
	}
	e.moveTo(time.Date(2027, 7, 1, 16, 0, 0, 0, time.UTC))
	e.wantOffered(v.ClaimID, codeEnrollment, codeEligibility)
}

func TestLate_ACorrectionOfAPaidClaimIsNeverSentAsDenied(t *testing.T) {
	e := newEnv(t)
	paid := e.lateCorrection()

	draft := e.wantOffered(paid.ClaimID, codeEnrollment, codeEligibility)
	if r := reasonOf(t, draft, boxCorrected); r.Label != labelCorrected {
		t.Fatalf("reason 11A = %+v", r)
	}
	e.send(paid.ClaimID, http.StatusBadRequest, claim.SendRequest{DelayReason: codeRejected})
}

func TestLate_AWithdrawalNeedsNoReasonAndHasNoLastDay(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	e.moveTo(time.Date(2029, 6, 20, 16, 0, 0, 0, time.UTC))
	e.signStatement("2029-01-05")
	e.signGroupStatement("2029-01-05")

	e.void(paid.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()

	if got := e.lastSubmission(); got.Resubmission == nil || !got.Resubmission.Void || got.DelayReasonCode != "" {
		t.Fatalf("submission = %+v", got)
	}
}

func TestLate_AFailedCorrectionIsNotSentAgainAfterItsDays(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	e.correct(paid.ClaimID)
	e.send(paid.ClaimID, http.StatusOK, claim.SendRequest{})
	e.moveTo(time.Date(2027, 5, 18, 16, 0, 0, 0, time.UTC))

	e.drain()

	if len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != 1 {
		t.Fatal("a correction was filed after its 60 days")
	}
	st := e.read(paid.ClaimID).ClaimStatus
	if st.State != claim.StateCannotSend || st.Review != nil {
		t.Fatalf("status = %+v", st)
	}
	e.send(paid.ClaimID, http.StatusConflict, claim.SendRequest{})
}

func TestLate_APlanWithNoWindowOnFileIsAskedNothing(t *testing.T) {
	e := newEnv(t)
	e.onPlan(planFidelis, clearinghouse.TransactionRemittance)
	v := e.readyDraft()
	e.moveTo(day91)

	if got := e.read(v.ClaimID); got.Late != nil || got.ClaimStatus.Deadline != nil || got.Lines[0].TimelyBy != nil {
		t.Fatalf("a plan's Claim follows New York fee-for-service's window: %+v, %+v", got.Late, got.ClaimStatus)
	}
}

func TestReview_IsNamedOnlyPastTwoYears(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.Exec(`UPDATE claim_lines SET service_date = '2025-03-20'`)
	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateNotSent || st.Review != nil {
		t.Fatalf("on the last day = %+v", st)
	}

	e.Exec(`UPDATE claim_lines SET service_date = '2025-03-19'`)
	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateCannotSend || st.Label != "Can't be sent" || st.Review == nil || st.Review.Name != "Two Year Claim Review" ||
		st.Review.Days != 60 || st.Review.RequestBy != "" || !strings.Contains(st.Review.For, "error of the Department of Health") {
		t.Fatalf("past the last day = %+v, review = %+v", st, st.Review)
	}
	e.send(v.ClaimID, http.StatusConflict, eligibilityDelay())
}

func TestReview_ADenialForTwoYearsGivesTheDayToAskBy(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.moveTo(time.Date(2029, 4, 1, 16, 0, 0, 0, time.UTC))
	e.remit("TRN-D1", remitted("4", v.PatientControlNumber, "TCN-1", 0, deniedCode))
	e.Exec(`UPDATE claim_payments SET paid_on = '2029-03-20'`)

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateCannotSend || st.Review == nil || st.Review.RequestBy != "2029-05-19" {
		t.Fatalf("status = %+v, review = %+v", st, st.Review)
	}
}

func TestLate_ADeniedClaimsDaysEndNoLaterThanItsTwoYears(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.moveTo(time.Date(2029, 2, 20, 16, 0, 0, 0, time.UTC))
	e.remit("TRN-D1", remitted("4", v.PatientControlNumber, "TCN-1", 0, otherDenial))
	e.Exec(`UPDATE claim_payments SET paid_on = '2029-02-15'`)

	if st := e.read(v.ClaimID).ClaimStatus; st.Deadline == nil || st.Deadline.Date != "2029-03-10" {
		t.Fatalf("deadline = %+v", st.Deadline)
	}
	if st := e.correct(v.ClaimID).ClaimStatus; st.Deadline == nil || st.Deadline.Date != "2029-03-10" {
		t.Fatalf("draft deadline = %+v", st.Deadline)
	}
}
