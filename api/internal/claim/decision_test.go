package claim_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// The remittances here follow the shapes in eMedNY's sample 835 files: a
// denial arrives under claim status 1, 2 or 3 with a CO adjustment, and a
// reversal and its replacement arrive in one remittance under one patient
// control number and one payer number. No published sample shows a claim paid
// at zero, so that one is the denial's shape with the other status answer.

const deniedCode = "29"

func remitted(status, pcn, payerNumber string, cents int64, code string) clearinghouse.RemittedClaim {
	c := clearinghouse.RemittedClaim{
		PatientControlNumber: pcn, PayerClaimNumber: payerNumber, StatusCode: status, PaidCents: cents,
		Lines: []clearinghouse.RemittedLine{{ControlNumber: "1", PaidCents: cents}},
	}
	if code != "" {
		c.Lines[0].Adjustments = []clearinghouse.Adjustment{{GroupCode: "CO", ReasonCode: code, AmountCents: 8437}}
	}
	return c
}

func (e *env) payerSays(v claim.View, category string) {
	e.T.Helper()
	clearinghouse.Script(e.fake, clearinghouse.MethodCheckClaimStatus, clearinghouse.ClaimStatusResult{
		Claims: []clearinghouse.ClaimStatus{{PatientControlNumber: v.PatientControlNumber, CategoryCode: category, Category: "Finalized", Status: "Answered"}},
		Raw:    []byte(`{"status":true}`),
	}, nil)
	e.checkStatus(v.ClaimID, http.StatusOK)
}

func (e *env) sentAndEnrolled() claim.View {
	e.T.Helper()
	e.enrollForStatus()
	return e.sent()
}

// denied is a sent Claim the payer paid nothing on and then said it denied.
func (e *env) denied() claim.View {
	e.T.Helper()
	v := e.sentAndEnrolled()
	e.remit("TRN-D1", remitted("2", v.PatientControlNumber, "TCN-DENIED", 0, deniedCode))
	e.payerSays(v, "F2")
	return e.read(v.ClaimID)
}

// aDayPasses dates what the payer sent so far a day back, since every
// delivery in a test lands at the same instant.
func (e *env) aDayPasses() {
	e.T.Helper()
	e.Exec(`UPDATE claim_payments SET received_at = received_at - interval '1 day'`)
	e.Exec(`UPDATE claim_status_checks SET checked_at = checked_at - interval '1 day'`)
	e.Exec(`UPDATE claim_payer_answers SET recorded_at = recorded_at - interval '1 day'`)
}

func offers(st claim.Standing, code claim.ActionCode) bool {
	return st.Action != nil && st.Action.Code == code
}

func (e *env) wantOriginal(paidNothing claim.View) claim.View {
	e.T.Helper()
	draft := e.correctAndSend(paidNothing)
	got := e.lastSubmission()
	if draft.FrequencyCode != claim.FrequencyOriginal || got.Resubmission != nil || got.PatientControlNumber != draft.PatientControlNumber ||
		got.PatientControlNumber == paidNothing.PatientControlNumber {
		e.T.Fatalf("submission = %+v, want a new original with its own number and no payer number", got)
	}
	return draft
}

func (e *env) wantReplacementOf(v claim.View, number string) claim.View {
	e.T.Helper()
	draft := e.correctAndSend(v)
	got := e.lastSubmission()
	if draft.FrequencyCode != claim.FrequencyCorrection || got.Resubmission == nil || got.Resubmission.Void || got.Resubmission.PayerClaimNumber != number {
		e.T.Fatalf("resubmission = %+v, want a replacement of %s", got.Resubmission, number)
	}
	return draft
}

