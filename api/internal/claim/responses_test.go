package claim_test

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/webhookarrival"
)

const (
	webhookKey  = "whsec_dGVzdC1jbGVhcmluZ2hvdXNlLXNlY3JldC1rZXk="
	payerName   = "New York Medicaid"
	unknownCode = "ZZ9"
	paidDay     = "2027-03-18"
	// correctByDay is 60 days after paidDay.
	correctByDay = "2027-05-17"
)

var deliveries atomic.Int64

// deliver posts a signed processed-transaction event through the real intake,
// on the app-role connection, as the clearinghouse would. kind is the related
// resource type the event names.
// jscpd:ignore-start -- the signed delivery payerenrollment's spec posts too: each spec declares its own intake and clock
func (e *env) deliver(eventID, resource, transactionID string) int {
	e.T.Helper()
	handler := webhookarrival.Record(e.DB.App, webhookarrival.Stedi,
		clearinghouse.WebhookHandler(e.DB.App, e.fake, webhookKey, clearinghouse.Test, e.registry))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		handler.ServeHTTP(w, r.WithContext(clock.Into(r.Context(), e.tickingClock)))
	}))
	e.T.Cleanup(srv.Close)
	body := []byte(`{"id":"evt","object":"v1.event","environment":"TEST","created":"2027-03-20T15:59:00Z","type":"transaction.processed",` +
		`"resource":{"id":"` + transactionID + `","type":"transaction"},"relatedResources":[{"id":"` + transactionID + `","type":"` + resource + `"}]}`)
	req, err := http.NewRequestWithContext(context.Background(), http.MethodPost, srv.URL, bytes.NewReader(body))
	if err != nil {
		e.T.Fatal(err)
	}
	header, err := clearinghouse.SignWebhook(webhookKey, eventID, e.now, body)
	if err != nil {
		e.T.Fatal(err)
	}
	req.Header = header
	resp, err := srv.Client().Do(req)
	if err != nil {
		e.T.Fatal(err)
	}
	_ = resp.Body.Close()
	return resp.StatusCode
}

// jscpd:ignore-end

func (e *env) acknowledge(pcn string, statuses ...clearinghouse.StatusMessage) {
	e.T.Helper()
	id := fmt.Sprintf("277-%d", deliveries.Add(1))
	clearinghouse.Script(e.fake, clearinghouse.MethodRetrieveClaimAcknowledgment,
		[]clearinghouse.ClaimAcknowledgment{{PatientControlNumber: pcn, PayerClaimNumber: "ICN-1", Statuses: statuses, Raw: []byte(`{"ack":true}`)}}, nil)
	if code := e.deliver(id, "transaction.x12.277", id); code != http.StatusOK {
		e.T.Fatalf("acknowledgment delivery = %d", code)
	}
}

func (e *env) remit(trace string, claims ...clearinghouse.RemittedClaim) {
	e.T.Helper()
	e.remitOn(paidDay, trace, claims...)
}

func (e *env) remitOn(paidOn clearinghouse.Date, trace string, claims ...clearinghouse.RemittedClaim) {
	e.T.Helper()
	id := fmt.Sprintf("835-%d", deliveries.Add(1))
	clearinghouse.Script(e.fake, clearinghouse.MethodRetrieveRemittance,
		clearinghouse.Remittance{TraceNumber: trace, PayerName: "MEDICAID NY", PaidOn: paidOn, Claims: claims, Raw: []byte(`{"era":true}`)}, nil)
	if code := e.deliver(id, "transaction.x12.835", id); code != http.StatusOK {
		e.T.Fatalf("remittance delivery = %d", code)
	}
}

// sent is a Claim of one 45-minute Visit, sent and filed with the clearinghouse.
func (e *env) sent() claim.View {
	e.T.Helper()
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	return e.read(v.ClaimID)
}

