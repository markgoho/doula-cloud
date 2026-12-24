package clearinghouse_test

import (
	"context"
	"crypto/tls"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"doula-cloud/api/internal/clearinghouse"
)

const (
	diagnosisZ322 = "Z32.2"
	visitCode     = "T1032"
	billingName   = "Elephantine Doulas"
	doulaLast     = "Okonkwo"
	doulaName     = ownerFirst + " " + doulaLast
)

type seen struct {
	method, path, auth, idempotency string
	query                           url.Values
	body                            map[string]any
	raw                             string
}

// stediServer answers each path with the status and body in replies, and
// records what it was sent.
func stediServer(t *testing.T, replies map[string]struct {
	status int
	body   string
}) (*clearinghouse.Stedi, *[]seen) {
	t.Helper()
	var log []seen
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		s := seen{method: r.Method, path: r.URL.Path, query: r.URL.Query(), auth: r.Header.Get("Authorization"), idempotency: r.Header.Get("Idempotency-Key"), raw: string(raw)}
		_ = json.Unmarshal(raw, &s.body)
		log = append(log, s)
		route := r.Method + " " + r.URL.Path
		if token := r.URL.Query().Get("pageToken"); token != "" {
			route += "?pageToken=" + token
		}
		reply, ok := replies[route]
		if !ok {
			t.Errorf("unexpected call %s %s", r.Method, r.URL.Path)
			http.NotFound(w, r)
			return
		}
		w.WriteHeader(reply.status)
		_, _ = io.WriteString(w, reply.body)
	}))
	t.Cleanup(srv.Close)
	s := clearinghouse.NewStedi("test-key", srv.Client())
	s.Healthcare, s.Claims, s.Enrollments = srv.URL, srv.URL, srv.URL
	return s, &log
}

type reply = struct {
	status int
	body   string
}

func TestStedi_ChecksEligibilityAndKeepsThePayersSpelling(t *testing.T) {
	s, log := stediServer(t, map[string]reply{"POST /2026-06-01/eligibility-check": {200, `{
		"payer":{"name":{"organization":"FIDELIS"},"type":"PAYER"},
		"plans":[{"benefits":{"statuses":[
		  {"status":"INACTIVE","service":{"value":"1"}},
		  {"status":"ACTIVE_COVERAGE","planCoverageDescription":"Fidelis Care","service":{"value":"30"}}]}},
		  {"benefits":{"statuses":[{"status":"INACTIVE","service":{"value":"30"}}]}},
		  {"benefits":{}}],
		"subscriber":{"name":{"person":{"firstName":"TESSA M","lastName":"NGUYEN"}},"dateOfBirth":"1990-02-03",
		  "dates":{"plan":{"start":"2026-01-01","end":"2026-12-31"}}},
		"errors":[{"code":"75","description":"Subscriber not found","followupAction":"Please correct"}]}`}})

	got, err := s.CheckEligibility(context.Background(), clearinghouse.EligibilityRequest{
		PayerID: payerID, ProviderNPI: "1999999984", MemberID: memberID, Name: clearinghouse.Person{FirstName: firstName, LastName: lastName}, DateOfBirth: dob,
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Plans) != 3 || !got.Plans[0].Active || got.Plans[1].Active || got.Plans[2].Active || got.Plans[0].Name != "Fidelis Care" ||
		got.Plans[0].From != "2026-01-01" || got.Plans[0].Through != "2026-12-31" || got.Plans[0].PayerName != "FIDELIS" {
		t.Errorf("plans = %+v", got.Plans)
	}
	if got.Name.FirstName != "TESSA M" || got.DateOfBirth != dob {
		t.Errorf("subscriber = %+v %q, want the payer's spelling", got.Name, got.DateOfBirth)
	}
	if len(got.Rejections) != 1 || got.Rejections[0].Code != "75" || got.Rejections[0].Followup != "Please correct" {
		t.Errorf("rejections = %+v", got.Rejections)
	}
	if !strings.Contains(string(got.Raw), "Fidelis Care") {
		t.Error("the raw response was not kept")
	}
	sent := (*log)[0]
	if sent.auth != "test-key" || sent.body["payerId"] != payerID {
		t.Errorf("sent = %+v, want the bare key and the payer", sent)
	}
	services, _ := sent.body["encounter"].(map[string]any)["services"].([]any)
	if services[0].(map[string]any)["value"] != "30" {
		t.Errorf("services = %v, want the general benefit code by default", services)
	}
}

func TestStedi_AsksAboutTheDateOfServiceAndLeavesItOutWhenEmpty(t *testing.T) {
	s, log := stediServer(t, map[string]reply{eligibilityRoute: {200, `{}`}})
	for _, day := range []clearinghouse.Date{"2026-11-03", ""} {
		if _, err := s.CheckEligibility(context.Background(), clearinghouse.EligibilityRequest{DateOfService: day}); err != nil {
			t.Fatal(err)
		}
	}
	if !strings.Contains((*log)[0].raw, `"dates":{"service":{"start":"2026-11-03"}}`) {
		t.Errorf("sent %s, want the date of service", (*log)[0].raw)
	}
	if strings.Contains((*log)[1].raw, `"dates"`) {
		t.Errorf("sent %s, want no date", (*log)[1].raw)
	}
}

func TestStedi_AnswersATransportFailureAsAnErrorSaysWhetherToRetryAndNeverQuotesTheResponse(t *testing.T) {
	for status, want := range map[int]clearinghouse.ErrorKind{
		http.StatusConflict:            clearinghouse.InFlight,
		http.StatusTooManyRequests:     clearinghouse.Unavailable,
		http.StatusBadGateway:          clearinghouse.Unavailable,
		http.StatusUnauthorized:        clearinghouse.Refused,
		http.StatusUnprocessableEntity: clearinghouse.Refused,
	} {
		s, _ := stediServer(t, map[string]reply{"POST /2026-06-01/eligibility-check": {status, `{"echo":"Tessa Nguyen AB12345C"}`}})
		_, err := s.CheckEligibility(context.Background(), clearinghouse.EligibilityRequest{ServiceTypeCode: "98"})
		var e *clearinghouse.Error
		if !errors.As(err, &e) || e.Kind != want || e.Status != status {
			t.Errorf("status %d: err = %v, want kind %q", status, err, want)
			continue
		}
		if strings.Contains(e.Error(), "Tessa") || strings.Contains(e.Error(), memberID) {
			t.Errorf("status %d: the error quotes the response: %v", status, e)
		}
	}
}

func TestStedi_SaysTimeoutForNoAnswerAndUnavailableForNoConnection(t *testing.T) {
	slow := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { time.Sleep(200 * time.Millisecond) }))
	t.Cleanup(slow.Close)
	s := clearinghouse.NewStedi("k", &http.Client{Timeout: 20 * time.Millisecond, Transport: slow.Client().Transport})
	s.Healthcare = slow.URL
	if _, err := s.CheckEligibility(context.Background(), clearinghouse.EligibilityRequest{}); !clearinghouse.IsRetryable(err) || !strings.Contains(err.Error(), "timeout") {
		t.Errorf("slow: err = %v, want a timeout", err)
	}
	s.Healthcare = "http://127.0.0.1:1"
	s.HTTP = &http.Client{Timeout: time.Second, Transport: slow.Client().Transport}
	if _, err := s.CheckEligibility(context.Background(), clearinghouse.EligibilityRequest{}); !strings.Contains(err.Error(), "unavailable") {
		t.Errorf("refused: err = %v, want unavailable", err)
	}
}

