package claim_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	overDenied       = "2029-03-20"
	reviewAskedOn    = "2029-03-28"
	reviewLetter     = "2029-04-20"
	stepReviewAsk    = "review-request"
	stepReviewAnswer = "review-answer"
	labelAskedFor    = "Two Year Claim Review asked for"
)

func (e *env) askReview(claimID string, want int, askedOn string, by claim.ReviewChannel) {
	e.T.Helper()
	e.act(claimID, stepReviewAsk, want, reqtest.JSON(claim.ReviewRequest{AskedOn: askedOn, SentBy: by}))
}

func (e *env) reviewSaid(claimID string, want int, answer claim.ReviewStepKind, on string) {
	e.T.Helper()
	e.act(claimID, stepReviewAnswer, want, reqtest.JSON(claim.ReviewAnswerRequest{Answer: answer, AnsweredOn: on}))
}

// underReview is a Claim denied as over two years old whose review was asked
// for by fax, read on May 1, 2029.
func (e *env) underReview() claim.View {
	e.T.Helper()
	v := e.deniedOn(overDenied, deniedCode)
	e.askReview(v.ClaimID, http.StatusOK, reviewAskedOn, claim.ReviewByFax)
	e.moveTo(time.Date(2029, 5, 1, 16, 0, 0, 0, time.UTC))
	return e.read(v.ClaimID)
}

func TestReview_AskingForItShowsWhenAndNoLastDay(t *testing.T) {
	e := newEnv(t)
	v := e.deniedOn(overDenied, deniedCode)
	if r := v.ClaimStatus.Review; r == nil || !r.CanRecordRequest || r.CanRecordAnswer || r.Form == "" || r.FormURL == "" {
		t.Fatalf("review = %+v", r)
	}

	e.askReview(v.ClaimID, http.StatusOK, reviewAskedOn, claim.ReviewByFax)
	e.askReview(v.ClaimID, http.StatusOK, reviewAskedOn, claim.ReviewByFax)

	got := e.read(v.ClaimID)
	st := got.ClaimStatus
	if st.State != claim.StateWithPayer || st.Label != labelAskedFor || st.Since != "Mar 28, 2029" || st.Action != nil ||
		st.Review == nil || st.Review.RequestBy != "" || !st.Review.CanRecordRequest || !st.Review.CanRecordAnswer {
		t.Fatalf("status = %+v, review = %+v", st, st.Review)
	}
	if len(got.ReviewSteps) != 1 {
		t.Fatalf("steps = %+v", got.ReviewSteps)
	}
	if s := got.ReviewSteps[0]; s.Step != claim.ReviewAsked || s.On != reviewAskedOn || s.SentBy != claim.ReviewByFax || s.RecordedByName == "" || s.RecordedOn != "2029-04-01" {
		t.Fatalf("step = %+v", s)
	}
	if e.activityCount("claim_review_asked") != 1 ||
		!testdb.Scalar[bool](t, e.DB.Admin, `SELECT diff ? 'enc' AND actor_staff_id = $1 FROM activity WHERE action = 'claim_review_asked'`, e.Staff.ID) {
		t.Fatal("the request is not one sealed entry with who recorded it")
	}
}

func TestReview_ARequestIsPutRightAndTheOldOneStays(t *testing.T) {
	e := newEnv(t)
	v := e.underReview()

	e.askReview(v.ClaimID, http.StatusOK, "2029-03-29", claim.ReviewByMail)

	got := e.read(v.ClaimID)
	if len(got.ReviewSteps) != 2 || got.ReviewSteps[0].SentBy != claim.ReviewByMail || got.ReviewSteps[1].On != reviewAskedOn || got.ClaimStatus.Since != "Mar 29, 2029" {
		t.Fatalf("status = %+v, steps = %+v", got.ClaimStatus, got.ReviewSteps)
	}
}

func TestReview_ARequestSentInTimeIsRecordedAfterTheLastDay(t *testing.T) {
	e := newEnv(t)
	v := e.deniedOn(overDenied, deniedCode)
	e.moveTo(time.Date(2029, 5, 25, 16, 0, 0, 0, time.UTC))
	e.askReview(v.ClaimID, http.StatusBadRequest, "2029-05-20", claim.ReviewByEmail)

	e.askReview(v.ClaimID, http.StatusOK, "2029-05-19", claim.ReviewByEmail)

	if st := e.read(v.ClaimID).ClaimStatus; st.Label != labelAskedFor {
		t.Fatalf("status = %+v", st)
	}
}