func accepted() clearinghouse.StatusMessage {
	return clearinghouse.StatusMessage{CategoryCode: "A2", StatusCode: "20", Message: "Accepted for processing"}
}

func rejected(message string) clearinghouse.StatusMessage {
	return clearinghouse.StatusMessage{CategoryCode: "A7", StatusCode: "164", Message: message}
}

func paying(pcn string, cents int64, adjustments ...clearinghouse.Adjustment) clearinghouse.RemittedClaim {
	return clearinghouse.RemittedClaim{
		PatientControlNumber: pcn, PayerClaimNumber: "ICN-1", StatusCode: "1", PaidCents: cents, Adjustments: adjustments,
		Lines: []clearinghouse.RemittedLine{{ControlNumber: "1", PaidCents: cents}},
	}
}

func (e *env) count(table string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM `+table)
}

func TestStatus_ADraftIsNotSentAndOffersSendWithTheTimelyDate(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()

	st := v.ClaimStatus
	if st.State != claim.StateNotSent || st.Label != "Not sent" || st.Action == nil || st.Action.Code != claim.ActionSend ||
		st.Deadline == nil || st.Deadline.Date != timelyDay || st.Reason != "" {
		t.Fatalf("status = %+v", st)
	}
}

func TestStatus_ASendOnItsWayAndAFailedSendAreNotSent(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateNotSent || st.Action != nil {
		t.Fatalf("while sending = %+v", st)
	}
	e.Exec(`UPDATE claim_submissions SET status = 'dead_lettered', dead_letter_reason = 'retries_exhausted'`)
	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateNotSent || st.Action == nil || st.Action.Code != claim.ActionSendAgain {
		t.Fatalf("after a failed send = %+v", st)
	}
}

func TestStatus_APayerWhoAcceptedItHasTheClaimSinceTheDateItWentOut(t *testing.T) {
	e := newEnv(t)
	v := e.sent()

	e.acknowledge(v.PatientControlNumber, accepted())

	got := e.read(v.ClaimID)
	if got.ClaimStatus.State != claim.StateWithPayer || got.ClaimStatus.Label != "With "+payerName || got.ClaimStatus.Since != "Mar 20, 2027" ||
		got.ClaimStatus.Action == nil || got.ClaimStatus.Action.Code != claim.ActionCheckStatus || got.ClaimStatus.Deadline != nil {
		t.Fatalf("status = %+v", got.ClaimStatus)
	}
	if e.count("claim_files") != 1 || e.count("claim_acknowledgments") != 1 || e.activityCount("claim_file_received") != 1 {
		t.Fatal("the file was not kept once, with its Activity entry")
	}
	if testdb.Scalar[string](t, e.DB.Admin, `SELECT actor_kind::text FROM activity WHERE action = 'claim_file_received'`) != "system" ||
		!testdb.Scalar[bool](t, e.DB.Admin, `SELECT diff ? 'enc' FROM activity WHERE action = 'claim_file_received'`) {
		t.Fatal("the entry is not DoulaCloud's act sealed under the Client's key")
	}
}

func TestStatus_ARedeliveredAnswerChangesNothing(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	for range 3 {
		clearinghouse.Script(e.fake, clearinghouse.MethodRetrieveClaimAcknowledgment,
			[]clearinghouse.ClaimAcknowledgment{{PatientControlNumber: v.PatientControlNumber, Statuses: []clearinghouse.StatusMessage{accepted()}}}, nil)
	}
	e.deliver("evt-a", "transaction.x12.277", "txn-1")
	e.deliver("evt-a", "transaction.x12.277", "txn-1")
	e.deliver("evt-b", "transaction.x12.277", "txn-1")

	if e.count("claim_acknowledgments") != 1 || e.count("claim_files") != 1 || e.activityCount("claim_file_received") != 1 {
		t.Fatal("a redelivery was applied twice")
	}
}

func TestStatus_OneReportAnswersSeveralClaimsEachWithItsOwnFile(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	id := fmt.Sprintf("277-%d", deliveries.Add(1))
	answer := []clearinghouse.ClaimAcknowledgment{
		{PatientControlNumber: "NOSUCHCLAIM00001", Statuses: []clearinghouse.StatusMessage{accepted()}},
		{PatientControlNumber: v.PatientControlNumber, Statuses: []clearinghouse.StatusMessage{accepted(), rejected("Procedure code is invalid")}},
	}
	clearinghouse.Script(e.fake, clearinghouse.MethodRetrieveClaimAcknowledgment, answer, nil)
	if code := e.deliver(id, "transaction.x12.277", id); code != http.StatusOK {
		t.Fatalf("delivery = %d", code)
	}
	if got := e.read(v.ClaimID); got.ClaimStatus.State != claim.StateNotAccepted || got.ClaimStatus.Reason != "Procedure code is invalid" {
		t.Fatalf("standing = %+v, want the refusal's words alone", got.ClaimStatus)
	}
	if kept := testdb.Scalar[string](t, e.DB.Admin, `SELECT transaction_id FROM claim_files`); kept != id+"/"+v.PatientControlNumber {
		t.Fatalf("kept as %q", kept)
	}
}

func TestStatus_AnAnswerForAClaimNoPracticeHoldsChangesNothing(t *testing.T) {
	e := newEnv(t)
	e.acknowledge("NOSUCHCLAIM00001", accepted())
	e.remit("TRN-0", paying("NOSUCHCLAIM00001", 100))

	if e.count("claim_files") != 0 || e.count("claim_payments") != 0 {
		t.Fatal("a file nobody holds was kept")
	}
}

func TestStatus_ARejectedClaimIsNotAcceptedWithThePayersWordsAndIsFiledAgainUnderTheSameNumber(t *testing.T) {
	e := newEnv(t)
	v := e.sent()

	e.acknowledge(strings.ToLower(v.PatientControlNumber), rejected("Subscriber ID is not on file"), rejected("Subscriber ID is not on file"))

	got := e.read(v.ClaimID)
	st := got.ClaimStatus
	if st.State != claim.StateNotAccepted || st.Label != "Not accepted" || st.Reason != "Subscriber ID is not on file" ||
		st.Action == nil || st.Action.Code != claim.ActionRefile || st.Deadline == nil {
		t.Fatalf("status = %+v", st)
	}

	refile := func() claim.View {
		return reqtest.Expect[claim.View](t, http.MethodPost, e.base()+"/"+v.ClaimID+"/refile", http.StatusOK, e.SignedIn,
			reqtest.Header("Idempotency-Key", fmt.Sprintf("refile-%d", sends.Add(1))))
	}
	again := refile()
	if again.Version != 2 || again.Status != claim.StatusDraft || again.PatientControlNumber != v.PatientControlNumber ||
		again.FrequencyCode != claim.FrequencyOriginal || len(again.Lines) != 1 || again.ClaimStatus.Action.Code != claim.ActionSend {
		t.Fatalf("refiled = %+v", again)
	}
	if refile().Version != 2 || e.count("claim_versions") != 2 || e.activityCount("claim_refiled") != 1 {
		t.Fatal("a second press made another version")
	}

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	calls := e.fake.Calls(clearinghouse.MethodSubmitClaim)
	if len(calls) != 2 {
		t.Fatalf("SubmitClaim calls = %d, want the first filing and the second", len(calls))
	}
	first, second := calls[0].Arg.(clearinghouse.ClaimSubmission), calls[1].Arg.(clearinghouse.ClaimSubmission)
	if first.PatientControlNumber != second.PatientControlNumber || first.IdempotencyKey == second.IdempotencyKey || second.Resubmission != nil {
		t.Fatalf("first %+v second %+v: want the same number, a new key and no correction marker", first, second)
	}
	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateWithPayer {
		t.Fatalf("after the second filing = %+v", st)
	}
}

func TestStatus_ACorrectionCannotCarryTheNumberOfAnotherClaim(t *testing.T) {
	e := newEnv(t)
	first := e.sent()
	second := e.draft(e.visit("2027-03-12", 45))

	_, err := e.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number) VALUES ($1, $2, 2, '1', $3)`,
		e.Practice.ID, second.ClaimID, first.PatientControlNumber)
	if err == nil {
		t.Fatal("two Claims share a patient control number")
	}
}

