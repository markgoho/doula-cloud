package claim_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	stepPaper     = "paper-answer"
	caseNoDay     = "no day"
	caseNoReason  = "no reason"
	fieldAnswer   = "answer"
	paperDay      = "2027-06-25"
	paperWords    = "Edit 00131, provider not approved for service"
	actionPaper   = "claim_paper_answer_recorded"
	paperLateDay  = "2029-04-20"
	paperReviewBy = "2029-06-19"
)

var (
	paperNow     = time.Date(2027, 7, 1, 16, 0, 0, 0, time.UTC)
	paperLateNow = time.Date(2029, 5, 1, 16, 0, 0, 0, time.UTC)
)

func paperPaid(cents int64) claim.PaperAnswerRequest {
	return claim.PaperAnswerRequest{Answer: claim.AnswerPaid, PaidCents: cents, AnsweredOn: paperDay}
}

func paperDenied() claim.PaperAnswerRequest {
	return claim.PaperAnswerRequest{Answer: claim.AnswerDenied, Reason: "  " + paperWords + " ", AnsweredOn: paperDay}
}

func (e *env) paperSaid(claimID string, req claim.PaperAnswerRequest) claim.View {
	e.T.Helper()
	return reqtest.Expect[claim.View](e.T, http.MethodPost, e.base()+"/"+claimID+"/"+stepPaper, http.StatusOK, e.SignedIn, reqtest.JSON(req))
}

func (e *env) mailedInJune() claim.View {
	e.T.Helper()
	v := e.mailed()
	e.moveTo(paperNow)
	return v
}

func TestPaperAnswer_PaidSaysTheAmountAndWhoEnteredIt(t *testing.T) {
	e := newEnv(t)
	v := e.mailedInJune()
	if q := e.read(v.ClaimID).ClaimStatus.PaperAnswer; q == nil || q.From != mailedDay || q.TooLate != "" || q.Again {
		t.Fatalf("paper answer = %+v", q)
	}

	after := e.paperSaid(v.ClaimID, paperPaid(8437))

	st := after.ClaimStatus
	if st.State != claim.StatePaid || st.PaidCents == nil || *st.PaidCents != 8437 || st.Reason != "The payer paid $84.37 on Jun 25, 2027." ||
		st.CanVoid || st.CanRecordAnswer || !st.CanCheckStatus || st.PaperAnswer == nil {
		t.Fatalf("status = %+v", st)
	}
	if after.Mailing != nil && after.Mailing.Again {
		t.Fatal("an answered Claim can be mailed again")
	}
	said := after.SpokenAnswers
	if len(said) != 1 || said[0].GivenBy != claim.GivenOnPaper || said[0].PaidCents == nil || *said[0].PaidCents != 8437 || said[0].AnsweredOn != paperDay ||
		said[0].RecordedByName != doulaName || said[0].RecordedOn != "2027-07-01" || said[0].Replaced {
		t.Fatalf("answers = %+v", said)
	}
	if e.count("claim_payments") != 0 || e.activityCount(actionPaper) != 1 ||
		!testdb.Scalar[bool](t, e.DB.Admin, `SELECT diff ? 'enc' AND actor_staff_id = $1 FROM activity WHERE action = 'claim_paper_answer_recorded'`, e.Staff.ID) {
		t.Fatal("the answer is not one sealed Activity entry of its own, apart from what the payer sent")
	}
}

func TestPaperAnswer_PaidInPartOffersNoStepThatNeedsThePayersNumber(t *testing.T) {
	e := newEnv(t)
	v := e.mailedInJune()

	st := e.paperSaid(v.ClaimID, paperPaid(5000)).ClaimStatus

	if st.State != claim.StatePaidInPart || st.Label != "Paid in part ($50.00 of $84.37)" || st.Reason != "The payer paid $50.00 on Jun 25, 2027." || st.Action != nil || st.CanVoid {
		t.Fatalf("status = %+v", st)
	}
}

