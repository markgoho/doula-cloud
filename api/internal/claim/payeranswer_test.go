package claim_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	callDay  = "2027-03-20"
	dayField = "answeredOn"
)

func spoken(answer claim.PayerAnswer) claim.PayerAnswerRequest {
	return claim.PayerAnswerRequest{Answer: answer, SpokeTo: "Dana at the call center", AnsweredOn: callDay, Reference: "CALL-778"}
}

func (e *env) callSaid(v claim.View, answer claim.PayerAnswer) claim.View {
	e.T.Helper()
	return reqtest.Expect[claim.View](e.T, http.MethodPost, e.base()+"/"+v.ClaimID+"/payer-answer", http.StatusOK, e.SignedIn, reqtest.JSON(spoken(answer)))
}

// undecided is a Claim the payer paid nothing on, whose status answer did not
// say if it was denied.
func (e *env) undecided() claim.View {
	e.T.Helper()
	v := e.sentAndEnrolled()
	e.remit("TRN-D1", remitted("2", v.PatientControlNumber, "TCN-1", 0, deniedCode))
	e.payerSays(v, "F0")
	return e.read(v.ClaimID)
}

func TestPayerAnswer_IsOfferedOnlyOnceAStatusCheckDidNotSettleIt(t *testing.T) {
	e := newEnv(t)
	v := e.sentAndEnrolled()
	e.act(v.ClaimID, "payer-answer", http.StatusConflict, reqtest.JSON(spoken(claim.AnswerDenied)))
	e.remit("TRN-D1", remitted("2", v.PatientControlNumber, "TCN-1", 0, deniedCode))
	if e.read(v.ClaimID).ClaimStatus.CanRecordAnswer {
		t.Fatal("offered before a status check was tried")
	}
	e.act(v.ClaimID, "payer-answer", http.StatusConflict, reqtest.JSON(spoken(claim.AnswerDenied)))

	e.payerSays(v, "F0")
	if st := e.read(v.ClaimID).ClaimStatus; !st.CanRecordAnswer || !offers(st, claim.ActionCheckStatus) || st.CanCheckStatus {
		t.Fatalf("status = %+v", st)
	}
	e.payerSays(v, "F2")
	if e.read(v.ClaimID).ClaimStatus.CanRecordAnswer {
		t.Fatal("offered after the payer said it denied the Claim")
	}
	e.act(v.ClaimID, "payer-answer", http.StatusConflict, reqtest.JSON(spoken(claim.AnswerPaidAtZero)))
}

func TestPayerAnswer_DeniedOpensTheStepADenialOpens(t *testing.T) {
	e := newEnv(t)
	v := e.undecided()

	after := e.callSaid(v, claim.AnswerDenied)

	st := after.ClaimStatus
	if st.State != claim.StateNotPaid || !offers(st, claim.ActionCorrect) || st.CanVoid || !st.CanRecordAnswer || !st.CanCheckStatus ||
		st.Deadline == nil || st.Deadline.Date != correctByDay {
		t.Fatalf("status = %+v, want a denial's next step with 60 days from the remittance", st)
	}
	if want := (claim.SpokenAnswer{Answer: claim.AnswerDenied, SpokeTo: "Dana at the call center", AnsweredOn: callDay, Reference: "CALL-778", RecordedByName: doulaName, RecordedOn: callDay}); len(after.SpokenAnswers) != 1 || after.SpokenAnswers[0] != want {
		t.Fatalf("spoken answers = %+v", after.SpokenAnswers)
	}
	if e.activityCount("claim_payer_answer_recorded") != 1 || e.count("claim_status_checks") != 1 ||
		testdb.Scalar[string](t, e.DB.Admin, `SELECT actor_staff_id::text FROM activity WHERE action = 'claim_payer_answer_recorded'`) != e.Staff.ID ||
		!testdb.Scalar[bool](t, e.DB.Admin, `SELECT diff ? 'enc' FROM activity WHERE action = 'claim_payer_answer_recorded'`) {
		t.Fatal("the answer is not one sealed Activity entry of its own, with who recorded it")
	}
	e.wantOriginal(v)
}