func TestStatus_AClaimWithoutAFixToMakeCannotBeFiledAgain(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	reqtest.ExpectStatus(t, http.MethodPost, e.base()+"/"+v.ClaimID+"/refile", http.StatusConflict, e.SignedIn,
		reqtest.Header("Idempotency-Key", fmt.Sprintf("refile-%d", sends.Add(1))))
}

func TestStatus_ARefusalByTheClearinghouseIsFiledAgainAfterAFix(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	clearinghouse.Script(e.fake, clearinghouse.MethodSubmitClaim, clearinghouse.SubmissionReceipt{Problems: []string{zipProblem}}, nil)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateNotSent || st.Action == nil || st.Action.Code != claim.ActionRefile || !strings.Contains(st.Reason, "ZIP+4") {
		t.Fatalf("status = %+v", st)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.base()+"/"+v.ClaimID+"/refile", http.StatusOK, e.SignedIn,
		reqtest.Header("Idempotency-Key", fmt.Sprintf("refile-%d", sends.Add(1))))
}

func TestStatus_APaymentInFullIsPaidAndKeepsItsDepositTraceNumber(t *testing.T) {
	e := newEnv(t)
	v := e.sent()

	e.remit("TRN-77", paying(v.PatientControlNumber, 8437, clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "45", AmountCents: 1563}))

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StatePaid || st.Label != "Paid" || st.Reason != "The payer paid $84.37 on Mar 18, 2027." || st.Action != nil {
		t.Fatalf("status = %+v", st)
	}
	if testdb.Scalar[string](t, e.DB.Admin, `SELECT trace_number FROM claim_payments`) != "TRN-77" ||
		testdb.Scalar[string](t, e.DB.Admin, `SELECT line_id::text FROM claim_payment_lines`) != e.read(v.ClaimID).Lines[0].LineID {
		t.Fatal("the payment does not carry its trace number and its matched line")
	}
	e.remit("TRN-77", paying(v.PatientControlNumber, 8437))
	if e.count("claim_payments") != 1 || e.count("claim_payment_lines") != 1 {
		t.Fatal("a duplicate remittance paid twice")
	}
}