type brokenConnection struct{ err error }

func (b brokenConnection) RoundTrip(*http.Request) (*http.Response, error) { return nil, b.err }

func TestStedi_NamesWhyItCouldNotBeReachedAndNotWhatItWasAsked(t *testing.T) {
	for want, cause := range map[string]error{
		"connection reset by peer":                      &net.OpError{Op: "read", Err: syscall.ECONNRESET},
		"its address was not found":                     &net.DNSError{Err: memberID},
		"its certificate was not trusted":               &tls.CertificateVerificationError{Err: errors.New(memberID)},
		"it closed the connection":                      io.EOF,
		"the request was canceled":                      context.Canceled,
		"the request failed with a *errors.errorString": errors.New(memberID),
	} {
		s := clearinghouse.NewStedi("the-key", &http.Client{Transport: brokenConnection{cause}})
		_, err := s.RetrieveEnrollment(t.Context(), enr1)
		if got := err.Error(); got != "clearinghouse: unavailable: could not be reached: "+want {
			t.Errorf("err = %q, want %q", got, want)
		}
		if !errors.Is(err, cause) || !clearinghouse.IsRetryable(err) {
			t.Errorf("%s: want the cause kept and another try", want)
		}
	}
}

func TestStedi_AnswerThatIsNotTheJSONExpectedIsUnavailableNotAZeroResult(t *testing.T) {
	s, _ := stediServer(t, map[string]reply{
		eligibilityRoute: {200, htmlBody},
		claimRoute:       {201, htmlBody},
		enrollmentRoute:  {200, `{"id":"enr-1","status":"SOMETHING_NEW"}`},
		claimStatusRoute: {200, htmlBody},
		ackRoute:         {200, htmlBody},
		remitRoute:       {200, htmlBody},
	})
	ctx := context.Background()
	checks := map[string]error{}
	_, checks["eligibility"] = s.CheckEligibility(ctx, clearinghouse.EligibilityRequest{})
	_, checks["claim"] = s.SubmitClaim(ctx, clearinghouse.ClaimSubmission{})
	_, checks["enrollment status"] = s.RetrieveEnrollment(ctx, enr1)
	_, checks["status"] = s.CheckClaimStatus(ctx, clearinghouse.ClaimStatusRequest{})
	_, checks["acknowledgment"] = s.RetrieveClaimAcknowledgment(ctx, "t-1")
	_, checks["remittance"] = s.RetrieveRemittance(ctx, "t-1")
	for name, err := range checks {
		if !clearinghouse.IsRetryable(err) {
			t.Errorf("%s: err = %v, want a retryable unavailable error", name, err)
		}
	}
}

func enrollmentRequest() clearinghouse.EnrollmentRequest {
	return clearinghouse.EnrollmentRequest{
		ProviderID: prv1, PayerID: payerID, Transactions: []string{clearinghouse.TransactionClaims, clearinghouse.TransactionRemittance},
		UserEmail: ownerEmail,
		Contact: clearinghouse.Contact{FirstName: ownerFirst, LastName: "Chen", Email: ownerEmail, Phone: "5855550123",
			Address: clearinghouse.Address{Line1: mainSt, City: city, State: "NY", PostalCode: "146040001"}},
	}
}

func TestStedi_DraftsAnEnrollmentThenSubmitsTheWholeRequestAgain(t *testing.T) {
	s, log := stediServer(t, map[string]reply{
		enrollmentsRoute: {200, `{"id":"enr-1","status":"DRAFT","provider":{"id":"prv-1"}}`},
		submitRoute:      {200, `{"id":"enr-1","status":"STEDI_ACTION_REQUIRED","provider":{"id":"prv-1"}}`},
	})

	created, err := s.CreateEnrollment(context.Background(), enrollmentRequest())
	if err != nil || created.ID != enr1 || created.ProviderID != prv1 || created.Status != clearinghouse.EnrollmentDraft {
		t.Fatalf("created = %+v, %v, want a draft", created, err)
	}
	sent, err := s.SubmitEnrollment(context.Background(), clearinghouse.EnrollmentSubmission{EnrollmentID: enr1, Request: enrollmentRequest()})
	if err != nil || sent.ID != enr1 || sent.Status != clearinghouse.EnrollmentClearinghouseAction {
		t.Fatalf("sent = %+v, %v", sent, err)
	}

	for i, status := range []string{"DRAFT", "STEDI_ACTION_REQUIRED"} {
		body := (*log)[i].body
		txs, _ := body["transactions"].(map[string]any)
		if _, ok := txs["professionalClaimSubmission"]; !ok || len(txs) != 2 || body["status"] != status || dig(body, "provider", "id") != prv1 ||
			dig(body, "payer", "idOrAlias") != payerID || body["userEmail"] != ownerEmail {
			t.Errorf("body %d = %v, want the whole request as %s", i, body, status)
		}
		if _, isSent := body["requestedEffectiveDate"]; isSent {
			t.Errorf("body %d names a requestedEffectiveDate, which Stedi refuses for New York Medicaid", i)
		}
		for field, want := range map[string]string{"streetAddress1": mainSt, "city": city, "state": "NY", "zipCode": "14604-0001"} {
			if got := dig(body, "primaryContact", field); got != want {
				t.Errorf("body %d primaryContact.%s = %v, want %q", i, field, got, want)
			}
		}
	}
}

func TestStedi_RegistersAProviderMarkedWithItsPracticeAndReadsTheMarkBack(t *testing.T) {
	s, log := stediServer(t, map[string]reply{
		providersRoute: {200, `{"id":"prv-1"}`},
		providerListRoute: {200, `{"items":[{"id":"prv-8","npi":"1999999984","taxId":"999999999"},{"id":"prv-9","npi":"1999999992","taxId":"123456789"}],
			"nextPageToken":"p2"}`},
		providerListRoute + "?pageToken=p2": {200, oneProviderListed},
		providerRoute:                       {200, `{"id":"prv-1","contacts":[{"firstName":"Maya","organizationName":""},{"organizationName":"DoulaCloud Practice practice-1"}]}`},
	})
	ctx := context.Background()

	registered, err := s.RegisterProvider(ctx, clearinghouse.ProviderRegistration{PracticeID: practice1, Provider: clearinghouse.Provider{
		Name: billingName, NPI: testNPI, TaxID: taxID, Contact: enrollmentRequest().Contact}})
	if err != nil || registered.ID != prv1 || registered.PracticeID != practice1 {
		t.Fatalf("registered = %+v, %v", registered, err)
	}
	body := (*log)[0].body
	if body["taxId"] != "123456789" || body["taxIdType"] != "EIN" || body["npi"] != testNPI || body["name"] != billingName {
		t.Errorf("body = %v, want the EIN with no separator", body)
	}
	if dig(body, "contacts", "0", "firstName") != ownerFirst || dig(body, "contacts", "0", "organizationName") != nil {
		t.Errorf("first contact = %v, want the person", dig(body, "contacts", "0"))
	}
	if dig(body, "contacts", "1", "organizationName") != "DoulaCloud Practice practice-1" || dig(body, "contacts", "1", "firstName") != nil ||
		dig(body, "contacts", "1", "zipCode") != "14604-0001" {
		t.Errorf("second contact = %v, want the Practice's mark", dig(body, "contacts", "1"))
	}

	found, err := s.FindProvider(ctx, clearinghouse.ProviderQuery{NPI: testNPI, TaxID: taxID})
	if err != nil || found != registered {
		t.Fatalf("found = %+v, %v, want %+v and not a record that matches one identifier", found, err, registered)
	}
	if sent := (*log)[1].query; sent.Get("providerNpis") != testNPI || sent.Get("providerTaxIds") != "123456789" {
		t.Errorf("query = %v", sent)
	}
}

