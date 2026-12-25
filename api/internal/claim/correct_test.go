package claim_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	units               = "units"
	payerNumber         = "ICN-1"
	postpartumDiagnosis = "Z32.3"
	reasonWithdraw      = "Filed against the wrong Client"
	wordsNotOnFile      = "Claim not on file"
)

// partlyPaid is a sent Claim the payer paid in part, so a correction is open
// to it.
func (e *env) partlyPaid() claim.View {
	e.T.Helper()
	v := e.sent()
	e.remit("TRN-"+v.PatientControlNumber, paying(v.PatientControlNumber, 5000,
		clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "45", AmountCents: 1000},
		clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "97", AmountCents: 2437}))
	return e.read(v.ClaimID)
}

func (e *env) act(claimID, step string, want int, opts ...reqtest.Option) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPost, e.base()+"/"+claimID+"/"+step, want, append([]reqtest.Option{e.SignedIn}, opts...)...)
}

func (e *env) correct(claimID string) claim.View {
	e.T.Helper()
	return reqtest.Expect[claim.View](e.T, http.MethodPost, e.base()+"/"+claimID+"/correct", http.StatusOK, e.SignedIn)
}

func (e *env) editLine(claimID, lineID string, want int, body claim.LineEdit) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.base()+"/"+claimID+"/lines/"+lineID, want, e.SignedIn, reqtest.JSON(body))
}

func (e *env) void(claimID string, want int, reason string) {
	e.T.Helper()
	e.act(claimID, "void", want, reqtest.JSON(claim.VoidRequest{Reason: reason}))
}