func TestStatus_APartialPaymentSaysWhyInPlainWordsAndOffersACorrection(t *testing.T) {
	e := newEnv(t)
	v := e.sent()

	e.remit("TRN-1", paying(v.PatientControlNumber, 5000,
		clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "45", AmountCents: 1000},
		clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "97", AmountCents: 2437}))

	st := e.read(v.ClaimID).ClaimStatus
	if testdb.Scalar[string](t, e.DB.Admin, `SELECT COALESCE(paid_on::text, '')  FROM claims WHERE id = $1`, v.ClaimID) != paidDay {
		t.Fatal("the payment did not set the day the payer paid on the Claim")
	}
	if st.State != claim.StatePaidInPart || st.Label != "Paid in part ($50.00 of $84.37)" ||
		st.Reason != "The payer counts this service as part of another service it already paid." ||
		st.Action == nil || st.Action.Code != claim.ActionCorrect || st.Deadline == nil || st.Deadline.Date != correctByDay ||
		st.TriesLeft == nil || *st.TriesLeft != 2 {
		t.Fatalf("status = %+v", st)
	}
}

func TestStatus_ANoPaymentWithACodeWeCannotTranslateShowsThePayersWordsBesideIt(t *testing.T) {
	e := newEnv(t)
	v := e.sent()

	e.remit("TRN-2", paying(v.PatientControlNumber, 0, clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: unknownCode, Description: "Odd thing"}))
	if testdb.Scalar[string](t, e.DB.Admin, `SELECT COALESCE(paid_on::text, '')  FROM claims WHERE id = $1`, v.ClaimID) != "" {
		t.Fatal("a payment of nothing set a paid-on day")
	}

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateNotPaid || st.Label != "Not paid" ||
		!strings.HasPrefix(st.Reason, "The payer gave code "+unknownCode+", which DoulaCloud has no plain words for yet. The payer says: Odd thing") {
		t.Fatalf("status = %+v", st)
	}
}