func TestDecision_NothingPaidAsksForAStatusCheckBeforeItIsCalledADenial(t *testing.T) {
	for _, status := range []string{"1", "2", "3"} {
		t.Run("claim status "+status, func(t *testing.T) {
			e := newEnv(t)
			v := e.sentAndEnrolled()
			e.remit("TRN-D1", remitted(status, v.PatientControlNumber, "TCN-1", 0, deniedCode))

			st := e.read(v.ClaimID).ClaimStatus
			if st.State != claim.StateNotPaid || !offers(st, claim.ActionCheckStatus) || st.CanVoid ||
				st.Deadline == nil || st.Deadline.Label != labelCorrect || st.TriesLeft == nil || *st.TriesLeft != 2 {
				t.Fatalf("status = %+v", st)
			}
			e.act(v.ClaimID, "correct", http.StatusConflict)
			e.void(v.ClaimID, http.StatusConflict, reasonWithdraw)

			for _, unsettling := range []string{"P1", "F0", "F3", "F4", "F5"} {
				e.payerSays(v, unsettling)
				if st = e.read(v.ClaimID).ClaimStatus; !offers(st, claim.ActionCheckStatus) || !strings.Contains(st.Reason, "Last checked Mar 20, 2027. Finalized: Answered.") {
					t.Fatalf("after %s, which does not say paid or denied = %+v", unsettling, st)
				}
			}
		})
	}
}

func TestDecision_WithoutAStatusEnrollmentTheCheckSaysWhatIsMissing(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.remit("TRN-D1", remitted("2", v.PatientControlNumber, "TCN-1", 0, deniedCode))

	refused := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.base()+"/"+v.ClaimID+"/check-status", http.StatusConflict, e.SignedIn)

	if refused.Message != "Your Practice is not enrolled for claim status checks with "+payerName+" yet" {
		t.Fatalf("refusal = %+v", refused)
	}
}

func TestDecision_APayerThatTakesNoStatusCheckIsAskedByThePerson(t *testing.T) {
	e := newEnv(t)
	v := e.sentToPlan(planHIP, "HIP / EmblemHealth")
	e.remit("TRN-D1", remitted("2", v.PatientControlNumber, "TCN-1", 0, deniedCode))

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateNotPaid || st.Action != nil || strings.Contains(st.Reason, "Check status") || !strings.Contains(st.Reason, "if it denied this Claim or paid it at $0.00") {
		t.Fatalf("status = %+v", st)
	}
}

func TestDecision_ADeniedClaimGoesAgainAsAnOriginalAndSpendsATry(t *testing.T) {
	e := newEnv(t)
	v := e.denied()
	st := v.ClaimStatus
	if st.State != claim.StateNotPaid || st.Label != "Not paid" || !offers(st, claim.ActionCorrect) || st.CanVoid {
		t.Fatalf("status = %+v", st)
	}

	draft := e.correct(v.ClaimID)
	if draft.Correction == nil || draft.Correction.OfVersion != 1 || draft.ClaimStatus.Deadline == nil || draft.ClaimStatus.Deadline.Date != correctByDay {
		t.Fatalf("draft = %+v, want a correction with 60 days from the remittance", draft)
	}
	two := 2
	e.editLine(v.ClaimID, draft.Lines[0].LineID, http.StatusOK, claim.LineEdit{Units: &two})
	second := e.wantOriginal(v)
	if e.versions(v.ClaimID) != 2 || e.activityCount("claim_corrected") != 1 ||
		testdb.Scalar[string](t, e.DB.Admin, `SELECT actor_staff_id::text FROM activity WHERE action = 'claim_corrected'`) != e.Staff.ID {
		t.Fatal("opening a denied Claim again is not one Activity entry with who did it")
	}

	e.remit("TRN-D2", remitted("4", second.PatientControlNumber, "TCN-2", 0, deniedCode))
	if st := e.read(v.ClaimID).ClaimStatus; st.TriesLeft == nil || *st.TriesLeft != 1 || !offers(st, claim.ActionCorrect) {
		t.Fatalf("after one resend = %+v", st)
	}
	third := e.wantOriginal(second)
	e.remit("TRN-D3", remitted("4", third.PatientControlNumber, "TCN-3", 0, deniedCode))
	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateCannotSend || st.TriesLeft == nil || *st.TriesLeft != 0 || st.Action != nil {
		t.Fatalf("after two resends = %+v", st)
	}
}