func (e *env) correctAndSend(paid claim.View) claim.View {
	e.T.Helper()
	draft := e.correct(paid.ClaimID)
	e.send(paid.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	return draft
}

func (e *env) lastSubmission() clearinghouse.ClaimSubmission {
	e.T.Helper()
	calls := e.fake.Calls(clearinghouse.MethodSubmitClaim)
	return calls[len(calls)-1].Arg.(clearinghouse.ClaimSubmission)
}

func (e *env) versions(claimID string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM claim_versions WHERE claim_id = $1`, claimID)
}

func TestCorrect_OpensTheSentVersionAsADraftWithANewNumberAndThePayersClaimNumber(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()

	draft := e.correct(paid.ClaimID)

	if draft.Status != claim.StatusDraft || draft.FrequencyCode != claim.FrequencyCorrection || draft.Version != 2 ||
		draft.PatientControlNumber == paid.PatientControlNumber || len(draft.Lines) != 1 || draft.Correction == nil || draft.Correction.OfVersion != 1 {
		t.Fatalf("draft = %+v", draft)
	}
	st := draft.ClaimStatus
	if st.State != claim.StateNotSent || st.Action == nil || st.Action.Code != claim.ActionSend || st.TriesLeft == nil || *st.TriesLeft != 2 ||
		st.Deadline == nil || st.Deadline.Label != labelCorrect || st.Deadline.Date != correctByDay || st.Reason != "" {
		t.Fatalf("a correction shows its tries and its deadline: %+v", st)
	}
	if testdb.Scalar[string](t, e.DB.Admin, `SELECT payer_claim_number FROM claim_versions WHERE id = $1`, draft.VersionID) != payerNumber ||
		testdb.Scalar[string](t, e.DB.Admin, `SELECT corrects_version_id::text FROM claim_versions WHERE id = $1`, draft.VersionID) != paid.VersionID {
		t.Fatal("the correction does not name the version and the payer number it replaces")
	}
	if e.activityCount("claim_corrected") != 1 {
		t.Fatal("opening a correction is not in Activity")
	}
	again := e.correct(paid.ClaimID)
	if again.VersionID != draft.VersionID || e.versions(paid.ClaimID) != 2 || e.activityCount("claim_corrected") != 1 {
		t.Fatal("a second press made another correction")
	}
}

func TestCorrect_IsOpenOnlyToAClaimThePayerDeniedOrDidNotPayInFull(t *testing.T) {
	t.Run("a draft", func(t *testing.T) {
		e := newEnv(t)
		e.act(e.readyDraft().ClaimID, "correct", http.StatusConflict)
	})
	t.Run("a Claim the payer still holds", func(t *testing.T) {
		e := newEnv(t)
		v := e.sent()
		e.acknowledge(v.PatientControlNumber, accepted())
		e.act(v.ClaimID, "correct", http.StatusConflict)
	})
	t.Run("a payment that carried no payer number", func(t *testing.T) {
		e := newEnv(t)
		paid := e.partlyPaid()
		e.Exec(`UPDATE claim_payments SET payer_claim_number = NULL`)
		e.acknowledge(paid.PatientControlNumber, accepted())
		st := e.read(paid.ClaimID).ClaimStatus
		if st.Action != nil || st.CanVoid || !strings.Contains(st.Reason, claim.MsgNoPayerNumber) {
			t.Fatalf("a number from an acknowledgment was taken for the payment's: %+v", st)
		}
		e.act(paid.ClaimID, "correct", http.StatusConflict)
	})
	t.Run("a Claim with no Owner, Admin or rendering Doula", func(t *testing.T) {
		e := newEnv(t)
		paid := e.partlyPaid()
		other := e.Colleague()
		reqtest.ExpectStatus(t, http.MethodPost, e.base()+"/"+paid.ClaimID+"/correct", http.StatusForbidden, e.As(other))
	})
}

func TestCorrectAndVoid_AreRefusedToStaffWithNoRole(t *testing.T) {
	e := newEnvAs(t, []fixture.StaffOption{fixture.NoRole()})
	id := noSuchID
	reqtest.ExpectStatus(t, http.MethodPost, e.base()+"/"+id+"/correct", http.StatusForbidden, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPost, e.base()+"/"+id+"/void", http.StatusForbidden, e.SignedIn, reqtest.JSON(claim.VoidRequest{Reason: reasonWithdraw}))
	reqtest.ExpectStatus(t, http.MethodPut, e.base()+"/"+id+"/lines/"+id, http.StatusForbidden, e.SignedIn, reqtest.JSON(claim.LineEdit{}))
}

func TestEditLine_IsRefusedToAStranger(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	line := e.correct(paid.ClaimID).Lines[0].LineID
	reqtest.ExpectStatus(t, http.MethodPut, e.base()+"/"+paid.ClaimID+"/lines/"+line, http.StatusForbidden, e.As(e.Colleague()), reqtest.JSON(claim.LineEdit{}))
}

func TestCorrect_TheNamedFieldComesFromThePayersCodesThenItsWords(t *testing.T) {
	cases := map[string]struct {
		code, words string
		want        claim.NamedField
	}{
		"a code":       {"4", "", "code"},
		"its words":    {unknownCode, "The member ID is not on file", "client"},
		"neither says": {unknownCode, "", ""},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			v := e.sent()
			status := accepted()
			status.Message = c.words
			e.acknowledge(v.PatientControlNumber, status)
			e.remit("TRN-N", remitted("4", v.PatientControlNumber, payerNumber, 0, c.code))
			got := e.correct(v.ClaimID).Correction
			if got == nil || got.NamedField != c.want || got.NamedBecause == "" {
				t.Fatalf("correction = %+v, want field %q and the payer's reason", got, c.want)
			}
		})
	}
}

func TestEditLine_ChangesOnlyACorrectionsDraftAndSaysWhatChanged(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	e.editLine(paid.ClaimID, paid.Lines[0].LineID, http.StatusConflict, claim.LineEdit{})
	draft := e.correct(paid.ClaimID)
	line := draft.Lines[0].LineID
	two := 2
	place, diagnosis, modifiers := "21", postpartumDiagnosis, []string{"u9"}

	e.editLine(paid.ClaimID, line, http.StatusOK, claim.LineEdit{Units: &two, PlaceOfService: &place, DiagnosisCode: &diagnosis, Modifiers: &modifiers})

	after := e.read(paid.ClaimID).Lines[0]
	if after.Units != 2 || after.PlaceOfService != "21" || after.DiagnosisCode != postpartumDiagnosis || len(after.Modifiers) != 1 || after.Modifiers[0] != "U9" ||
		after.ExpectedCents == nil || after.RateCents == nil || *after.ExpectedCents != 2**after.RateCents {
		t.Fatalf("line = %+v", after)
	}
	if e.activityCount("claim_line_changed") != 4 {
		t.Fatalf("each change is its own Activity entry, got %d", e.activityCount("claim_line_changed"))
	}
	e.editLine(paid.ClaimID, line, http.StatusOK, claim.LineEdit{Units: &two})
	if e.activityCount("claim_line_changed") != 4 {
		t.Fatal("saving what a line already holds is Activity")
	}
	sent := e.readSentVersionLine(paid)
	if sent.Units != 1 || sent.PlaceOfService == "21" {
		t.Fatalf("the sent version was edited: %+v", sent)
	}
	e.editLine(paid.ClaimID, noSuchID, http.StatusNotFound, claim.LineEdit{})
}

func (e *env) readSentVersionLine(v claim.View) claim.Line {
	e.T.Helper()
	return claim.Line{
		Units:          testdb.Scalar[int](e.T, e.DB.Admin, `SELECT units FROM claim_lines WHERE version_id = $1`, v.VersionID),
		PlaceOfService: testdb.Scalar[string](e.T, e.DB.Admin, `SELECT place_of_service FROM claim_lines WHERE version_id = $1`, v.VersionID),
	}
}

func TestEditLine_RefusesWhatNoLineMayHold(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	line := e.correct(paid.ClaimID).Lines[0].LineID
	zero, hundred := 0, 100
	badPlace, badDiagnosis := "50", "Z00.0"
	tooMany, badModifier := []string{"AA", "BB", "CC", "DD", "EE"}, []string{"A"}
	for name, body := range map[string]claim.LineEdit{
		"no units":           {Units: &zero},
		"too many units":     {Units: &hundred},
		"an unknown place":   {PlaceOfService: &badPlace},
		"another diagnosis":  {DiagnosisCode: &badDiagnosis},
		"five modifiers":     {Modifiers: &tooMany},
		"a one-letter code":  {Modifiers: &badModifier},
		units + " and place": {Units: &zero, PlaceOfService: &badPlace},
	} {
		t.Run(name, func(_ *testing.T) { e.editLine(paid.ClaimID, line, http.StatusBadRequest, body) })
	}
	if e.activityCount("claim_line_changed") != 0 {
		t.Fatal("a refused edit is Activity")
	}
}

func TestCorrect_SendsAsAReplacementNamingThePayersNumberAndSpendsATry(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	draft := e.correctAndSend(paid)

	got := e.lastSubmission()
	if got.Resubmission == nil || got.Resubmission.Void || got.Resubmission.PayerClaimNumber != payerNumber ||
		got.PatientControlNumber != draft.PatientControlNumber || got.PatientControlNumber == paid.PatientControlNumber {
		t.Fatalf("submission = %+v", got)
	}
	after := e.read(paid.ClaimID)
	if after.Status != claim.StatusFrozen || after.ClaimStatus.State != claim.StateWithPayer {
		t.Fatalf("after the send = %+v", after.ClaimStatus)
	}
	e.remit("TRN-2", paying(draft.PatientControlNumber, 5000, clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "97", AmountCents: 3437}))
	st := e.read(paid.ClaimID).ClaimStatus
	if st.TriesLeft == nil || *st.TriesLeft != 1 || st.Action == nil || st.Action.Code != claim.ActionCorrect {
		t.Fatalf("a spent try shows: %+v", st)
	}
	if e.activityCount("claim_submitted") != 2 {
		t.Fatal("sending the correction is not in Activity")
	}
}

func TestCorrect_AfterTheWindowClosesTheDraftCannotBeSent(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	e.correct(paid.ClaimID)
	e.Exec(`UPDATE claim_payments SET paid_on = '2027-01-01'`)

	st := e.read(paid.ClaimID).ClaimStatus
	if st.State != claim.StateCannotSend || st.Action != nil || !strings.Contains(st.Reason, "time to correct this Claim ended on Mar 2, 2027") {
		t.Fatalf("status = %+v", st)
	}
	e.send(paid.ClaimID, http.StatusConflict, claim.SendRequest{})
}

const noTriesLeft = "No corrections left. DoulaCloud's limit: 2 corrections of a Claim. New York Medicaid's limit today: 4."

func TestCorrect_ADraftWithNoTriesLeftCannotBeSent(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	for n := 2; n <= 3; n++ {
		e.Exec(`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, status, frozen_at, corrects_version_id, payer_claim_number)
		        VALUES ($1, $2, $3, '7', $4, 'frozen', now(), $5, 'ICN-1')`, e.Practice.ID, paid.ClaimID, n, "TRY"+string(rune('0'+n)), paid.VersionID)
	}
	e.Exec(`INSERT INTO claim_submissions (practice_id, claim_id, version_id, status, sent_at, created_at, outcome, answered_at)
	        SELECT practice_id, claim_id, id, 'sent', now(), now(), 'accepted', now() FROM claim_versions WHERE frequency_code = '7'`)
	e.Exec(`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, corrects_version_id, payer_claim_number)
	        VALUES ($1, $2, 4, '7', 'TRY4', $3, 'ICN-1')`, e.Practice.ID, paid.ClaimID, paid.VersionID)
	e.Exec(`INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
	                                 procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region, expected_cents)
	        SELECT practice_id, (SELECT id FROM claim_versions WHERE patient_control_number = 'TRY4'), 0, visit_id, service_date, payer_id, program_id,
	               payer_period_id, service_id, procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region, expected_cents
	          FROM claim_lines WHERE version_id = $1`, paid.VersionID)

	st := e.read(paid.ClaimID).ClaimStatus
	if st.State != claim.StateCannotSend || st.TriesLeft == nil || *st.TriesLeft != 0 || !strings.HasPrefix(st.Reason, noTriesLeft) {
		t.Fatalf("status = %+v", st)
	}
	e.send(paid.ClaimID, http.StatusConflict, claim.SendRequest{})
}

func TestCorrect_ADraftCorrectionCanBeDroppedAndTheTryIsNotSpent(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	draft := e.correct(paid.ClaimID)

	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+paid.ClaimID, http.StatusNoContent, e.SignedIn)

	after := e.read(paid.ClaimID)
	if after.VersionID != paid.VersionID || after.ClaimStatus.TriesLeft == nil || *after.ClaimStatus.TriesLeft != 2 || e.versions(paid.ClaimID) != 1 {
		t.Fatalf("after dropping = %+v", after.ClaimStatus)
	}
	if e.activityCount("claim_correction_discarded") != 1 || testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM claim_lines WHERE version_id = $1`, draft.VersionID) != 0 {
		t.Fatal("dropping a correction is not in Activity, or left its lines")
	}
	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+paid.ClaimID, http.StatusConflict, e.SignedIn)
}