func TestStedi_AProviderDoulaCloudDidNotRegisterNamesNoPractice(t *testing.T) {
	s, _ := stediServer(t, map[string]reply{
		providerListRoute: {200, oneProviderListed},
		providerRoute:     {200, `{"id":"prv-1","contacts":[{"organizationName":"Rooted Birth"}]}`},
	})

	found, err := s.FindProvider(context.Background(), clearinghouse.ProviderQuery{NPI: testNPI, TaxID: taxID})

	if err != nil || found.ID != prv1 || found.PracticeID != "" {
		t.Fatalf("found = %+v, %v, want the record with no Practice", found, err)
	}
}

func TestStedi_AnswersNoProviderWhenStediHoldsNone(t *testing.T) {
	s, _ := stediServer(t, map[string]reply{providerListRoute: {200, `{"items":[]}`}})

	if found, err := s.FindProvider(context.Background(), clearinghouse.ProviderQuery{NPI: testNPI, TaxID: taxID}); err != nil || found.ID != "" {
		t.Fatalf("found = %+v, %v, want none", found, err)
	}
}

func TestStedi_AProviderOrEnrollmentCallThatFailsIsReturned(t *testing.T) {
	ctx := context.Background()
	query := clearinghouse.ProviderQuery{NPI: testNPI, TaxID: taxID}
	down, _ := stediServer(t, map[string]reply{providersRoute: {500, ``}, providerListRoute: {503, ``}, enrollmentsRoute: {400, ``}})
	if _, err := down.RegisterProvider(ctx, clearinghouse.ProviderRegistration{}); !clearinghouse.IsRetryable(err) {
		t.Errorf("register: %v, want retryable", err)
	}
	if _, err := down.FindProvider(ctx, query); !clearinghouse.IsRetryable(err) {
		t.Errorf("list: %v, want retryable", err)
	}
	if _, err := down.CreateEnrollment(ctx, clearinghouse.EnrollmentRequest{}); err == nil || clearinghouse.IsRetryable(err) {
		t.Errorf("create: %v, want a permanent refusal", err)
	}
	unread, _ := stediServer(t, map[string]reply{
		providerListRoute: {200, oneProviderListed}, providerRoute: {503, ``}})
	if _, err := unread.FindProvider(ctx, query); !clearinghouse.IsRetryable(err) {
		t.Errorf("retrieve: %v, want retryable, never a record with no Practice", err)
	}
}

func TestStedi_ReadsAnEnrollmentWithItsTasks(t *testing.T) {
	s, _ := stediServer(t, map[string]reply{"GET /2024-09-01/enrollments/enr-1": {200, `{
		"id":"enr-1","status":"PROVIDER_ACTION_REQUIRED","reason":"Sign the form","provider":{"id":"prv-1"},"payer":{"stediPayerId":"VNVDR","submittedPayerIdOrAlias":"MCDNY"},
		"transactions":{"professionalClaimSubmission":{"enroll":true},"claimPayment":{"enroll":true},"claimStatus":{"enroll":false}},
		"tasks":[
		  {"id":"t1","responsibleParty":"PROVIDER","isComplete":false,"definition":{"manualTask":{"instructions":"Sign and upload","fields":[
		    {"key":"MEDICAID_ID","label":"Medicaid Provider Identifier","description":"As the state wrote it","fieldType":"TEXT"},
		    {"key":"SIGNED_AGREEMENT","label":"Signed Provider Agreement","fieldType":"DOCUMENT"},
		    {"key":"SEAL","label":"Notary seal","fieldType":"SIGNATURE"}],
		    "links":[{"label":"Portal","url":"https://example.test/portal"},{"label":"More","url":"https://example.test/more"},{"label":"Script","url":"javascript:alert(1)"},{"label":" ","url":"https://example.test/unnamed"}]}}},
		  {"id":"t3","responsibleParty":"PROVIDER","isComplete":false,"definition":{"manualTask":{"instructions":"Sign","fields":[],
		    "links":[{"label":"Portal","url":"https://example.test/portal"},{"label":"W-9 Template","url":"https://enrollments.us.stedi.com/2024-09-01/documents/doc-9/download"},{"url":"https://enrollments.us.stedi.com/2024-09-01/documents/doc-10/download"}]}}},
		  {"id":"t2","responsibleParty":"STEDI","isComplete":true,"definition":{"manualTask":{"instructions":"Wait"}}}]}`}})
	got, err := s.RetrieveEnrollment(context.Background(), enr1)
	if err != nil {
		t.Fatal(err)
	}
	slices.Sort(got.Transactions)
	if got.Status != clearinghouse.EnrollmentProviderAction || got.Note != "Sign the form" || got.ProviderID != prv1 || got.PayerID != payerID ||
		!slices.Equal(got.Transactions, []string{clearinghouse.TransactionClaims, clearinghouse.TransactionRemittance}) {
		t.Errorf("enrollment = %+v", got)
	}
	if len(got.Tasks) != 3 {
		t.Fatalf("tasks = %+v", got.Tasks)
	}
	first, held, second := got.Tasks[0], got.Tasks[1], got.Tasks[2]
	if first.ResponsibleParty != clearinghouse.TaskForProvider || first.Instructions != "Sign and upload" ||
		!slices.Equal(first.Fields, []clearinghouse.TaskField{
			{Key: medicaidIDKey, Type: clearinghouse.FieldText, Label: "Medicaid Provider Identifier", Description: "As the state wrote it"},
			{Key: agreementKey, Type: clearinghouse.FieldDocument, Label: "Signed Provider Agreement"},
			{Key: "SEAL", Type: clearinghouse.FieldUnknown, Label: "Notary seal"},
		}) {
		t.Errorf("first task = %+v", first)
	}
	portal := clearinghouse.TaskLink{Label: "Portal", URL: "https://example.test/portal"}
	if want := []clearinghouse.TaskLink{portal, {Label: "More", URL: "https://example.test/more"}, {Label: "example.test", URL: "https://example.test/unnamed"}}; !slices.Equal(first.Links, want) {
		t.Errorf("first links = %+v, want %+v", first.Links, want)
	}
	if want := []clearinghouse.TaskLink{portal, {Label: "W-9 Template", DocumentID: "doc-9"}, {Label: "Form", DocumentID: "doc-10"}}; !slices.Equal(held.Links, want) {
		t.Errorf("held links = %+v, want %+v", held.Links, want)
	}
	if second.ResponsibleParty != clearinghouse.TaskForClearinghouse || !second.Complete {
		t.Errorf("second task = %+v", second)
	}
}