func TestDecision_ADeniedClaimDraftCanBeDroppedOrFiledAgainAfterARejection(t *testing.T) {
	e := newEnv(t)
	v := e.denied()
	e.correct(v.ClaimID)
	e.act(v.ClaimID, "correct", http.StatusOK)
	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+v.ClaimID, http.StatusNoContent, e.SignedIn)
	if got := e.read(v.ClaimID); got.VersionID != v.VersionID || *got.ClaimStatus.TriesLeft != 2 {
		t.Fatalf("after dropping = %+v", got.ClaimStatus)
	}

	second := e.wantOriginal(v)
	e.acknowledge(second.PatientControlNumber, rejected("Invalid diagnosis code"))
	e.act(v.ClaimID, "refile", http.StatusOK)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()

	if got := e.lastSubmission(); got.Resubmission != nil || got.PatientControlNumber != second.PatientControlNumber {
		t.Fatalf("submission = %+v", got)
	}
	e.remit("TRN-D2", remitted("4", second.PatientControlNumber, "TCN-2", 0, deniedCode))
	if st := e.read(v.ClaimID).ClaimStatus; *st.TriesLeft != 1 {
		t.Fatalf("one resend filed twice spent %d tries", 2-*st.TriesLeft)
	}
}

func TestDecision_AClaimPaidAtZeroIsReplacedOrWithdrawnByItsNumber(t *testing.T) {
	e := newEnv(t)
	v := e.sentAndEnrolled()
	e.remit("TRN-Z", remitted("1", v.PatientControlNumber, "TCN-ZERO", 0, "45"))
	e.payerSays(v, "F1")

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StatePaidInPart || st.Label != "Paid in part ($0.00 of $84.37)" || !offers(st, claim.ActionCorrect) || !st.CanVoid {
		t.Fatalf("status = %+v", st)
	}
	e.wantReplacementOf(v, "TCN-ZERO")
}

