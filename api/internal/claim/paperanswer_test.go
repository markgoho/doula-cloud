package claim_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/claimmoney"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	stepPaper     = "paper-answer"
	caseNoDay     = "no day"
	caseNoReason  = "no reason"
	fieldAnswer   = "answer"
	paperDay      = "2027-06-25"
	paperEntered  = "2027-07-01"
	paperWords    = "Edit 00131, provider not approved for service"
	paperTCN      = "2717500012345670"
	paperNeedsTCN = "To correct or withdraw this Claim, enter its TCN from the remittance."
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

func paperPaidWith(cents int64, number string) claim.PaperAnswerRequest {
	req := paperPaid(cents)
	req.ClaimNumber = number
	return req
}

func newMoneyEnv(t *testing.T) *env {
	t.Helper()
	return newEnv(t, fixture.AlsoMounting(fixture.Routes(func(g *staffauth.GatedRouter, _ *idempotency.Router) { claimmoney.Mount(g) })))
}

func (e *env) money() claimmoney.Response {
	e.T.Helper()
	return reqtest.Expect[claimmoney.Response](e.T, http.MethodGet, e.PracticeURL("/claim-payments"), http.StatusOK, e.SignedIn)
}

func (e *env) wantMoney(total, paper int64, deposits int) claimmoney.Response {
	e.T.Helper()
	got := e.money()
	var sum, fromPaper int64
	for _, d := range got.Deposits {
		for _, c := range d.Claims {
			sum += c.PaidCents
		}
	}
	for _, p := range got.Payers {
		fromPaper += p.PaperCents
	}
	if got.TotalCents != total || sum != total || fromPaper != paper || got.DepositCount != deposits || len(got.Deposits) != deposits {
		e.T.Fatalf("payments = %+v, want %d in all, %d of it from paper, in %d deposits", got, total, paper, deposits)
	}
	return got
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
	if st.State != claim.StatePaid || st.PaidCents == nil || *st.PaidCents != 8437 || st.Reason != "The payer paid $84.37 on Jun 25, 2027. "+paperNeedsTCN ||
		st.CanVoid || st.CanRecordAnswer || !st.CanCheckStatus || st.PaperAnswer == nil {
		t.Fatalf("status = %+v", st)
	}
	if after.Mailing != nil && after.Mailing.Again {
		t.Fatal("an answered Claim can be mailed again")
	}
	said := after.SpokenAnswers
	if len(said) != 1 || said[0].GivenBy != claim.GivenOnPaper || said[0].PaidCents == nil || *said[0].PaidCents != 8437 || said[0].AnsweredOn != paperDay ||
		said[0].RecordedByName != doulaName || said[0].RecordedOn != paperEntered || said[0].Replaced {
		t.Fatalf("answers = %+v", said)
	}
	if e.count("claim_payments") != 0 || e.activityCount(actionPaper) != 1 ||
		!testdb.Scalar[bool](t, e.DB.Admin, `SELECT diff ? 'enc' AND actor_staff_id = $1 FROM activity WHERE action = 'claim_paper_answer_recorded'`, e.Staff.ID) {
		t.Fatal("the answer is not one sealed Activity entry of its own, apart from what the payer sent")
	}
}