func signedTask() clearinghouse.TaskCompletion {
	return clearinghouse.TaskCompletion{
		EnrollmentID: "e", TaskID: "t", Values: []clearinghouse.TaskValue{{Key: medicaidIDKey, Text: "ABCD12"}},
		Document: &clearinghouse.TaskDocument{Key: agreementKey, Name: "signed.pdf", PDF: []byte("%PDF-1.7")},
	}
}

func TestStedi_CompletesATaskWithEveryFieldUnderItsOwnKeyOnceTheDocumentIsUploaded(t *testing.T) {
	var put, putType string
	upload := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		put, putType = string(b), r.Header.Get("Content-Type")
		if r.Header.Get("Authorization") != "" {
			t.Error("the presigned upload carries the API key")
		}
	}))
	t.Cleanup(upload.Close)
	replies := map[string]reply{
		slotRoute:        {200, `{"uploadUrl":"` + upload.URL + `/put","documentId":"doc-1"}`},
		enrollmentERoute: {200, `{"documents":[{"id":"doc-0","status":"UPLOADED"},{"id":"doc-1","status":"UPLOADED"}]}`},
		taskRoute:        {200, `{}`},
	}
	s, log := stediServer(t, replies)

	got, err := s.CompleteEnrollmentTask(context.Background(), signedTask())

	if err != nil || got.DocumentID != "doc-1" {
		t.Fatalf("got = %+v, %v", got, err)
	}
	if put != "%PDF-1.7" || putType != "application/pdf" {
		t.Errorf("put = %q as %q", put, putType)
	}
	if len(*log) != 3 {
		t.Fatalf("calls = %+v, want the slot, the document's status, then the task", *log)
	}
	if sent := (*log)[2].raw; !sameJSON(t, sent, `{"completed":true,"responseData":{"manualTask":{"values":[
		{"key":"MEDICAID_ID","value":{"text":"ABCD12"}},
		{"key":"SIGNED_AGREEMENT","value":{"document":{"documentId":"doc-1"}}}]}}}`) {
		t.Errorf("completion = %s, want the documented shape under the task's own keys", sent)
	}
}

func sameJSON(t *testing.T, a, b string) bool {
	t.Helper()
	var x, y any
	if err := json.Unmarshal([]byte(a), &x); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal([]byte(b), &y); err != nil {
		t.Fatal(err)
	}
	return reflect.DeepEqual(x, y)
}

func TestStedi_CompletesAnInstructionOnlyTaskWithNoValues(t *testing.T) {
	s, log := stediServer(t, map[string]reply{taskRoute: {200, `{}`}})

	if got, err := s.CompleteEnrollmentTask(context.Background(), clearinghouse.TaskCompletion{EnrollmentID: "e", TaskID: "t"}); err != nil || got.DocumentID != "" {
		t.Fatalf("got = %+v, %v", got, err)
	}
	if !sameJSON(t, (*log)[0].raw, `{"completed":true}`) {
		t.Errorf("completion = %s", (*log)[0].raw)
	}
}

func TestStedi_ADocumentThatStaysPendingNeverCompletesTheTask(t *testing.T) {
	upload := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	t.Cleanup(upload.Close)
	s, _ := stediServer(t, map[string]reply{
		slotRoute:        {200, `{"uploadUrl":"` + upload.URL + `","documentId":"doc-1"}`},
		enrollmentERoute: {200, `{"documents":[{"id":"doc-1","status":"PENDING"}]}`},
	})
	s.DocumentPoll = time.Microsecond
	if _, err := s.CompleteEnrollmentTask(context.Background(), signedTask()); !clearinghouse.IsRetryable(err) {
		t.Errorf("err = %v, want one worth trying again", err)
	}

	s.DocumentPoll = time.Hour
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	if _, err := s.CompleteEnrollmentTask(ctx, signedTask()); !clearinghouse.IsRetryable(err) {
		t.Errorf("err = %v, want the caller's deadline kept", err)
	}
}

func TestStedi_ACompletionThatFailsAtAnyStepIsReturned(t *testing.T) {
	failingPut := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusForbidden) }))
	t.Cleanup(failingPut.Close)
	okPut := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	t.Cleanup(okPut.Close)
	taken := reply{200, `{"uploadUrl":"` + okPut.URL + `","documentId":"d"}`}
	for name, replies := range map[string]map[string]reply{
		"the slot":    {slotRoute: {500, ``}},
		"a bad URL":   {slotRoute: {200, `{"uploadUrl":"::","documentId":"d"}`}},
		"the put":     {slotRoute: {200, `{"uploadUrl":"` + failingPut.URL + `","documentId":"d"}`}},
		"no put host": {slotRoute: {200, `{"uploadUrl":"http://127.0.0.1:1/x","documentId":"d"}`}},
		"the status":  {slotRoute: taken, enrollmentERoute: {500, ``}},
		"the task":    {slotRoute: taken, enrollmentERoute: {200, `{"documents":[{"id":"d","status":"UPLOADED"}]}`}, taskRoute: {400, ``}},
	} {
		s, _ := stediServer(t, replies)
		if _, err := s.CompleteEnrollmentTask(context.Background(), signedTask()); err == nil {
			t.Errorf("%s: want an error", name)
		}
	}
}

func TestStedi_ReadsADocumentItHoldsThroughAShortLivedURL(t *testing.T) {
	file := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "" {
			t.Error("the presigned download carries the API key")
		}
		_, _ = io.WriteString(w, "%PDF-form")
	}))
	t.Cleanup(file.Close)
	s, _ := stediServer(t, map[string]reply{downloadRoute: {200, `{"documentId":"doc-9","downloadUrl":"` + file.URL + `"}`}})
	if pdf, err := s.DownloadEnrollmentDocument(context.Background(), "doc-9"); err != nil || string(pdf) != "%PDF-form" {
		t.Fatalf("pdf = %q, %v", pdf, err)
	}

	gone, _ := stediServer(t, map[string]reply{downloadRoute: {404, ``}})
	if _, err := gone.DownloadEnrollmentDocument(context.Background(), "doc-9"); err == nil {
		t.Error("want an error for a document that is gone")
	}
}

// dig follows keys, and indexes for a number, down a decoded body.
func dig(v any, path ...string) any {
	for _, p := range path {
		switch node := v.(type) {
		case map[string]any:
			v = node[p]
		case []any:
			i, err := strconv.Atoi(p)
			if err != nil || i >= len(node) {
				return nil
			}
			v = node[i]
		default:
			return nil
		}
	}
	return v
}