func TestPaperAnswer_DeniedGivesTheReasonAndOpensTheResend(t *testing.T) {
	e := newEnv(t)
	v := e.mailedInJune()

	st := e.paperSaid(v.ClaimID, paperDenied()).ClaimStatus

	if st.State != claim.StateNotPaid || st.Reason != "The payer denied this Claim on Jun 25, 2027: "+paperWords+"." || !offers(st, claim.ActionCorrect) ||
		st.Deadline == nil || st.Deadline.Date != "2027-08-24" || !st.PaperAnswer.Again {
		t.Fatalf("status = %+v", st)
	}
	e.act(v.ClaimID, "correct", http.StatusOK)
	draft := e.read(v.ClaimID)
	if draft.Version != 2 || draft.FrequencyCode != claim.FrequencyOriginal || draft.ClaimStatus.PaperAnswer != nil {
		t.Fatalf("draft = %+v", draft)
	}
	if draft.Correction == nil || !strings.Contains(draft.Correction.NamedBecause, paperWords) {
		t.Fatalf("correction = %+v", draft.Correction)
	}
	late := e.read(v.ClaimID).Late
	if late == nil || !slices.ContainsFunc(late.Reasons, func(r claim.LateReason) bool { return r.Code == codeRejected && r.AnsweredOn == paperDay }) {
		t.Fatalf("late = %+v, want the resend's reason counted from the paper remittance", late)
	}
}

func TestPaperAnswer_ARemittanceWinsWheneverItComes(t *testing.T) {
	e := newEnv(t)
	v := e.mailedInJune()
	e.paperSaid(v.ClaimID, paperDenied())

	e.wantPaid(v.ClaimID, v.PatientControlNumber)

	after := e.read(v.ClaimID)
	if said := after.SpokenAnswers; len(said) != 1 || !said[0].Replaced || said[0].SentSince == nil || said[0].SentSince.PaidCents == nil {
		t.Fatalf("answers = %+v", said)
	}
	if after.ClaimStatus.PaperAnswer != nil {
		t.Fatal("still asks for the paper answer")
	}
	e.act(v.ClaimID, stepPaper, http.StatusConflict, reqtest.JSON(paperDenied()))
}

func TestPaperAnswer_AStatusAnswerThatSaysOtherwiseWins(t *testing.T) {
	e := newEnv(t)
	e.enrollForStatus()
	v := e.mailedInJune()
	e.paperSaid(v.ClaimID, paperDenied())
	e.moveTo(paperNow.Add(time.Hour))
	e.payerSays(v, "F2")
	if after := e.read(v.ClaimID); after.ClaimStatus.State != claim.StateNotPaid || after.SpokenAnswers[0].Replaced {
		t.Fatalf("a status answer that agrees replaced it: %+v", after.ClaimStatus)
	}

	e.payerSays(v, "F1")

	after := e.read(v.ClaimID)
	if st := after.ClaimStatus; st.State != claim.StateWithPayer || st.PaperAnswer == nil || st.PaperAnswer.Again || !after.SpokenAnswers[0].Replaced {
		t.Fatalf("status = %+v", st)
	}
	e.moveTo(paperNow.Add(2 * time.Hour))
	if st := e.paperSaid(v.ClaimID, paperPaid(8437)).ClaimStatus; st.State != claim.StatePaid {
		t.Fatalf("status = %+v", st)
	}
}

func TestPaperAnswer_ASecondEntryPutsTheFirstRight(t *testing.T) {
	e := newEnv(t)
	v := e.mailedInJune()
	e.paperSaid(v.ClaimID, paperPaid(8400))
	e.moveTo(paperNow.Add(time.Hour))

	after := e.paperSaid(v.ClaimID, paperPaid(8437))

	if said := after.SpokenAnswers; after.ClaimStatus.State != claim.StatePaid || len(said) != 2 || said[0].Replaced || !said[1].Replaced || *said[1].PaidCents != 8400 {
		t.Fatalf("status = %+v, answers = %+v", after.ClaimStatus, said)
	}
}