func TestStatus_AnUnknownCodeBorrowsTheWordsOfAnEarlierAnswerAndAKnownRemarkIsAdded(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.acknowledge(v.PatientControlNumber, accepted())
	claimed := paying(v.PatientControlNumber, 0, clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: unknownCode})
	claimed.Lines[0].RemarkCodes = []string{"NOPE", "N20"}

	e.remit("TRN-3", claimed)

	reason := e.read(v.ClaimID).ClaimStatus.Reason
	if !strings.Contains(reason, "The payer says: Accepted for processing") || !strings.Contains(reason, "cannot be paid along with another service") {
		t.Fatalf("reason = %q", reason)
	}
}

func TestStatus_ANoPaymentWithNoCodeSaysSo(t *testing.T) {
	e := newEnv(t)
	v := e.sent()

	e.remit("TRN-4", paying(v.PatientControlNumber, 0))

	if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StateNotPaid || !strings.Contains(st.Reason, "did not say why") {
		t.Fatalf("status = %+v", st)
	}
}

func TestStatus_APaymentPastTheCorrectionWindowCannotBeSentAgain(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	clearinghouse.Script(e.fake, clearinghouse.MethodRetrieveRemittance, clearinghouse.Remittance{
		TraceNumber: "TRN-5", PaidOn: "2027-01-01",
		Claims: []clearinghouse.RemittedClaim{paying(v.PatientControlNumber, 0, clearinghouse.Adjustment{ReasonCode: "29"})},
	}, nil)
	e.deliver("evt-late", "transaction.x12.835", "txn-late")

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateCannotSend || st.Label != "Can't be sent again" || st.Action != nil || st.Deadline != nil ||
		st.Review != nil || strings.Contains(st.Reason, "Two Year") || !strings.HasPrefix(st.Reason, "The time to correct this Claim ended on Mar 2, 2027.") || !strings.Contains(st.Reason, "time limit for filing has passed") {
		t.Fatalf("status = %+v", st)
	}
}

func TestStatus_ACorrectedClaimThatUsedEveryTryCannotBeSentAgain(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	for n := 2; n <= 3; n++ {
		e.Exec(`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, status, frozen_at,
		                                    corrects_version_id, payer_claim_number)
		        VALUES ($1, $2, $3, '7', $4, 'frozen', now(), $5, 'ICN-1')`, e.Practice.ID, v.ClaimID, n, fmt.Sprintf("CORRECTION%06d", n), v.VersionID)
	}
	e.Exec(`INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
	                                 procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region, expected_cents)
	        SELECT practice_id, (SELECT id FROM claim_versions WHERE patient_control_number = 'CORRECTION000003'), 0, visit_id, service_date, payer_id, program_id,
	               payer_period_id, service_id, procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region, expected_cents
	          FROM claim_lines WHERE version_id = $1`, v.VersionID)
	e.Exec(`INSERT INTO claim_submissions (practice_id, claim_id, version_id, status, sent_at, created_at, outcome, answered_at)
	        SELECT practice_id, claim_id, id, 'sent', now(), now(), 'accepted', now() FROM claim_versions WHERE frequency_code = '7'`)

	e.remit("TRN-6", paying("CORRECTION000003", 0))

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateCannotSend || st.Review != nil || !strings.Contains(st.Reason, "accepts 2 corrections") {
		t.Fatalf("status = %+v", st)
	}
}