func TestStedi_SubmitsAClaimWithItsIdempotencyKeyAndReportsStediEditsAsAResultNotAnError(t *testing.T) {
	s, log := stediServer(t, map[string]reply{claimRoute: {201, `{"claimId":"clm_1","submissionId":"sbm_1"}`}})
	claim := clearinghouse.ClaimSubmission{
		PatientControlNumber: pcn17, IdempotencyKey: pcn17, PayerID: payerID, PayerName: "Medicaid New York",
		BillingProvider: clearinghouse.Provider{Name: billingName, NPI: "1999999984", TaxID: taxID, Contact: clearinghouse.Contact{Phone: "(585) 555-0123"}},
		Taxonomy:        "374J00000X", InsuranceType: clearinghouse.InsuranceMedicaid,
		BillingAddress: clearinghouse.Address{Line1: mainSt, Line2: "Suite 2", City: city, State: "NY", PostalCode: "14604-1234"},
		MemberID:       memberID, Subscriber: clearinghouse.Person{FirstName: firstName, LastName: lastName}, DateOfBirth: dob, Gender: "f",
		Diagnoses: []string{diagnosisZ322, "Z39.2"}, TotalChargeCents: 12345,
		Lines: []clearinghouse.ClaimLine{{
			ControlNumber: "L1", ProcedureCode: visitCode, Modifiers: []string{"U1"}, Units: 1, ChargeCents: 9375, ServiceDate: "2027-02-01",
			PlaceOfService: "12", RenderingNPI: "1234567893", RenderingName: doulaName, Diagnoses: []string{diagnosisZ322},
		}, {
			ControlNumber: "L2", ProcedureCode: "T1033", Units: 2, ChargeCents: 3000, ServiceDate: "2027-02-02",
			PlaceOfService: "12", RenderingNPI: "1234567893", Diagnoses: []string{diagnosisZ322},
		}},
	}
	got, err := s.SubmitClaim(context.Background(), claim)
	if err != nil || !got.Accepted || got.ClaimID != "clm_1" || got.SubmissionID != "sbm_1" {
		t.Fatalf("got = %+v, %v", got, err)
	}
	sent := (*log)[0]
	if sent.auth != "Key test-key" || sent.idempotency != pcn17 {
		t.Errorf("headers: auth %q, key %q", sent.auth, sent.idempotency)
	}
	for _, want := range []string{`"totalCharge":"123.45"`, `"lineItemChargeAmount":"93.75"`, `"primaryDiagnosisCode":"Z322"`, `"additionalDiagnosisCodes":["Z392"]`,
		`"postalCode":"146041234"`, `"ein":"123456789"`, `"gender":"FEMALE"`, `"patientControlNumber":"PCN1234567890123"`, `"lineItemControlNumber":"L1"`,
		`"addressLine1":"1 Main St"`, `"addressLine2":"Suite 2"`, `"units":"1"`, `"units":"2"`, `"modifiers":["U1"]`, `"insuranceType":"MEDICAID"`,
		`"paymentResponsibilityLevelCode":"PRIMARY"`, `"providerSignature":"ON_FILE"`, `"providerAcceptsAssignment":"ASSIGNED"`,
		`"insuredAuthorizesAssignment":"YES"`, `"patientReleasesMedicalInfo":"YES"`} {
		if !strings.Contains(sent.raw, want) {
			t.Errorf("body lacks %s: %s", want, sent.raw)
		}
	}
	for _, unwanted := range []string{`"patient"`, `"address1"`, `"address2"`, `"modifiers":[]`, `"modifiers":null`} {
		if strings.Contains(sent.raw, unwanted) {
			t.Errorf("body has %s, which Stedi's schema refuses: %s", unwanted, sent.raw)
		}
	}
	for path, want := range map[string]any{
		"submitter.name.organization":                            billingName,
		"submitter.contact.phoneNumber":                          "5855550123",
		"billing.billingProvider.name.organization":              billingName,
		"serviceLines.0.renderingProvider.name.person.firstName": ownerFirst,
		"serviceLines.0.renderingProvider.name.person.lastName":  doulaLast,
		"serviceLines.0.renderingProvider.identifiers.npi":       "1234567893",
	} {
		if got := dig(sent.body, strings.Split(path, ".")...); got != want {
			t.Errorf("%s = %v, want %v", path, got, want)
		}
	}
	if strings.Contains(sent.raw, "resubmission") {
		t.Error("an original claim carries a resubmission")
	}

	s2, log2 := stediServer(t, map[string]reply{claimRoute: {201, `{"claimId":"clm_2","submissionId":"sbm_2","errors":[{"description":"Subscriber address is required"}]}`}})
	claim.Resubmission = &clearinghouse.Resubmission{Void: true, PayerClaimNumber: icn9}
	claim.Gender = "?"
	claim.Diagnoses = nil
	refused, err := s2.SubmitClaim(context.Background(), claim)
	if err != nil || refused.Accepted || len(refused.Problems) != 1 {
		t.Fatalf("refused = %+v, %v, want a result, not an error", refused, err)
	}
	if raw := (*log2)[0].raw; !strings.Contains(raw, `CANCELLATION_OF_PRIOR_CLAIM`) || !strings.Contains(raw, `"originalReferenceNumber":"ICN-9"`) || !strings.Contains(raw, `"gender":"UNKNOWN"`) {
		t.Errorf("void body: %s", raw)
	}
	claim.Resubmission = &clearinghouse.Resubmission{PayerClaimNumber: icn9}
	s3, log3 := stediServer(t, map[string]reply{claimRoute: {201, `{}`}})
	if _, err := s3.SubmitClaim(context.Background(), claim); err != nil || !strings.Contains((*log3)[0].raw, `REPLACEMENT_OF_PRIOR_CLAIM`) {
		t.Errorf("replacement: %v", err)
	}
}

func delayedClaim() clearinghouse.ClaimSubmission {
	return clearinghouse.ClaimSubmission{
		DelayReasonCode: "8", InsuranceType: clearinghouse.InsuranceMedicaid, PatientControlNumber: pcn1, IdempotencyKey: pcn17,
		PayerID: payerID, PayerName: "New York Medicaid", Taxonomy: "374J00000X", MemberID: "AB12345C", Gender: "f", DateOfBirth: dob,
		Subscriber:        clearinghouse.Person{FirstName: ownerFirst, LastName: "Chen"},
		SubscriberAddress: clearinghouse.Address{Line1: mainSt, Line2: "Apt 2", City: city, State: "NY", PostalCode: "146040001"},
		BillingProvider:   clearinghouse.Provider{Name: billingName, NPI: "1234567893", TaxID: "12-3456789", Contact: clearinghouse.Contact{Phone: "585-555-0123"}},
		Diagnoses:         []string{diagnosisZ322, "Z32.3"},
		TotalChargeCents:  12345,
		Lines: []clearinghouse.ClaimLine{
			{ControlNumber: "1", ProcedureCode: visitCode, Modifiers: []string{"U1"}, Units: 2, ChargeCents: 12345, ServiceDate: "2027-02-02",
				PlaceOfService: "12", RenderingNPI: "1999999984", RenderingName: doulaName, Diagnoses: []string{"Z32.3"}},
		},
	}
}