func TestDecision_AfterADeniedCorrectionTheLastPaidNumberIsStillTheOneNamed(t *testing.T) {
	e := newEnv(t)
	e.enrollForStatus()
	paid := e.partlyPaid()
	second := e.wantReplacementOf(paid, payerNumber)
	e.acknowledge(second.PatientControlNumber, accepted())
	e.remit("TRN-D2", remitted("2", second.PatientControlNumber, "TCN-DENIED", 0, deniedCode))
	if st := e.read(paid.ClaimID).ClaimStatus; st.CanVoid || !offers(st, claim.ActionCheckStatus) {
		t.Fatalf("before the payer says what it did = %+v", st)
	}
	e.payerSays(second, "F2")
	if st := e.read(paid.ClaimID).ClaimStatus; !st.CanVoid || !offers(st, claim.ActionCorrect) {
		t.Fatalf("after a denied correction = %+v", st)
	}

	third := e.wantReplacementOf(second, payerNumber)
	e.remit("TRN-D3", remitted("4", third.PatientControlNumber, "TCN-DENIED-2", 0, deniedCode))
	e.void(paid.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()
	if got := e.lastSubmission(); got.Resubmission == nil || !got.Resubmission.Void || got.Resubmission.PayerClaimNumber != payerNumber {
		t.Fatalf("withdrawal = %+v, want the paid version's number", got.Resubmission)
	}
}

func TestDecision_AReversalAndItsReplacementInOneRemittanceAreBothKept(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.remit("TRN-1", remitted("1", v.PatientControlNumber, "TCN-1", 5000, "97"))
	e.aDayPasses()

	e.remit("TRN-2",
		remitted("22", v.PatientControlNumber, "TCN-1", -5000, ""),
		remitted("1", v.PatientControlNumber, "TCN-1R", 6000, "97"))

	st := e.read(v.ClaimID).ClaimStatus
	if e.count("claim_payments") != 3 || st.State != claim.StatePaidInPart || st.Label != "Paid in part ($60.00 of $84.37)" || !st.CanVoid {
		t.Fatalf("payments = %d, status = %+v", e.count("claim_payments"), st)
	}
	if e.heldVisits(v.Lines[0].VisitID) != 1 {
		t.Fatal("a reversal nobody asked for freed the Visit")
	}
	e.wantReplacementOf(v, "TCN-1R")
}

func TestVoid_ARemittanceUnderTheWithdrawalsOwnNumberFreesTheVisits(t *testing.T) {
	e := newEnv(t)
	v, w := e.withdrawn()

	e.remit("TRN-VOID", remitted("22", w.PatientControlNumber, payerNumber, -5000, ""))

	if st := e.read(v.ClaimID).ClaimStatus; e.heldVisits(v.Lines[0].VisitID) != 0 || st.State != claim.StateVoided {
		t.Fatalf("status = %+v", st)
	}
}

func TestVoid_AReplacedPaymentDoesNotAnswerAWithdrawal(t *testing.T) {
	e := newEnv(t)
	v, w := e.withdrawn()
	e.acknowledge(w.PatientControlNumber, rejected(wordsNotOnFile))

	e.remit("TRN-2",
		remitted("22", v.PatientControlNumber, payerNumber, -5000, ""),
		remitted("1", v.PatientControlNumber, payerNumber, 6000, "97"))

	if st := e.read(v.ClaimID).ClaimStatus; e.heldVisits(v.Lines[0].VisitID) != 1 || st.State != claim.StatePaidInPart || !st.CanVoid {
		t.Fatalf("a Claim still paid freed its Visit, or reads as Withdrawn: %+v", st)
	}
}

// takenBack is a Claim whose payment the payer reversed a day later.
func (e *env) takenBack() claim.View {
	e.T.Helper()
	v := e.sentAndEnrolled()
	e.remit("TRN-1", remitted("1", v.PatientControlNumber, "TCN-1", 5000, "97"))
	e.aDayPasses()
	e.remit("TRN-2", remitted("22", v.PatientControlNumber, "TCN-1", -5000, ""))
	return v
}

func TestDecision_APaymentTakenBackIsNeitherPaidNorDeniedUntilThePayerSays(t *testing.T) {
	e := newEnv(t)
	v := e.takenBack()

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateNotPaid || !strings.HasPrefix(st.Reason, "The payer took back its payment on Mar 18, 2027.") ||
		!offers(st, claim.ActionCheckStatus) || st.CanVoid || e.heldVisits(v.Lines[0].VisitID) != 1 {
		t.Fatalf("status = %+v", st)
	}
	e.payerSays(v, "F2")
	e.wantOriginal(v)
}

func TestDecision_AStatusAnswerFromBeforeTheRemittanceDoesNotSettleIt(t *testing.T) {
	e := newEnv(t)
	v := e.sentAndEnrolled()
	e.payerSays(v, "F2")
	e.aDayPasses()
	e.remit("TRN-1", remitted("1", v.PatientControlNumber, "TCN-1", 0, deniedCode))

	if st := e.read(v.ClaimID).ClaimStatus; !offers(st, claim.ActionCheckStatus) {
		t.Fatalf("status = %+v", st)
	}
}

func (e *env) toPlan(payerID string) {
	e.T.Helper()
	e.Exec(`ALTER TABLE claim_lines DISABLE TRIGGER claim_lines_frozen`)
	e.Exec(`UPDATE claim_lines SET payer_id = $1`, payerID)
	e.Exec(`ALTER TABLE claim_lines ENABLE TRIGGER claim_lines_frozen`)
}

func TestDecision_APlanWithNoRuleOnFileBlocksADeniedClaimAndNotAPaidOne(t *testing.T) {
	t.Run("denied", func(t *testing.T) {
		e := newEnv(t)
		v := e.sent()
		e.remit("TRN-1", remitted("4", v.PatientControlNumber, "TCN-1", 0, deniedCode))
		e.toPlan(planFidelis)

		st := e.read(v.ClaimID).ClaimStatus
		if st.State != claim.StateNotPaid || st.Action != nil || !strings.Contains(st.Reason, "DoulaCloud does not know yet how Fidelis") {
			t.Fatalf("status = %+v", st)
		}
		e.act(v.ClaimID, "correct", http.StatusConflict)
	})
	t.Run("paid in part", func(t *testing.T) {
		e := newEnv(t)
		v := e.partlyPaid()
		e.toPlan(planFidelis)
		if draft := e.correct(v.ClaimID); draft.FrequencyCode != claim.FrequencyCorrection {
			t.Fatalf("draft = %+v", draft)
		}
	})
}