func TestReview_ARequestNamesTheFieldAtFault(t *testing.T) {
	e := newEnv(t)
	v := e.deniedOn(overDenied, deniedCode)
	e.askReview(v.ClaimID, http.StatusBadRequest, "", claim.ReviewByFax)
	e.askReview(v.ClaimID, http.StatusBadRequest, "2029-04-02", claim.ReviewByFax)
	e.askReview(v.ClaimID, http.StatusBadRequest, "2029-03-19", claim.ReviewByFax)
	e.askReview(v.ClaimID, http.StatusBadRequest, reviewAskedOn, "pigeon")
	e.reviewSaid(v.ClaimID, http.StatusConflict, claim.ReviewAllowed, reviewAskedOn)
}

func TestReview_OnlyADenialForTheTwoYearsIsReviewed(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.askReview(v.ClaimID, http.StatusConflict, visitDay, claim.ReviewByFax)
	e.reviewSaid(v.ClaimID, http.StatusConflict, claim.ReviewAllowed, visitDay)
}

func TestReview_AnAllowedClaimWaitsForItsPaymentWhichFindsIt(t *testing.T) {
	e := newEnv(t)
	v := e.underReview()

	e.reviewSaid(v.ClaimID, http.StatusOK, claim.ReviewAllowed, reviewLetter)

	got := e.read(v.ClaimID)
	st := got.ClaimStatus
	if st.State != claim.StateWithPayer || st.Label != "Two Year Claim Review allowed" || st.Reason != "The payer's letter is dated Apr 20, 2029. The payer's remittance will say what it pays." || st.Action != nil {
		t.Fatalf("status = %+v", st)
	}
	if len(got.ReviewSteps) != 2 || got.ReviewSteps[0].Step != claim.ReviewAllowed || e.activityCount("claim_review_answered") != 1 {
		t.Fatalf("steps = %+v", got.ReviewSteps)
	}
	e.wantPaid(v.ClaimID, v.PatientControlNumber)
	if after := e.read(v.ClaimID); after.ClaimStatus.Review != nil || len(after.ReviewSteps) != 2 {
		t.Fatalf("review = %+v, steps = %+v", after.ClaimStatus.Review, after.ReviewSteps)
	}
}

func TestReview_APaymentWithNoAnswerRecordedFindsTheClaim(t *testing.T) {
	e := newEnv(t)
	v := e.underReview()
	e.wantPaid(v.ClaimID, v.PatientControlNumber)
}

func TestReview_ANotAllowedClaimEndsUntilTheReviewIsAskedForAgain(t *testing.T) {
	e := newEnv(t)
	v := e.underReview()

	e.reviewSaid(v.ClaimID, http.StatusOK, claim.ReviewNotAllowed, reviewLetter)

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateCannotSend || st.Label != "Two Year Claim Review not allowed" || st.Reason != "The payer's letter is dated Apr 20, 2029." {
		t.Fatalf("status = %+v", st)
	}
	e.askReview(v.ClaimID, http.StatusOK, "2029-04-25", claim.ReviewByFax)
	if st := e.read(v.ClaimID).ClaimStatus; st.Label != labelAskedFor {
		t.Fatalf("status = %+v", st)
	}
}

func TestReview_AnAnswerNamesTheFieldAtFault(t *testing.T) {
	e := newEnv(t)
	v := e.underReview()
	e.reviewSaid(v.ClaimID, http.StatusBadRequest, claim.ReviewAsked, reviewLetter)
	e.reviewSaid(v.ClaimID, http.StatusBadRequest, claim.ReviewAllowed, "")
	e.reviewSaid(v.ClaimID, http.StatusBadRequest, claim.ReviewAllowed, "2029-05-02")
	e.reviewSaid(v.ClaimID, http.StatusBadRequest, claim.ReviewAllowed, "2029-03-27")
}

func TestReview_AnErasedClientsReviewIsNotRecorded(t *testing.T) {
	e := newErasableEnv(t)
	v := e.underReview()
	e.eraseHeld()
	if r := e.read(v.ClaimID).ClaimStatus.Review; r == nil || !r.CanRecordAnswer {
		t.Fatalf("held: review = %+v", r)
	}
	e.finishHold()
	if r := e.read(v.ClaimID).ClaimStatus.Review; r == nil || r.CanRecordRequest || r.CanRecordAnswer {
		t.Fatalf("finished: review = %+v", r)
	}
	e.reviewSaid(v.ClaimID, http.StatusConflict, claim.ReviewAllowed, reviewLetter)
}