const delayedRoute = "POST /2024-04-01/change/medicalnetwork/professionalclaims/v3/submission"

func TestStedi_AClaimWithADelayReasonGoesToTheEndpointThatHasAFieldForIt(t *testing.T) {
	s, log := stediServer(t, map[string]reply{delayedRoute: {200, `{"status":"SUCCESS","claimReference":{"correlationId":"COR-1"}}`}})

	got, err := s.SubmitClaim(context.Background(), delayedClaim())
	if err != nil || !got.Accepted || got.ClaimID != "COR-1" {
		t.Fatalf("got = %+v, %v", got, err)
	}
	sent := (*log)[0]
	if sent.auth != "test-key" || sent.idempotency != pcn17 {
		t.Errorf("headers: auth %q, key %q", sent.auth, sent.idempotency)
	}
	for path, want := range map[string]any{
		"tradingPartnerServiceId":                                                  payerID,
		"billing.organizationName":                                                 billingName,
		"billing.employerId":                                                       "123456789",
		"billing.contactInformation.phoneNumber":                                   "5855550123",
		"subscriber.gender":                                                        "F",
		"subscriber.address.address2":                                              "Apt 2",
		"subscriber.address.postalCode":                                            "146040001",
		"claimInformation.delayReasonCode":                                         "8",
		"claimInformation.claimFilingCode":                                         "MC",
		"claimInformation.claimFrequencyCode":                                      "1",
		"claimInformation.claimChargeAmount":                                       "123.45",
		"claimInformation.placeOfServiceCode":                                      "12",
		"claimInformation.claimSupplementalInformation":                            nil,
		"claimInformation.healthCareCodeInformation.0.diagnosisTypeCode":           "ABK",
		"claimInformation.healthCareCodeInformation.1.diagnosisTypeCode":           "ABF",
		"claimInformation.serviceLines.0.serviceDate":                              "20270202",
		"claimInformation.serviceLines.0.renderingProvider.lastName":               doulaLast,
		"claimInformation.serviceLines.0.professionalService.procedureModifiers.0": "U1",
		"claimInformation.serviceLines.0.professionalService.compositeDiagnosisCodePointers.diagnosisCodePointers.0": "2",
	} {
		if got := dig(sent.body, strings.Split(path, ".")...); got != want {
			t.Errorf("%s = %v, want %v", path, got, want)
		}
	}
}

func TestStedi_ADelayedCorrectionByAnIndividualNamesThePayersNumber(t *testing.T) {
	s, log := stediServer(t, map[string]reply{delayedRoute: {200, `{"status":"SUCCESS"}`}})
	claim := delayedClaim()
	claim.InsuranceType, claim.Gender = clearinghouse.InsuranceOther, ""
	claim.BillingProvider.Person, claim.Lines[0].RenderingNPI = doulaName, ""
	claim.Resubmission = &clearinghouse.Resubmission{PayerClaimNumber: icn9}

	if _, err := s.SubmitClaim(context.Background(), claim); err != nil {
		t.Fatal(err)
	}
	for path, want := range map[string]any{
		"billing.lastName": doulaLast, "billing.organizationName": nil, "subscriber.gender": "U",
		"claimInformation.claimFilingCode": "CI", "claimInformation.claimFrequencyCode": "7",
		"claimInformation.claimSupplementalInformation.claimControlNumber": icn9,
		"claimInformation.serviceLines.0.renderingProvider":                nil,
	} {
		if got := dig((*log)[0].body, strings.Split(path, ".")...); got != want {
			t.Errorf("%s = %v, want %v", path, got, want)
		}
	}
}

func TestStedi_ADelayedClaimThatFailsAnEditIsAnAnswerAndABadRequestIsNot(t *testing.T) {
	s, _ := stediServer(t, map[string]reply{delayedRoute: {400, `{"status":"ERROR","claimReference":{"correlationId":"COR-2"},"errors":[{"code":"33","description":"Invalid NPI"}]}`}})
	got, err := s.SubmitClaim(context.Background(), delayedClaim())
	if err != nil || got.Accepted || !slices.Equal(got.Problems, []string{"Invalid NPI"}) {
		t.Errorf("got = %+v, %v, want the edit's words and no error", got, err)
	}

	for status, body := range map[int]string{400: `{"code":"BAD_REQUEST","message":"billing is required"}`, 401: `{}`} {
		s, _ := stediServer(t, map[string]reply{delayedRoute: {status, body}})
		if got, err := s.SubmitClaim(context.Background(), delayedClaim()); err == nil || clearinghouse.IsRetryable(err) {
			t.Errorf("%d: got = %+v, %v, want a refusal", status, got, err)
		}
	}
}

func TestStedi_ARefusedRequestNamesItsFieldsAndNeverRepeatsWhatTheyHeld(t *testing.T) {
	many := strings.Repeat(`{"path":"/insured/name","message":"Tessa Nguyen"},{"path":"/Tessa Nguyen","message":"x"},`, 3)
	for i := range 30 {
		many += fmt.Sprintf(`{"path":"/serviceLines/%d/units","message":"x"},`, i)
	}
	s, _ := stediServer(t, map[string]reply{claimRoute: {400, `{"message":"for Tessa Nguyen","errors":[` + strings.TrimSuffix(many, ",") + `]}`}})
	_, err := s.SubmitClaim(context.Background(), clearinghouse.ClaimSubmission{})
	if err == nil || clearinghouse.IsRetryable(err) || !strings.Contains(err.Error(), "refused the request for /insured/name, /serviceLines/0/units, ") {
		t.Fatalf("err = %v, want the refused fields", err)
	}
	if strings.Contains(err.Error(), "Tessa") || strings.Count(err.Error(), "/insured/name") != 1 || strings.Contains(err.Error(), "/serviceLines/19/") {
		t.Errorf("err = %v", err)
	}
}

func TestStedi_AnIndividualIsTheBillingProviderByNameWithNoRenderingProvider(t *testing.T) {
	s, log := stediServer(t, map[string]reply{claimRoute: {201, `{}`}})

	if _, err := s.SubmitClaim(context.Background(), clearinghouse.ClaimSubmission{
		BillingProvider: clearinghouse.Provider{Name: billingName, Person: doulaName, NPI: "1234567893"},
		Lines:           []clearinghouse.ClaimLine{{ControlNumber: "L1", ProcedureCode: visitCode, Units: 1}},
	}); err != nil {
		t.Fatal(err)
	}

	sent := (*log)[0]
	for path, want := range map[string]any{
		"billing.billingProvider.name.person.firstName": ownerFirst,
		"billing.billingProvider.name.person.lastName":  doulaLast,
		"billing.billingProvider.name.organization":     nil,
		"billing.billingProvider.identifiers.npi":       "1234567893",
		"serviceLines.0.renderingProvider":              nil,
	} {
		if got := dig(sent.body, strings.Split(path, ".")...); got != want {
			t.Errorf("%s = %v, want %v", path, got, want)
		}
	}
}