func TestPayerAnswer_PaidAtZeroOpensTheStepsAPaymentOpens(t *testing.T) {
	e := newEnv(t)
	v := e.undecided()

	st := e.callSaid(v, claim.AnswerPaidAtZero).ClaimStatus

	if st.State != claim.StatePaidInPart || !offers(st, claim.ActionCorrect) || !st.CanVoid {
		t.Fatalf("status = %+v", st)
	}
	e.wantReplacementOf(v, "TCN-1")
}

func TestPayerAnswer_IsTakenWithNoStatusCheckFromAPayerThatTakesNone(t *testing.T) {
	e := newEnv(t)
	v := e.sentToPlan(planHIP, "HIP / EmblemHealth")
	e.remit("TRN-D1", remitted("2", v.PatientControlNumber, "TCN-1", 0, deniedCode))
	if !e.read(v.ClaimID).ClaimStatus.CanRecordAnswer {
		t.Fatal("not offered")
	}

	st := e.callSaid(v, claim.AnswerPaidAtZero).ClaimStatus
	if !offers(st, claim.ActionCorrect) || !st.CanVoid || st.CanCheckStatus {
		t.Fatalf("status = %+v", st)
	}
}

func TestPayerAnswer_SettlesAPaymentThePayerTookBack(t *testing.T) {
	e := newEnv(t)
	v := e.sentAndEnrolled()
	e.remit("TRN-1", remitted("1", v.PatientControlNumber, "TCN-1", 5000, "97"))
	e.aDayPasses()
	e.remit("TRN-2", remitted("22", v.PatientControlNumber, "TCN-1", -5000, ""))
	e.payerSays(v, "F0")

	if st := e.callSaid(v, claim.AnswerDenied).ClaimStatus; !offers(st, claim.ActionCorrect) || st.CanVoid {
		t.Fatalf("status = %+v", st)
	}
}

func TestPayerAnswer_AStatusAnswerFromThePayerReplacesIt(t *testing.T) {
	e := newEnv(t)
	v := e.undecided()
	e.callSaid(v, claim.AnswerDenied)

	e.payerSays(v, "F0")
	if after := e.read(v.ClaimID); !offers(after.ClaimStatus, claim.ActionCorrect) || after.SpokenAnswers[0].Replaced {
		t.Fatalf("a status answer that settles nothing replaced it: %+v", after)
	}

	e.payerSays(v, "F1")
	after := e.read(v.ClaimID)
	if st := after.ClaimStatus; st.State != claim.StatePaidInPart || !st.CanVoid || st.CanRecordAnswer || st.CanCheckStatus {
		t.Fatalf("status = %+v", st)
	}
	said := after.SpokenAnswers[0]
	if !said.Replaced || said.SentSince == nil || said.SentSince.On != callDay || said.SentSince.Status != "Finalized: Answered" || said.SentSince.PaidCents != nil {
		t.Fatalf("spoken answer = %+v", said)
	}
}

func TestPayerAnswer_ALaterRemittanceReplacesIt(t *testing.T) {
	e := newEnv(t)
	v := e.undecided()
	e.callSaid(v, claim.AnswerDenied)
	e.aDayPasses()

	e.remit("TRN-D2", remitted("2", v.PatientControlNumber, "TCN-1", 0, deniedCode))

	after := e.read(v.ClaimID)
	if st := after.ClaimStatus; !offers(st, claim.ActionCheckStatus) || st.CanRecordAnswer {
		t.Fatalf("status = %+v, want the new remittance undecided", st)
	}
	if said := after.SpokenAnswers[0]; !said.Replaced || said.SentSince == nil || said.SentSince.PaidCents == nil || *said.SentSince.PaidCents != 0 {
		t.Fatalf("spoken answer = %+v", said)
	}
}

func TestPayerAnswer_ASecondCallReplacesTheFirstAndBothAreKept(t *testing.T) {
	e := newEnv(t)
	v := e.undecided()
	e.callSaid(v, claim.AnswerDenied)
	e.aDayPasses()
	e.Exec(`UPDATE claim_payments SET received_at = received_at - interval '1 day'`)
	e.Exec(`UPDATE claim_status_checks SET checked_at = checked_at + interval '1 day'`)

	after := e.callSaid(v, claim.AnswerPaidAtZero)

	said := after.SpokenAnswers
	if len(said) != 2 || said[0].Answer != claim.AnswerPaidAtZero || said[0].Replaced || !said[1].Replaced || said[1].SentSince != nil || !after.ClaimStatus.CanVoid {
		t.Fatalf("spoken answers = %+v, status = %+v", said, after.ClaimStatus)
	}
}

