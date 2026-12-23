package claim_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
)

const (
	causeCourt     = "court_order"
	causeState     = "state_error"
	causeDay       = "2029-02-01"
	labelNotSent   = "Not sent"
	labelReview    = "Ready for the Two Year Claim Review"
	actionCauseSet = "review_cause_stated"
)

// overTwo is the first day past the two years of the care in readyDraft.
var overTwo = time.Date(2029, 3, 11, 16, 0, 0, 0, time.UTC)

// moveSigned moves to a day in 2029 with each year's Certification Statements
// signed.
func (e *env) moveSigned(to time.Time) {
	e.T.Helper()
	years := []string{"2027-01-05", "2028-01-05", "2029-01-05"}
	e.signStatement(years...)
	e.signGroupStatement(years...)
	e.moveTo(to)
}

// overTwoYears is a draft for care two years and a day old.
func (e *env) overTwoYears() claim.View {
	e.T.Helper()
	v := e.readyDraft()
	e.moveSigned(overTwo)
	return e.read(v.ClaimID)
}

func forReview() claim.SendRequest {
	return claim.SendRequest{CoverageConfirmedElsewhere: true, DelayReason: codeEligibility, DelayEndedOn: causeDay, ReviewCause: causeState}
}

func TestForReview_AClaimOverTwoYearsOldAsksForTheCauseAndNotTheReasonsDate(t *testing.T) {
	e := newEnv(t)
	v := e.overTwoYears()

	st := v.ClaimStatus
	if st.State != claim.StateNotSent || st.Label != labelNotSent || st.Review == nil || st.Review.RequestBy != "" ||
		!strings.Contains(st.Reason, "Two Year Claim Review needs that denial first") {
		t.Fatalf("status = %+v, review = %+v", st, st.Review)
	}
	if v.Late == nil || v.Late.ForReview == nil || v.Late.ForReview.Days != 60 || len(v.Late.ForReview.Causes) != 2 {
		t.Fatalf("late = %+v", v.Late)
	}
	for _, r := range v.Late.Reasons {
		if r.DateLabel != "" || r.AnsweredOn != "" || r.Days != 60 || r.Code == boxAudit || r.Code == boxReplaced {
			t.Fatalf("reason = %+v", r)
		}
	}
}

func TestForReview_TheSendKeepsTheCauseItsDateAndWhoStatedIt(t *testing.T) {
	e := newEnv(t)
	v := e.overTwoYears()

	e.send(v.ClaimID, http.StatusOK, forReview())
	e.drain()

	if got := e.lastSubmission(); got.DelayReasonCode != codeEligibility {
		t.Fatalf("sent with %q", got.DelayReasonCode)
	}
	got := e.read(v.ClaimID)
	if !strings.Contains(got.ClaimStatus.Reason, "has not denied it yet") {
		t.Fatalf("reason = %q", got.ClaimStatus.Reason)
	}
	s := got.Submission
	if s.Status != claim.SubmissionSent || s.ReviewCause != "An error by the state, the county or its agent" || s.ReviewCauseOn != causeDay {
		t.Fatalf("submission = %+v", s)
	}
	if e.activityCount(actionCauseSet) != 1 {
		t.Fatal("Activity does not say who stated the cause")
	}
}

func TestForReview_RefusesNoCauseNoDateAndTheSixtyFirstDay(t *testing.T) {
	e := newEnv(t)
	v := e.overTwoYears()
	for name, change := range map[string]func(*claim.SendRequest){
		"no cause":         func(r *claim.SendRequest) { r.ReviewCause = "" },
		"an unknown cause": func(r *claim.SendRequest) { r.ReviewCause = "weather" },
		"no date":          func(r *claim.SendRequest) { r.DelayEndedOn = "" },
		"a date to come":   func(r *claim.SendRequest) { r.DelayEndedOn = "2029-03-12" },
		"61 days ago":      func(r *claim.SendRequest) { r.DelayEndedOn = "2029-01-09" },
		"no delay reason":  func(r *claim.SendRequest) { r.DelayReason = "" },
	} {
		t.Run(name, func(*testing.T) {
			req := forReview()
			change(&req)
			e.send(v.ClaimID, http.StatusBadRequest, req)
		})
	}

	req := forReview()
	req.DelayEndedOn = "2029-01-10"
	e.send(v.ClaimID, http.StatusOK, req)
}

func TestForReview_AQueuedSendIsHeldOnceItsSixtyDaysEnd(t *testing.T) {
	e := newEnv(t)
	v := e.overTwoYears()
	e.send(v.ClaimID, http.StatusOK, forReview())
	e.moveTo(time.Date(2029, 4, 3, 16, 0, 0, 0, time.UTC))

	e.drain()

	if len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != 0 || e.submissions("dead_lettered") != 1 {
		t.Fatal("a Claim went more than 60 days after its cause")
	}
}