func TestStedi_AClaimSubmittedWhileTheSameKeyIsInFlightIsRetryableLater(t *testing.T) {
	s, _ := stediServer(t, map[string]reply{claimRoute: {409, `{}`}})
	_, err := s.SubmitClaim(context.Background(), clearinghouse.ClaimSubmission{})
	var e *clearinghouse.Error
	if !errors.As(err, &e) || e.Kind != clearinghouse.InFlight || !e.Retryable() {
		t.Errorf("err = %v, want in-flight and retryable", err)
	}
}

func TestStedi_ChecksClaimStatus(t *testing.T) {
	s, log := stediServer(t, map[string]reply{"POST /2024-04-01/change/medicalnetwork/claimstatus/v2": {200, `{"claims":[{"claimStatus":{
		"patientAccountNumber":"PCN1","statusCategoryCode":"F1","statusCode":"65","statusCategoryCodeValue":"Finalized/Payment","statusCodeValue":"Claim paid","effectiveDate":"20270215","amountPaid":"93.75","checkNumber":"CK1"}}]}`}})
	got, err := s.CheckClaimStatus(context.Background(), clearinghouse.ClaimStatusRequest{PayerID: payerID, ProviderNPI: "1999999984", From: "2027-02-01", Through: "2027-02-03", DateOfBirth: dob})
	if err != nil || len(got.Claims) != 1 {
		t.Fatalf("got = %+v, %v", got, err)
	}
	c := got.Claims[0]
	if c.PatientControlNumber != pcn1 || c.CategoryCode != "F1" || c.Status != "Claim paid" || c.EffectiveDate != "2027-02-15" || c.PaidCents != 9375 || c.CheckNumber != "CK1" {
		t.Errorf("claim = %+v", c)
	}
	if !strings.Contains((*log)[0].raw, `"beginningDateOfService":"20270201"`) {
		t.Errorf("request = %s", (*log)[0].raw)
	}
	if _, err := s.CheckClaimStatus(context.Background(), clearinghouse.ClaimStatusRequest{ProviderOrg: billingName, ProviderPerson: doulaName}); err != nil {
		t.Fatal(err)
	}
	if body := (*log)[1].body; dig(body, "providers", "0", "lastName") != doulaLast || dig(body, "providers", "0", "organizationName") != nil {
		t.Errorf("request = %s, want the individual by name", (*log)[1].raw)
	}
}

func TestStedi_ReadsAnAcknowledgmentAndARemittanceIntoDoulaCloudTypes(t *testing.T) {
	s, _ := stediServer(t, map[string]reply{
		ackRoute: {200, `{"transactions":[{"payers":[{"claimStatusTransactions":[{"claimStatusDetails":[{"patientClaimStatusDetails":[{"claims":[{"claimStatus":{
			"patientAccountNumber":"PCN1","tradingPartnerClaimNumber":"ICN-9",
			"informationClaimStatuses":[{"statusMessage":"Accepted for processing","informationStatuses":[{"healthCareClaimStatusCategoryCode":"A2","statusCode":"20"}]}]}}]}]}]}]}]}]}`},
		"GET /2024-04-01/change/medicalnetwork/reports/v2/t-2/835": {200, `{"transactions":[{"payer":{"name":"MEDICAID NY"},
			"paymentAndRemitReassociationDetails":{"checkOrEFTTraceNumber":"TRN-1"},"financialInformation":{"checkIssueOrEFTEffectiveDate":"20270220"},
			"detailInfo":[{"paymentInfo":[{"claimPaymentInfo":{"patientControlNumber":"PCN1","payerClaimControlNumber":"ICN-9","claimStatusCode":"1","claimPaymentAmount":75},
			  "claimAdjustments":[{"claimAdjustmentGroupCode":"CO","adjustmentReasonCode1":"45","adjustmentAmount1":"18.75"}],
			  "serviceLines":[{"lineItemControlNumber":"L1","servicePaymentInformation":{"lineItemProviderPaymentAmount":"75.00"},"serviceSupplementalAmounts":{"allowedActual":"93.75"},"serviceAdjustments":[{"claimAdjustmentGroupCode":"CO","adjustmentReasonCode1":"45","adjustmentAmount1":18.75,"adjustmentReasonCode2":"119","adjustmentAmount2":"6.25"}],"healthCareCheckRemarkCodes":[{"remarkCode":"N20"}]}]}]}]}]}`},
	})
	acks, err := s.RetrieveClaimAcknowledgment(context.Background(), "t-1")
	if err != nil || len(acks) != 1 || acks[0].PatientControlNumber != pcn1 || acks[0].PayerClaimNumber != icn9 || len(acks[0].Raw) == 0 ||
		!slices.Equal(acks[0].Statuses, []clearinghouse.StatusMessage{{CategoryCode: "A2", StatusCode: "20", Message: "Accepted for processing"}}) {
		t.Errorf("acks = %+v, %v", acks, err)
	}
	rem, err := s.RetrieveRemittance(context.Background(), "t-2")
	if err != nil || rem.TraceNumber != "TRN-1" || rem.PayerName != "MEDICAID NY" || rem.PaidOn != "2027-02-20" || len(rem.Claims) != 1 {
		t.Fatalf("remittance = %+v, %v", rem, err)
	}
	claim := rem.Claims[0]
	if claim.PatientControlNumber != pcn1 || claim.PaidCents != 7500 || claim.Adjustments[0] != (clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "45", AmountCents: 1875}) ||
		len(claim.Lines) != 1 || claim.Lines[0].ControlNumber != "L1" || claim.Lines[0].PaidCents != 7500 || claim.Lines[0].Adjustments[0].AmountCents != 1875 || *claim.Lines[0].AllowedCents != 9375 ||
		claim.Lines[0].Adjustments[1] != (clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "119", AmountCents: 625}) || !slices.Equal(claim.Lines[0].RemarkCodes, []string{"N20"}) {
		t.Errorf("claim = %+v", claim)
	}
}

func TestStedi_ReadsWhoSentAnAcknowledgment(t *testing.T) {
	for sender, fromClearinghouse := range map[string]bool{`"entityIdentifierCode":"AY",`: true, `"entityIdentifierCode":"PR",`: false, "": false} {
		s, _ := stediServer(t, map[string]reply{ackRoute: {200, `{"transactions":[{"payers":[{` + sender + `"claimStatusTransactions":[{"claimStatusDetails":[
			{"patientClaimStatusDetails":[{"claims":[{"claimStatus":{"patientAccountNumber":"PCN1"}}]}]}]}]}]}]}`}})
		acks, err := s.RetrieveClaimAcknowledgment(context.Background(), "t-1")
		if err != nil || len(acks) != 1 || acks[0].PatientControlNumber != pcn1 || acks[0].FromClearinghouse != fromClearinghouse {
			t.Errorf("%s: acks = %+v, %v", sender, acks, err)
		}
	}
}