func TestPayerAnswer_ACorrectionOpenedOnAnAnswerThePayerContradictsCannotBeSent(t *testing.T) {
	e := newEnv(t)
	v := e.undecided()
	e.callSaid(v, claim.AnswerDenied)
	e.correct(v.ClaimID)
	e.aDayPasses()
	e.remit("TRN-2", remitted("1", v.PatientControlNumber, "TCN-1", 5000, "97"))

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateCannotSend || !strings.Contains(st.Reason, claim.MsgAnsweredSinceSent) {
		t.Fatalf("status = %+v", st)
	}
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})
	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+v.ClaimID, http.StatusNoContent, e.SignedIn)
	e.wantReplacementOf(v, "TCN-1")
}

func TestPayerAnswer_ACorrectionOpenedOnADenialALaterZeroReplacedCannotBeSent(t *testing.T) {
	e := newEnv(t)
	v := e.undecided()
	e.callSaid(v, claim.AnswerDenied)
	e.correct(v.ClaimID)
	e.aDayPasses()
	e.remit("TRN-D2", remitted("2", v.PatientControlNumber, "TCN-1", 0, deniedCode))

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateCannotSend || !strings.Contains(st.Reason, claim.MsgAnsweredSinceSent) {
		t.Fatalf("status = %+v", st)
	}
	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+v.ClaimID, http.StatusNoContent, e.SignedIn)
	if st := e.read(v.ClaimID).ClaimStatus; !offers(st, claim.ActionCheckStatus) {
		t.Fatalf("status = %+v", st)
	}
}

func TestPayerAnswer_IsNotTakenOnceTheClientIsErasedWithNothingHeld(t *testing.T) {
	e := newErasableEnv(t)
	v := e.undecided()
	e.callSaid(v, claim.AnswerDenied)
	e.eraseHeld()
	e.finishHold()

	st := e.read(v.ClaimID).ClaimStatus
	if st.CanRecordAnswer || st.CanCheckStatus || st.Action != nil || !strings.Contains(st.Reason, claim.MsgClientErased) {
		t.Fatalf("status = %+v", st)
	}
	e.act(v.ClaimID, "payer-answer", http.StatusConflict, reqtest.JSON(spoken(claim.AnswerDenied)))
}

func TestPayerAnswer_NamesTheFieldAtFault(t *testing.T) {
	e := newEnv(t)
	v := e.undecided()
	for name, c := range map[string]struct {
		field  string
		change func(*claim.PayerAnswerRequest)
	}{
		"no answer":             {"answer", func(r *claim.PayerAnswerRequest) { r.Answer = "" }},
		"nobody named":          {"spokeTo", func(r *claim.PayerAnswerRequest) { r.SpokeTo = "  " }},
		"a name too long":       {"spokeTo", func(r *claim.PayerAnswerRequest) { r.SpokeTo = strings.Repeat("a", 101) }},
		"a reference too long":  {"reference", func(r *claim.PayerAnswerRequest) { r.Reference = strings.Repeat("a", 101) }},
		"no day":                {dayField, func(r *claim.PayerAnswerRequest) { r.AnsweredOn = "" }},
		"a day still to come":   {dayField, func(r *claim.PayerAnswerRequest) { r.AnsweredOn = "2027-03-21" }},
		"before the remittance": {dayField, func(r *claim.PayerAnswerRequest) { r.AnsweredOn = "2027-03-01" }},
	} {
		body := spoken(claim.AnswerDenied)
		c.change(&body)
		refused := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.base()+"/"+v.ClaimID+"/payer-answer", http.StatusBadRequest, e.SignedIn, reqtest.JSON(body))
		if _, ok := refused.Details[c.field]; !ok {
			t.Errorf("%s: refusal = %+v, want it on %s", name, refused, c.field)
		}
	}
	if e.count("claim_payer_answers") != 0 {
		t.Fatal("a refused answer was kept")
	}
}

func TestPayerAnswer_IsRefusedToAStranger(t *testing.T) {
	e := newEnv(t)
	v := e.undecided()
	reqtest.ExpectStatus(t, http.MethodPost, e.base()+"/"+v.ClaimID+"/payer-answer", http.StatusForbidden, e.As(e.Colleague(fixture.Doula())), reqtest.JSON(spoken(claim.AnswerDenied)))
}