func TestStatus_AClaimPastItsLastPayableDayGoesOnlyForTheReview(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.Exec(`UPDATE claim_lines SET service_date = '2024-01-01'`)

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateNotSent || st.Review == nil || !strings.Contains(st.Reason, "last day this care could be paid for was Jan 1, 2026. The payer will deny this Claim") {
		t.Fatalf("status = %+v", st)
	}
}

func TestList_EachRowCarriesWhereTheClaimStands(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.acknowledge(v.PatientControlNumber, accepted())

	list := reqtest.Expect[claim.ListResponse](t, http.MethodGet, e.base(), http.StatusOK, e.SignedIn)
	if len(list.Items) != 1 || list.Items[0].StatusState != claim.StateWithPayer || list.Items[0].StatusLabel != "With "+payerName || list.Items[0].StatusSince != "Mar 20, 2027" {
		t.Fatalf("list = %+v", list.Items)
	}
}

func (e *env) enrollForStatus() {
	e.T.Helper()
	e.Exec(`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_at, live_from)
	        VALUES ($1, 'medicaid-ny', 'claim_status', 'live', now(), now(), '2027-01-02')`, e.Practice.ID)
}

func (e *env) checkStatus(claimID string, want int) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPost, e.base()+"/"+claimID+"/check-status", want, e.SignedIn)
}

func TestCheckStatus_AsksThePayerAndKeepsTheAnswerWithWhoAsked(t *testing.T) {
	e := newEnv(t)
	e.enrollForStatus()
	v := e.sent()
	clearinghouse.Script(e.fake, clearinghouse.MethodCheckClaimStatus, clearinghouse.ClaimStatusResult{
		Claims: []clearinghouse.ClaimStatus{
			{PatientControlNumber: "OTHER", Category: "Other"},
			{PatientControlNumber: strings.ToLower(v.PatientControlNumber), CategoryCode: "P1", StatusCode: "20", Category: "Pending", Status: "In process", EffectiveDate: "2027-03-19", PaidCents: 0, CheckNumber: "C-1"},
		},
		Raw: []byte(`{"status":true}`),
	}, nil)

	e.checkStatus(v.ClaimID, http.StatusOK)

	got := e.read(v.ClaimID)
	if got.ClaimStatus.LastCheck == nil || !got.ClaimStatus.LastCheck.Found || got.ClaimStatus.LastCheck.Text != "Pending: In process." ||
		got.ClaimStatus.Reason != "Last checked Mar 20, 2027. Pending: In process." {
		t.Fatalf("status = %+v", got.ClaimStatus)
	}
	request := e.fake.Calls(clearinghouse.MethodCheckClaimStatus)[0].Arg.(clearinghouse.ClaimStatusRequest)
	if request.PayerID != "MCDNY" || request.ProviderNPI != groupNPI || request.MemberID != "AB12345C" || request.From != visitDay || request.Through != visitDay {
		t.Fatalf("request = %+v", request)
	}
	if testdb.Scalar[string](t, e.DB.Admin, `SELECT checked_by::text FROM claim_status_checks`) != e.Staff.ID || e.count("claim_files") != 1 {
		t.Fatal("the check does not name who asked, or its file was not kept")
	}
	if testdb.Scalar[string](t, e.DB.Admin, `SELECT actor_staff_id::text FROM activity WHERE action = 'claim_status_checked'`) != e.Staff.ID ||
		!testdb.Scalar[bool](t, e.DB.Admin, `SELECT diff ? 'enc' FROM activity WHERE action = 'claim_status_checked'`) {
		t.Fatal("the check is not a sealed entry with who asked")
	}
}