// receivedClaim is a claim whose own status only says it was received.
func receivedClaim(pcn, serviceLines string) string {
	return `{"claimStatus":{"patientAccountNumber":"` + pcn + `","informationClaimStatuses":[{"informationStatuses":[{"healthCareClaimStatusCategoryCode":"A1","statusCode":"20"}]}]},"serviceLines":[` + serviceLines + `]}`
}

func acknowledgmentReport(submission, provider string, claims ...string) reply {
	return reply{200, `{"transactions":[{"payers":[{"claimStatusTransactions":[{"providerClaimStatuses":[` + submission + `],"claimStatusDetails":[
		{"serviceProviderClaimStatuses":[` + provider + `],"patientClaimStatusDetails":[{"claims":[` + strings.Join(claims, ",") + `]}]}]}]}]}]}`}
}

func TestStedi_ARefusalAtAnyLevelOfAnAcknowledgmentRefusesTheClaim(t *testing.T) {
	const invalidNPI = `[{"healthCareClaimStatusCategoryCode":"A7","statusCode":"562","statusCodeValue":"Entity's NPI.","entityIdentifierCodeValue":"Billing Provider"}]`
	cases := map[string]struct {
		report reply
		want   clearinghouse.StatusMessage
	}{
		"the submission": {acknowledgmentReport(`{"providerStatuses":[{"healthCareClaimStatusCategoryCode":"A8","statusCode":"24","statusCodeValue":"Entity not approved."}]}`, "", receivedClaim("PCN1", "")),
			clearinghouse.StatusMessage{CategoryCode: "A8", StatusCode: "24", Message: "Entity not approved."}},
		"the billing provider": {acknowledgmentReport("", `{"serviceProviderStatuses":`+invalidNPI+`}`, receivedClaim("PCN1", "")),
			clearinghouse.StatusMessage{CategoryCode: "A7", StatusCode: "562", Message: "Billing Provider: Entity's NPI."}},
		"a service line": {acknowledgmentReport("", "", receivedClaim("PCN1", `{"serviceClaimStatuses":[{"statusMessage":"Procedure code is invalid","serviceStatuses":[{"healthCareClaimStatusCategoryCode":"A7","statusCode":"454"}]}]}`)),
			clearinghouse.StatusMessage{CategoryCode: "A7", StatusCode: "454", Message: "Procedure code is invalid"}},
	}
	for level, tc := range cases {
		t.Run(level, func(t *testing.T) {
			s, _ := stediServer(t, map[string]reply{ackRoute: tc.report})
			acks, err := s.RetrieveClaimAcknowledgment(context.Background(), "t-1")
			if err != nil || len(acks) != 1 || !acks[0].Rejected() || !slices.Contains(acks[0].Statuses, tc.want) {
				t.Errorf("acks = %+v, %v", acks, err)
			}
		})
	}
}

func TestStedi_AnAcknowledgmentOfSeveralClaimsAnswersEachOnItsOwn(t *testing.T) {
	refusedLine := `{"serviceClaimStatuses":[{"serviceStatuses":[{"healthCareClaimStatusCategoryCode":"A7","statusCode":"454"}]}]}`
	s, _ := stediServer(t, map[string]reply{ackRoute: acknowledgmentReport("", "", receivedClaim("PCN1", refusedLine), receivedClaim("PCN2", ""), receivedClaim("PCN2", ""))})
	acks, err := s.RetrieveClaimAcknowledgment(context.Background(), "t-1")
	if err != nil || len(acks) != 2 || !acks[0].Rejected() || acks[1].Rejected() || len(acks[1].Statuses) != 2 {
		t.Fatalf("acks = %+v, %v", acks, err)
	}
	if acks[0].Raw != nil || acks[1].Raw != nil {
		t.Error("a report about several claims was kept whole with one of them")
	}
}

func TestStedi_AnAmountThatIsNotANumberIsAnUnreadableResponse(t *testing.T) {
	s, _ := stediServer(t, map[string]reply{"GET /2024-04-01/change/medicalnetwork/reports/v2/t-2/835": {200, `{"transactions":[{"detailInfo":[{"paymentInfo":[{"claimPaymentInfo":{"claimPaymentAmount":"n/a"}}]}]}]}`}})
	if _, err := s.RetrieveRemittance(context.Background(), "t-2"); !clearinghouse.IsRetryable(err) {
		t.Errorf("err = %v, want unreadable", err)
	}
}

func TestStedi_AnEmptyAndANegativeAmountParse(t *testing.T) {
	s, _ := stediServer(t, map[string]reply{"GET /2024-04-01/change/medicalnetwork/reports/v2/t-3/835": {200, `{"transactions":[{"detailInfo":[{"paymentInfo":[
		{"claimPaymentInfo":{"claimPaymentAmount":null},"claimAdjustments":[{"adjustmentAmount1":""}]},
		{"claimPaymentInfo":{"claimPaymentAmount":"-5.25"}}]}]}]}`}})
	rem, err := s.RetrieveRemittance(context.Background(), "t-3")
	if err != nil || len(rem.Claims) != 2 || rem.Claims[0].PaidCents != 0 || rem.Claims[1].PaidCents != -525 {
		t.Errorf("remittance = %+v, %v", rem, err)
	}
}

func TestStedi_EveryReadFailsAsAnErrorWhenStediDoes(t *testing.T) {
	s, _ := stediServer(t, map[string]reply{
		enrollmentRoute:  {503, ``},
		claimStatusRoute: {503, ``},
		ackRoute:         {503, ``},
		remitRoute:       {503, ``},
	})
	ctx := context.Background()
	_, e1 := s.RetrieveEnrollment(ctx, enr1)
	_, e2 := s.CheckClaimStatus(ctx, clearinghouse.ClaimStatusRequest{})
	_, e3 := s.RetrieveClaimAcknowledgment(ctx, "t-1")
	_, e4 := s.RetrieveRemittance(ctx, "t-1")
	for i, err := range []error{e1, e2, e3, e4} {
		if !clearinghouse.IsRetryable(err) {
			t.Errorf("call %d: err = %v, want a retryable unavailable error", i, err)
		}
	}
}

func TestStedi_ARequestItCannotBuildIsRefusedNotSent(t *testing.T) {
	s := clearinghouse.NewStedi("k", nil)
	s.Healthcare = "http://bad host"
	_, err := s.CheckEligibility(context.Background(), clearinghouse.EligibilityRequest{})
	var e *clearinghouse.Error
	if !errors.As(err, &e) || e.Kind != clearinghouse.Refused {
		t.Errorf("err = %v, want refused", err)
	}
}

func TestStedi_VerifiesAWebhookAsEveryAdapterDoes(t *testing.T) {
	body := enrollmentActivated
	if _, err := clearinghouse.NewStedi("k", nil).VerifyWebhook(signed(t, body), []byte(body), secret, deliveredAt); err != nil {
		t.Errorf("err = %v", err)
	}
}