func TestForReview_ASendQueuedBeforeTwoYearsStatesNoCauseAndIsHeld(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.moveSigned(overTwo.AddDate(0, 0, -1))
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{CoverageConfirmedElsewhere: true, DelayReason: codeEligibility, DelayEndedOn: "2029-03-01"})
	e.moveTo(overTwo)

	e.drain()

	if len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != 0 {
		t.Fatal("a Claim went past two years with no cause")
	}
	e.send(v.ClaimID, http.StatusOK, forReview())
}

func TestForReview_APaperReasonIsMailedWithTheCause(t *testing.T) {
	e := newEnv(t)
	v := e.overTwoYears()
	req := claim.MailingRequest{DelayReason: boxCourt, DelayEndedOn: causeDay, MailedOn: "2029-03-09"}
	e.mail(v.ClaimID, http.StatusBadRequest, req)
	req.ReviewCause = causeCourt

	e.mail(v.ClaimID, http.StatusOK, req)

	if s := e.read(v.ClaimID).Submission; s.ReviewCause != "A court order to pay" || s.ReviewCauseOn != causeDay {
		t.Fatalf("submission = %+v", s)
	}
	if e.activityCount(actionCauseSet) != 1 {
		t.Fatal("Activity does not say who stated the cause")
	}
}

// deniedOn is a sent Claim the payer denied on a day, read on April 1, 2029:
// 22 days past its two years.
func (e *env) deniedOn(day string, denial string) claim.View {
	e.T.Helper()
	v := e.sent()
	e.moveTo(time.Date(2029, 4, 1, 16, 0, 0, 0, time.UTC))
	e.remit("TRN-D1", remitted("4", v.PatientControlNumber, "TCN-1", 0, denial))
	e.Exec(`UPDATE claim_payments SET paid_on = $1`, day)
	return e.read(v.ClaimID)
}

func TestForReview_TheDenialIsTheExpectedStepUntilTheLastDayToAsk(t *testing.T) {
	e := newEnv(t)
	v := e.deniedOn("2029-03-20", deniedCode)
	if st := v.ClaimStatus; st.State != claim.StateCannotSend || st.Label != labelReview || st.Review.RequestBy != "2029-05-19" || st.Action != nil {
		t.Fatalf("status = %+v, review = %+v", st, st.Review)
	}

	e.moveTo(time.Date(2029, 5, 20, 16, 0, 0, 0, time.UTC))
	if st := e.read(v.ClaimID).ClaimStatus; st.Label == labelReview || st.Review == nil {
		t.Fatalf("a day too late = %+v", st)
	}
}

func TestForReview_AClaimDeniedForAnotherReasonGoesAgainForTheDenial(t *testing.T) {
	e := newEnv(t)
	v := e.deniedOn("2029-03-01", otherDenial)
	st := v.ClaimStatus
	if st.Action == nil || st.Action.Code != claim.ActionCorrect || st.Review == nil || st.Deadline == nil || st.Deadline.Date != "2029-04-30" {
		t.Fatalf("status = %+v, review = %+v", st, st.Review)
	}

	draft := e.correct(v.ClaimID)
	if draft.Late == nil || draft.Late.ForReview == nil || draft.ClaimStatus.State != claim.StateNotSent {
		t.Fatalf("draft = %+v, late = %+v", draft.ClaimStatus, draft.Late)
	}
}

func TestForReview_CareBilledAgainAfterAWithdrawalIsNotTaken(t *testing.T) {
	e := newEnv(t)
	second := e.billedAgain()
	e.moveSigned(overTwo)

	if st := e.read(second.ClaimID).ClaimStatus; st.State != claim.StateCannotSend || st.Review != nil {
		t.Fatalf("status = %+v, review = %+v", st, st.Review)
	}
	e.send(second.ClaimID, http.StatusConflict, forReview())
}

func TestForReview_ADenialOfCareBilledAgainEndsThere(t *testing.T) {
	e := newEnv(t)
	second := e.billedAgain()
	e.send(second.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	e.moveTo(overTwo)
	e.remit("TRN-D2", remitted("4", e.read(second.ClaimID).PatientControlNumber, "TCN-2", 0, otherDenial))

	if st := e.read(second.ClaimID).ClaimStatus; st.State != claim.StateCannotSend || st.Review != nil || st.Action != nil {
		t.Fatalf("status = %+v, review = %+v", st, st.Review)
	}
}