func TestCheckStatus_APayerWithNoRecordIsAnAnswerToo(t *testing.T) {
	e := newEnv(t)
	e.enrollForStatus()
	v := e.sent()

	e.checkStatus(v.ClaimID, http.StatusOK)

	if st := e.read(v.ClaimID).ClaimStatus; st.LastCheck == nil || st.LastCheck.Found || st.LastCheck.Text != "The payer has no record of this Claim yet." {
		t.Fatalf("status = %+v", st)
	}
}

func TestCheckStatus_IsRefusedUntilThePracticeIsEnrolledForIt(t *testing.T) {
	e := newEnv(t)
	v := e.sent()

	e.checkStatus(v.ClaimID, http.StatusConflict)

	if len(e.fake.Calls(clearinghouse.MethodCheckClaimStatus)) != 0 {
		t.Fatal("the payer was asked without an enrollment")
	}
}

func TestCheckStatus_IsRefusedOnADraftAndWithoutTheAgreement(t *testing.T) {
	e := newEnv(t)
	e.enrollForStatus()
	v := e.readyDraft()
	e.checkStatus(v.ClaimID, http.StatusConflict)

	e.Exec(`DELETE FROM activity WHERE practice_id = $1 AND subject_kind = 'practice' AND (action LIKE 'claims_agreement%' OR action LIKE 'baa%')`, e.Practice.ID)
	e.checkStatus(v.ClaimID, http.StatusConflict)
}

func TestCheckStatus_ReportsAnUnreachablePayerAndKeepsNothing(t *testing.T) {
	e := newEnv(t)
	e.enrollForStatus()
	v := e.sent()
	e.fake.Fail(clearinghouse.MethodCheckClaimStatus, &clearinghouse.Error{Kind: clearinghouse.Timeout, Message: msgSlow})

	e.checkStatus(v.ClaimID, http.StatusBadGateway)

	if e.count("claim_status_checks") != 0 || e.activityCount("claim_status_checked") != 0 {
		t.Fatal("a check that got no answer was recorded")
	}
}

func TestStatus_TheSinceDateIsThePracticesDay(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.acknowledge(v.PatientControlNumber, accepted())
	testdb.SetPracticeTimezone(t, e.DB, e.Practice.ID, "Pacific/Kiritimati")

	if got := e.read(v.ClaimID).ClaimStatus.Since; got != "Mar 21, 2027" {
		t.Errorf("Since = %q, want the day it was in Kiritimati", got)
	}
}

// 02:00 UTC on April 2 is still April 1 in New York.
func undatedRemittance(t *testing.T, paid int64) (*env, claim.View) {
	t.Helper()
	e := newEnv(t)
	v := e.sentAndEnrolled()
	e.moveTo(time.Date(2027, 4, 2, 2, 0, 0, 0, time.UTC))
	e.remitOn("", "TRN-U1", remitted("1", v.PatientControlNumber, payerNumber, paid, "45"))
	return e, e.read(v.ClaimID)
}

func TestRemittance_WithNoPaidDateIsDatedByThePracticesDay(t *testing.T) {
	e, v := undatedRemittance(t, 999999)

	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT paid_on::text FROM claims WHERE id = $1`, v.ClaimID); got != "2027-04-01" {
		t.Errorf("claims.paid_on = %s, want the Practice's day", got)
	}
	if got := v.ClaimStatus.Reason; !strings.Contains(got, "on Apr 1, 2027") {
		t.Errorf("Reason = %q, want it paid on Apr 1", got)
	}
}

func TestRemittance_WithNoPaidDateCountsTheCorrectionFromThePracticesDay(t *testing.T) {
	e, v := undatedRemittance(t, 5000)
	// 60 days after April 1.
	const by = "2027-05-31"

	if got := v.ClaimStatus.Deadline; got == nil || got.Date != by {
		t.Errorf("deadline = %+v, want %s", got, by)
	}
	if got := e.correct(v.ClaimID).ClaimStatus.Deadline; got == nil || got.Date != by {
		t.Errorf("deadline of the correction = %+v, want %s", got, by)
	}
}