func TestCorrect_ARejectedCorrectionIsFiledAgainAsACorrectionWithTheSameNumber(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	draft := e.correctAndSend(paid)
	e.acknowledge(draft.PatientControlNumber, rejected("Invalid diagnosis code"))

	e.act(paid.ClaimID, "refile", http.StatusOK)
	e.send(paid.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()

	got := e.lastSubmission()
	if got.Resubmission == nil || got.Resubmission.Void || got.Resubmission.PayerClaimNumber != payerNumber || got.PatientControlNumber != draft.PatientControlNumber {
		t.Fatalf("submission = %+v", got)
	}
	e.remit("TRN-3", paying(draft.PatientControlNumber, 5000, clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "97", AmountCents: 3437}))
	if st := e.read(paid.ClaimID).ClaimStatus; st.TriesLeft == nil || *st.TriesLeft != 1 {
		t.Fatalf("a correction filed twice spent two tries: %+v", st)
	}
}

func TestVoid_WithdrawsAPaidClaimAndFreesItsVisitsOnceThePayerAcceptsIt(t *testing.T) {
	e := newEnv(t)
	v := e.partlyPaid()
	if !v.ClaimStatus.CanVoid {
		t.Fatal("a paid Claim cannot be withdrawn")
	}
	visitID := v.Lines[0].VisitID

	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)

	withdrawn := e.read(v.ClaimID)
	if withdrawn.FrequencyCode != claim.FrequencyVoid || withdrawn.Status != claim.StatusFrozen || withdrawn.Version != 2 ||
		withdrawn.PatientControlNumber == v.PatientControlNumber || withdrawn.ClaimStatus.CanVoid {
		t.Fatalf("withdrawn = %+v", withdrawn)
	}
	if e.heldVisits(visitID) != 1 {
		t.Fatal("the Visit was freed before the clearinghouse took the withdrawal")
	}
	e.drain()

	got := e.lastSubmission()
	if got.Resubmission == nil || !got.Resubmission.Void || got.Resubmission.PayerClaimNumber != payerNumber || len(got.Lines) != 1 {
		t.Fatalf("submission = %+v", got)
	}
	if e.heldVisits(visitID) != 1 {
		t.Fatal("the Visit was freed when the clearinghouse took the withdrawal, before the payer accepted it")
	}
	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateWithPayer || st.Label != "Withdrawal sent" || st.CanVoid {
		t.Fatalf("status before the payer answers = %+v", st)
	}
	e.acknowledge(withdrawn.PatientControlNumber, accepted())
	if e.heldVisits(visitID) != 0 {
		t.Fatal("a withdrawal the payer accepted did not free its Visit")
	}
	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateVoided || st.Label != "Withdrawn" || st.Action != nil || st.CanVoid {
		t.Fatalf("status = %+v", st)
	}
	if e.activityCount("claim_voided") != 1 || e.activityCount("claim_submitted") != 2 {
		t.Fatal("a void is not in Activity with its send")
	}
	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	if e.versions(v.ClaimID) != 2 {
		t.Fatal("a second press made another void")
	}
	e.draft(visitID)
}