func TestPaperAnswer_PaidWithoutTheNumberSaysWhatACorrectionNeeds(t *testing.T) {
	e := newEnv(t)
	v := e.mailedInJune()

	st := e.paperSaid(v.ClaimID, paperPaid(5000)).ClaimStatus

	if st.State != claim.StatePaidInPart || st.Label != "Paid in part ($50.00 of $84.37)" || st.Reason != "The payer paid $50.00 on Jun 25, 2027. "+paperNeedsTCN || st.Action != nil || st.CanVoid {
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
		"a number cut short":   {"claimNumber", func(r *claim.PaperAnswerRequest) { *r = paperPaidWith(5000, "2717-500012345") }},
		"a number with a word": {"claimNumber", func(r *claim.PaperAnswerRequest) { *r = paperPaidWith(5000, "271750001234567A") }},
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

func TestPaperAnswer_PaidCountsInThePayerPaymentsUntilTheRemittanceComes(t *testing.T) {
	e := newMoneyEnv(t)
	v := e.mailedInJune()
	e.paperSaid(v.ClaimID, paperPaid(8000))
	e.moveTo(paperNow.Add(time.Hour))
	e.paperSaid(v.ClaimID, paperPaid(5000))

	got := e.wantMoney(5000, 5000, 1)
	if d := got.Deposits[0]; d.TraceNumber != "" || d.ID == "" || d.PaidOn != paperDay || d.PayerName != payerName || d.FromPaper == nil ||
		d.FromPaper.EnteredByName != doulaName || d.FromPaper.EnteredOn != paperEntered || d.Claims[0].State != claimmoney.StatePaidInPart {
		t.Fatalf("deposit = %+v", d)
	}

	e.remit("TRN-P1", paying(v.PatientControlNumber, 5000))

	if d := e.wantMoney(5000, 0, 1).Deposits[0]; d.TraceNumber != "TRN-P1" || d.FromPaper != nil {
		t.Fatalf("deposit = %+v", d)
	}
}

func TestPaperAnswer_AStatusAnswerThatSaysDeniedTakesTheMoneyOut(t *testing.T) {
	e := newMoneyEnv(t)
	e.enrollForStatus()
	v := e.mailedInJune()
	e.paperSaid(v.ClaimID, paperPaid(5000))
	e.moveTo(paperNow.Add(time.Hour))

	e.payerSays(v, "F2")

	e.wantMoney(0, 0, 0)
}

func TestPaperAnswer_ThePayersNumberOpensACorrection(t *testing.T) {
	e := newMoneyEnv(t)
	v := e.mailedInJune()

	paid := e.paperSaid(v.ClaimID, paperPaidWith(5000, " 2717-500012345-6-7 0"))

	if st := paid.ClaimStatus; !offers(st, claim.ActionCorrect) || !st.CanVoid || strings.Contains(st.Reason, paperNeedsTCN) || paid.SpokenAnswers[0].ClaimNumber != paperTCN {
		t.Fatalf("status = %+v, answers = %+v", st, paid.SpokenAnswers)
	}
	e.correct(v.ClaimID)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{DelayReason: codeEligibility, DelayEndedOn: paperDay})
	e.drain()
	sent := e.lastSubmission()
	if sent.Resubmission == nil || sent.Resubmission.Void || sent.Resubmission.PayerClaimNumber != paperTCN {
		t.Fatalf("resubmission = %+v", sent.Resubmission)
	}

	e.anHourPasses()
	e.remitOn(paperEntered, "TRN-P2", remitted("22", v.PatientControlNumber, paperTCN, -5000, ""))
	e.wantMoney(0, 5000, 2)
	e.remitOn(paperEntered, "TRN-P3", remitted("1", sent.PatientControlNumber, "TCN-NEW", 8437, ""))

	e.wantMoney(8437, 5000, 3)
	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StatePaid || *st.PaidCents != 8437 {
		t.Fatalf("status = %+v", st)
	}
}

func TestPaperAnswer_ThePayersNumberOpensAWithdrawal(t *testing.T) {
	e := newMoneyEnv(t)
	v := e.mailedInJune()
	e.paperSaid(v.ClaimID, paperPaidWith(8437, paperTCN))

	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()

	sent := e.lastSubmission()
	if sent.Resubmission == nil || !sent.Resubmission.Void || sent.Resubmission.PayerClaimNumber != paperTCN {
		t.Fatalf("resubmission = %+v", sent.Resubmission)
	}
	e.anHourPasses()
	e.remitOn(paperEntered, "TRN-P4", remitted("22", v.PatientControlNumber, paperTCN, -8437, ""))
	e.wantMoney(0, 8437, 2)
	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateVoided {
		t.Fatalf("status = %+v", st)
	}
}

func TestPaperAnswer_ABareReversalLeavesNothingPaid(t *testing.T) {
	e := newMoneyEnv(t)
	v := e.mailedInJune()
	e.paperSaid(v.ClaimID, paperPaidWith(5000, paperTCN))
	e.moveTo(paperNow.Add(time.Hour))

	e.remitOn(paperEntered, "TRN-P5", remitted("22", v.PatientControlNumber, paperTCN, -5000, ""))

	e.wantMoney(0, 5000, 2)
	got := e.read(v.ClaimID)
	if st := got.ClaimStatus; st.State != claim.StateNotPaid || *st.PaidCents != 0 || got.SpokenAnswers[0].Replaced {
		t.Fatalf("status = %+v, answers = %+v", st, got.SpokenAnswers)
	}
}

func TestPaperAnswer_ACorrectionPaidOnPaperTakesOffWhatItReplaced(t *testing.T) {
	for name, tc := range map[string]struct {
		pay   func(e *env, v claim.View)
		paper int64
	}{
		"paid on paper before": {func(e *env, v claim.View) { e.paperSaid(v.ClaimID, paperPaidWith(5000, paperTCN)) }, 8437},
		"paid by a remittance before": {func(e *env, v claim.View) {
			e.remitOn(paperDay, "TRN-P6", clearinghouse.RemittedClaim{PatientControlNumber: v.PatientControlNumber, PayerClaimNumber: paperTCN, StatusCode: "1", PaidCents: 5000})
		}, 3437},
	} {
		t.Run(name, func(t *testing.T) {
			e := newMoneyEnv(t)
			v := e.mailedInJune()
			tc.pay(e, v)
			e.correct(v.ClaimID)
			late := courtMailing()
			late.MailedOn, late.DelayEndedOn = paperEntered, "2027-06-28"
			e.mail(v.ClaimID, http.StatusOK, late)
			e.moveTo(paperNow.AddDate(0, 0, 9))
			second := paperPaidWith(8437, "2719100012345670")
			second.AnsweredOn = "2027-07-09"

			e.paperSaid(v.ClaimID, second)

			got := e.wantMoney(8437, tc.paper, 2)
			if claims := got.Deposits[0].Claims; len(claims) != 2 || claims[0].State != claimmoney.StateReversed || claims[0].PaidCents != -5000 || claims[1].State != claimmoney.StatePaid {
				t.Fatalf("claims = %+v", claims)
			}
			e.moveTo(paperNow.AddDate(0, 0, 10))
			e.remitOn("2027-07-09", "TRN-P7", remitted("22", v.PatientControlNumber, paperTCN, -5000, ""))
			if total := e.money().TotalCents; total != 8437 {
				t.Fatalf("total = %d once the payer took the first payment back itself", total)
			}
		})
	}
}

func TestPaperAnswer_ACorrectionOpenUnderAnotherNumberIsStale(t *testing.T) {
	e := newEnv(t)
	v := e.mailedInJune()
	e.paperSaid(v.ClaimID, paperPaidWith(5000, paperTCN))
	draft := e.correct(v.ClaimID)
	if draft.ClaimStatus.State != claim.StateNotSent {
		t.Fatalf("status = %+v", draft.ClaimStatus)
	}

	e.remitOn(paperEntered, "TRN-P8", remitted("1", v.PatientControlNumber, "TCN-SENT", 5000, ""))

	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateCannotSend || !strings.Contains(st.Reason, claim.MsgAnsweredSinceSent) {
		t.Fatalf("status = %+v", st)
	}
}