func TestPaperAnswer_ADenialAsOverTwoYearsOldOpensTheReview(t *testing.T) {
	e := newEnv(t)
	v := e.mailed()
	e.moveTo(paperLateNow)
	if q := e.read(v.ClaimID).ClaimStatus.PaperAnswer; q == nil || q.TooLate == "" {
		t.Fatalf("paper answer = %+v", q)
	}
	early := claim.PaperAnswerRequest{Answer: claim.AnswerDeniedTooLate, AnsweredOn: paperDay}
	e.act(v.ClaimID, stepPaper, http.StatusBadRequest, reqtest.JSON(early))

	st := e.paperSaid(v.ClaimID, claim.PaperAnswerRequest{Answer: claim.AnswerDeniedTooLate, AnsweredOn: paperLateDay}).ClaimStatus

	if st.Label != labelReview || st.Review == nil || st.Review.RequestBy != paperReviewBy || !strings.Contains(st.Reason, "The payer denied this Claim on Apr 20, 2029, past the last day this care could be paid for.") {
		t.Fatalf("status = %+v, review = %+v", st, st.Review)
	}
	e.askReview(v.ClaimID, http.StatusOK, "2029-04-25", claim.ReviewByFax)
	if st := e.read(v.ClaimID).ClaimStatus; st.Label != labelAskedFor {
		t.Fatalf("status = %+v", st)
	}
	e.wantPaid(v.ClaimID, v.PatientControlNumber)
}

func TestPaperAnswer_NamesTheFieldAtFault(t *testing.T) {
	e := newEnv(t)
	v := e.mailedInJune()
	for name, tc := range map[string]struct {
		field  string
		change func(*claim.PaperAnswerRequest)
	}{
		caseNoDay:              {dayField, func(r *claim.PaperAnswerRequest) { r.AnsweredOn = "" }},
		"a day still to come":  {dayField, func(r *claim.PaperAnswerRequest) { r.AnsweredOn = "2027-07-02" }},
		"before the mailing":   {dayField, func(r *claim.PaperAnswerRequest) { r.AnsweredOn = denialDay }},
		caseNoReason:           {"reason", func(r *claim.PaperAnswerRequest) { r.Reason = "  " }},
		"a reason too long":    {"reason", func(r *claim.PaperAnswerRequest) { r.Reason = strings.Repeat("a", 301) }},
		"nothing paid":         {"paidCents", func(r *claim.PaperAnswerRequest) { r.Answer = claim.AnswerPaid }},
		"no answer":            {fieldAnswer, func(r *claim.PaperAnswerRequest) { r.Answer = "" }},
		"no review to go with": {fieldAnswer, func(r *claim.PaperAnswerRequest) { r.Answer = claim.AnswerDeniedTooLate }},
	} {
		body := paperDenied()
		tc.change(&body)
		refused := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.base()+"/"+v.ClaimID+"/"+stepPaper, http.StatusBadRequest, e.SignedIn, reqtest.JSON(body))
		if refused.Details[tc.field] == "" {
			t.Errorf("%s: details = %v, want %s", name, refused.Details, tc.field)
		}
	}
	if e.count("claim_payer_answers") != 0 {
		t.Fatal("a refused answer was kept")
	}
}

func TestPaperAnswer_IsNotTakenForAClaimSentElectronically(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	if v.ClaimStatus.PaperAnswer != nil {
		t.Fatal("offered")
	}
	e.act(v.ClaimID, stepPaper, http.StatusConflict, reqtest.JSON(paperDenied()))
}

func TestPaperAnswer_IsRefusedToAStranger(t *testing.T) {
	e := newEnv(t)
	v := e.mailedInJune()
	reqtest.ExpectStatus(t, http.MethodPost, e.base()+"/"+v.ClaimID+"/"+stepPaper, http.StatusForbidden, e.As(e.Colleague(fixture.Doula())), reqtest.JSON(paperDenied()))
}

func TestPaperAnswer_TheReasonGoesWhenTheHoldEnds(t *testing.T) {
	e := newErasableEnv(t)
	v := e.mailedInJune()
	e.paperSaid(v.ClaimID, paperDenied())
	e.eraseHeld()
	if got := e.read(v.ClaimID); !strings.Contains(got.ClaimStatus.Reason, paperWords) {
		t.Fatalf("held: %+v", got.ClaimStatus)
	}

	e.finishHold()

	got := e.read(v.ClaimID)
	if got.SpokenAnswers[0].Reason != "" || !strings.HasPrefix(got.ClaimStatus.Reason, "The payer denied this Claim on Jun 25, 2027.") || got.ClaimStatus.PaperAnswer != nil {
		t.Fatalf("finished: %+v, %+v", got.ClaimStatus, got.SpokenAnswers)
	}
}