func (e *env) heldVisits(visitID string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM visit_billing_claims WHERE visit_id = $1`, visitID)
}

func (e *env) refusedWithdrawal() claim.View {
	e.T.Helper()
	v := e.partlyPaid()
	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	clearinghouse.Script(e.fake, clearinghouse.MethodSubmitClaim, clearinghouse.SubmissionReceipt{Accepted: false, Problems: []string{zipProblem}}, nil)
	e.drain()
	return v
}

func TestVoid_RefusedByTheClearinghouseKeepsTheVisitsHeld(t *testing.T) {
	e := newEnv(t)
	v := e.refusedWithdrawal()

	if e.heldVisits(v.Lines[0].VisitID) != 1 || e.read(v.ClaimID).ClaimStatus.State != claim.StateNotSent {
		t.Fatal("a refused withdrawal freed the Visit or read as Withdrawn")
	}
	e.act(v.ClaimID, "refile", http.StatusOK)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	got := e.lastSubmission()
	if got.Resubmission == nil || !got.Resubmission.Void || e.heldVisits(v.Lines[0].VisitID) != 1 {
		t.Fatalf("a withdrawal filed again lost its marker or freed the Visit before the payer answered: %+v", got.Resubmission)
	}
	e.acknowledge(got.PatientControlNumber, accepted())
	if e.heldVisits(v.Lines[0].VisitID) != 0 {
		t.Fatal("the payer accepting the refiled withdrawal did not free the Visit")
	}
}

// withdrawn is a paid Claim, withdrawn and filed with the
// clearinghouse; v is the Claim as first sent, w its withdrawal.
func (e *env) withdrawn() (v, w claim.View) {
	e.T.Helper()
	v = e.partlyPaid()
	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()
	return v, e.read(v.ClaimID)
}

// withdrawalRefused is a paid Claim whose withdrawal the payer did not accept.
func (e *env) withdrawalRefused() (v, w claim.View) {
	e.T.Helper()
	v, w = e.withdrawn()
	e.acknowledge(w.PatientControlNumber, rejected(wordsNotOnFile))
	return v, w
}

func (e *env) wantRefusals(v claim.View, want int) {
	e.T.Helper()
	got := v.RefusedWithdrawals
	if len(got) != want || got[0] != (claim.RefusedWithdrawal{SentOn: "2027-03-20", SentByName: doulaName, AnsweredOn: "2027-03-20", PayerSays: wordsNotOnFile}) {
		e.T.Fatalf("withdrawals not accepted = %+v, want %d", got, want)
	}
}

func TestVoid_RejectedByThePayerLeavesTheClaimAsItWas(t *testing.T) {
	e := newEnv(t)
	v, _ := e.withdrawalRefused()

	after := e.read(v.ClaimID)
	if e.heldVisits(v.Lines[0].VisitID) != 1 || after.VersionID != v.VersionID || !after.ClaimStatus.CanVoid {
		t.Fatalf("after the payer refused the withdrawal = %+v", after)
	}
	if after.ClaimStatus.Label != v.ClaimStatus.Label || after.ClaimStatus.Reason != v.ClaimStatus.Reason || !offers(after.ClaimStatus, claim.ActionCorrect) ||
		*after.ClaimStatus.Deadline != *v.ClaimStatus.Deadline || *after.ClaimStatus.TriesLeft != *v.ClaimStatus.TriesLeft {
		t.Fatalf("status = %+v, want it as before the withdrawal: %+v", after.ClaimStatus, v.ClaimStatus)
	}
	e.wantRefusals(after, 1)
	list := reqtest.Expect[claim.ListResponse](t, http.MethodGet, e.base(), http.StatusOK, e.SignedIn)
	if len(list.Items) != 1 || list.Items[0].StatusState != claim.StatePaidInPart {
		t.Fatalf("list = %+v", list.Items)
	}
}

func TestVoid_IsSentAgainAfterThePayerRejectedIt(t *testing.T) {
	e := newEnv(t)
	v, first := e.withdrawalRefused()
	visitID := v.Lines[0].VisitID

	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()

	second := e.read(v.ClaimID)
	if e.versions(v.ClaimID) != 3 || second.Version != 3 || second.PatientControlNumber == first.PatientControlNumber || second.ClaimStatus.Label != "Withdrawal sent" {
		t.Fatalf("second withdrawal = %+v", second)
	}
	got := e.lastSubmission()
	if got.PatientControlNumber != second.PatientControlNumber || got.Resubmission == nil || !got.Resubmission.Void || got.Resubmission.PayerClaimNumber != payerNumber {
		t.Fatalf("submission = %+v", got)
	}
	e.wantRefusals(second, 1)

	e.acknowledge(second.PatientControlNumber, accepted())

	done := e.read(v.ClaimID)
	if e.heldVisits(visitID) != 0 || done.ClaimStatus.State != claim.StateVoided {
		t.Fatalf("status = %+v", done.ClaimStatus)
	}
	e.wantRefusals(done, 1)
	if e.activityCount("claim_voided") != 2 {
		t.Fatal("each withdrawal is an Activity entry")
	}
	e.draft(visitID)
}

func TestVoid_RejectedTwiceCanStillBeSentAgain(t *testing.T) {
	e := newEnv(t)
	v, _ := e.withdrawalRefused()
	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()
	e.acknowledge(e.read(v.ClaimID).PatientControlNumber, rejected(wordsNotOnFile))

	after := e.read(v.ClaimID)
	e.wantRefusals(after, 2)
	if after.VersionID != v.VersionID || !after.ClaimStatus.CanVoid {
		t.Fatalf("status = %+v", after.ClaimStatus)
	}
}

func TestVoid_FiledAgainAfterTheClearinghouseAndThenRejectedLeavesTheClaimAsItWas(t *testing.T) {
	e := newEnv(t)
	v := e.refusedWithdrawal()
	e.act(v.ClaimID, "refile", http.StatusOK)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	e.acknowledge(e.lastSubmission().PatientControlNumber, rejected(wordsNotOnFile))

	after := e.read(v.ClaimID)
	e.wantRefusals(after, 1)
	if after.VersionID != v.VersionID || !after.ClaimStatus.CanVoid {
		t.Fatalf("status = %+v", after.ClaimStatus)
	}
}

func TestVoid_DeniedByARemittanceKeepsTheVisitsHeld(t *testing.T) {
	e := newEnv(t)
	v, w := e.withdrawn()

	e.remit("TRN-VOID-DENIED", remitted("4", w.PatientControlNumber, "TCN-VOID", 0, "16"))

	after := e.read(v.ClaimID)
	if e.heldVisits(v.Lines[0].VisitID) != 1 || after.ClaimStatus.State != claim.StatePaidInPart || !after.ClaimStatus.CanVoid ||
		len(after.RefusedWithdrawals) != 1 || after.RefusedWithdrawals[0].PayerSays == "" {
		t.Fatalf("after the payer denied the withdrawal = %+v", after)
	}
}

func TestCorrect_IsOpenAgainAfterThePayerRejectedAWithdrawal(t *testing.T) {
	e := newEnv(t)
	v, _ := e.withdrawalRefused()

	draft := e.correct(v.ClaimID)
	if draft.Version != 3 || draft.Correction == nil || draft.Correction.OfVersion != v.Version || draft.Correction.NamedBecause == wordsNotOnFile ||
		draft.ClaimStatus.Deadline == nil || *draft.ClaimStatus.Deadline != *v.ClaimStatus.Deadline {
		t.Fatalf("correction = %+v, status = %+v", draft.Correction, draft.ClaimStatus)
	}
	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+v.ClaimID, http.StatusNoContent, e.SignedIn)
	if after := e.read(v.ClaimID); after.VersionID != v.VersionID {
		t.Fatalf("after dropping the correction = %+v", after)
	}

	e.correctAndSend(v)
	got := e.lastSubmission()
	if got.Resubmission == nil || got.Resubmission.Void || got.Resubmission.PayerClaimNumber != payerNumber {
		t.Fatalf("submission = %+v", got)
	}
}

func TestVoid_AReversingRemittanceFreesTheVisits(t *testing.T) {
	e := newEnv(t)
	v, _ := e.withdrawn()

	e.remit("TRN-REV", remitted("22", v.PatientControlNumber, payerNumber, -5000, ""))

	if e.heldVisits(v.Lines[0].VisitID) != 0 {
		t.Fatal("a reversing 835 did not free the Visit")
	}
	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateVoided || st.Label != "Withdrawn" {
		t.Fatalf("a withdrawal the payer answered with a reversal reads as %+v", st)
	}
}

func TestVoid_IsOpenOnlyToAPaidClaimAndAsksWhy(t *testing.T) {
	t.Run("a draft", func(t *testing.T) {
		e := newEnv(t)
		e.void(e.readyDraft().ClaimID, http.StatusConflict, reasonWithdraw)
	})
	t.Run("a Claim the payer accepted and has not paid", func(t *testing.T) {
		e := newEnv(t)
		v := e.sent()
		e.acknowledge(v.PatientControlNumber, accepted())
		if e.read(v.ClaimID).ClaimStatus.CanVoid {
			t.Fatal("a Claim nobody paid offers a withdrawal")
		}
		e.void(v.ClaimID, http.StatusConflict, reasonWithdraw)
	})
	t.Run("no reason", func(t *testing.T) {
		e := newEnv(t)
		v := e.partlyPaid()
		e.void(v.ClaimID, http.StatusBadRequest, "  ")
		e.void(v.ClaimID, http.StatusBadRequest, strings.Repeat("a", 501))
	})
	t.Run("a stranger", func(t *testing.T) {
		e := newEnv(t)
		v := e.partlyPaid()
		reqtest.ExpectStatus(t, http.MethodPost, e.base()+"/"+v.ClaimID+"/void", http.StatusForbidden, e.As(e.Colleague()),
			reqtest.JSON(claim.VoidRequest{Reason: reasonWithdraw}))
	})
}

func TestCorrect_ASentVersionNeverChangesWhichVersionOrPayerNumberItNames(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	draft := e.correct(paid.ClaimID)
	e.send(paid.ClaimID, http.StatusOK, claim.SendRequest{})
	for _, query := range []string{`UPDATE claim_versions SET payer_claim_number = 'OTHER' WHERE id = $1`, `UPDATE claim_versions SET corrects_version_id = id WHERE id = $1`} {
		if _, err := e.DB.Admin.ExecContext(t.Context(), query, draft.VersionID); err == nil {
			t.Fatalf("a frozen version let %s through", query)
		}
	}
}

func TestVoid_ACorrectedClaimIsWithdrawnWithThePayersNewestNumber(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	draft := e.correctAndSend(paid)
	clearinghouse.Script(e.fake, clearinghouse.MethodRetrieveRemittance, clearinghouse.Remittance{
		TraceNumber: "TRN-9", PaidOn: "2027-03-19",
		Claims: []clearinghouse.RemittedClaim{{PatientControlNumber: draft.PatientControlNumber, PayerClaimNumber: "ICN-2", StatusCode: "1", PaidCents: 8437}},
	}, nil)
	e.deliver("evt-9", "transaction.x12.835", "txn-9")

	e.void(paid.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()

	got := e.lastSubmission()
	if got.Resubmission == nil || got.Resubmission.PayerClaimNumber != "ICN-2" {
		t.Fatalf("resubmission = %+v", got.Resubmission)
	}
}
