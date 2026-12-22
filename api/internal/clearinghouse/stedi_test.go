package clearinghouse_test

import (
	"context"
	"encoding/json/v2"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/clearinghouse"
)

const (
	diagnosisZ322 = "Z32.2"
	billingName   = "Elephantine Doulas"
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
	s := clearinghouse.NewStedi("k", &http.Client{Timeout: 20 * time.Millisecond})
	s.Healthcare = slow.URL
	if _, err := s.CheckEligibility(context.Background(), clearinghouse.EligibilityRequest{}); !clearinghouse.IsRetryable(err) || !strings.Contains(err.Error(), "timeout") {
		t.Errorf("slow: err = %v, want a timeout", err)
	}
	s.Healthcare = "http://127.0.0.1:1"
	s.HTTP = &http.Client{Timeout: time.Second}
	if _, err := s.CheckEligibility(context.Background(), clearinghouse.EligibilityRequest{}); !strings.Contains(err.Error(), "unavailable") {
		t.Errorf("refused: err = %v, want unavailable", err)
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

func TestStedi_CreatesAnEnrollmentRegisteringTheProviderOnlyWhenNoneIsGiven(t *testing.T) {
	s, log := stediServer(t, map[string]reply{
		"POST /2024-09-01/providers": {200, `{"id":"prv-1"}`},
		enrollmentsRoute:             {200, `{"id":"enr-1"}`},
	})
	req := clearinghouse.EnrollmentRequest{
		Provider: clearinghouse.Provider{Name: "Maya Doula LLC", NPI: "1999999984", TaxID: taxID, Contact: clearinghouse.Contact{FirstName: "Maya", Email: "maya@example.org",
			Address: clearinghouse.Address{Line1: mainSt, City: city, State: "NY", PostalCode: "14604"}}},
		PayerID: payerID, Transactions: []string{clearinghouse.TransactionClaims, clearinghouse.TransactionRemittance},
		RequestedEffective: "2027-01-01", UserEmail: "maya@example.org",
	}
	got, err := s.CreateEnrollment(context.Background(), req)
	if err != nil || got.ID != enr1 || got.ProviderID != prv1 || got.Status != clearinghouse.EnrollmentClearinghouseAction {
		t.Fatalf("got = %+v, %v", got, err)
	}
	if len(*log) != 2 {
		t.Fatalf("calls = %d, want provider then enrollment", len(*log))
	}
	body := (*log)[1].body
	txs, _ := body["transactions"].(map[string]any)
	if _, ok := txs["professionalClaimSubmission"]; !ok || len(txs) != 2 || body["requestedEffectiveDate"] != "20270101" {
		t.Errorf("enrollment body = %v", body)
	}
	for field, want := range map[string]string{"streetAddress1": mainSt, "city": city, "state": "NY", "zipCode": "14604"} {
		if got := dig(body, "primaryContact", field); got != want {
			t.Errorf("primaryContact.%s = %v, want %q: Stedi requires the address", field, got, want)
		}
	}

	req.ProviderID = "prv-9"
	*log = nil
	if _, err := s.CreateEnrollment(context.Background(), req); err != nil || len(*log) != 1 {
		t.Errorf("with a provider: err %v, calls %d, want one call", err, len(*log))
	}
}

func TestStedi_ACreateEnrollmentFailureAtEitherStepIsReturned(t *testing.T) {
	s, _ := stediServer(t, map[string]reply{"POST /2024-09-01/providers": {500, ``}, "POST /2024-09-01/enrollments": {400, ``}})
	if _, err := s.CreateEnrollment(context.Background(), clearinghouse.EnrollmentRequest{}); !clearinghouse.IsRetryable(err) {
		t.Errorf("provider step: %v, want retryable", err)
	}
	if _, err := s.CreateEnrollment(context.Background(), clearinghouse.EnrollmentRequest{ProviderID: "p"}); err == nil || clearinghouse.IsRetryable(err) {
		t.Errorf("enrollment step: %v, want a permanent refusal", err)
	}
}

func TestStedi_ReadsAnEnrollmentWithItsTasks(t *testing.T) {
	s, _ := stediServer(t, map[string]reply{"GET /2024-09-01/enrollments/enr-1": {200, `{
		"id":"enr-1","status":"PROVIDER_ACTION_REQUIRED","reason":"Sign the form","provider":{"id":"prv-1"},"payer":{"stediPayerId":"VNVDR","submittedPayerIdOrAlias":"MCDNY"},
		"transactions":{"professionalClaimSubmission":{"enroll":true},"claimPayment":{"enroll":true},"claimStatus":{"enroll":false}},
		"tasks":[
		  {"id":"t1","responsibleParty":"PROVIDER","isComplete":false,"definition":{"manualTask":{"instructions":"Sign and upload","fields":[{"key":"signed","fieldType":"DOCUMENT"},{"key":"note","fieldType":"TEXT"}],"links":[{"url":"https://example.test/form.pdf"}]}}},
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
	if len(got.Tasks) != 2 {
		t.Fatalf("tasks = %+v", got.Tasks)
	}
	first, second := got.Tasks[0], got.Tasks[1]
	if first.ResponsibleParty != clearinghouse.TaskForProvider || first.FormDownloadURL != "https://example.test/form.pdf" || first.Instructions != "Sign and upload" ||
		len(first.Fields) != 2 || first.Fields[0].Type != clearinghouse.FieldDocument || first.Fields[1].Type != clearinghouse.FieldText {
		t.Errorf("first task = %+v", first)
	}
	if second.ResponsibleParty != clearinghouse.TaskForClearinghouse || !second.Complete {
		t.Errorf("second task = %+v", second)
	}
}

func TestStedi_ListsAProvidersEnrollmentsWithAPayerAcrossEveryPage(t *testing.T) {
	s, log := stediServer(t, map[string]reply{
		enrollmentListRoute: {200, `{"items":[
			{"id":"enr-1","status":"SUBMITTED","provider":{"id":"prv-1"},"payer":{"stediPayerId":"VNVDR","submittedPayerIdOrAlias":"MCDNY"},"transactions":{"claimPayment":{"enroll":true}}},
			{"id":"enr-2","status":"SOMETHING_NEW","provider":{"id":"prv-1"},"payer":{"stediPayerId":"KMQTZ","submittedPayerIdOrAlias":"87726"},"transactions":{"claimPayment":{"enroll":true}}}],
			"nextPageToken":"p2"}`},
		enrollmentListRoute + "?pageToken=p2": {200, `{"items":[
			{"id":"enr-3","status":"LIVE","provider":{"id":"prv-1"},"payer":{"stediPayerId":"MCDNY"},"transactions":{"claimStatus":{"enroll":true}}}]}`},
	})

	got, err := s.ListEnrollments(context.Background(), clearinghouse.EnrollmentQuery{ProviderNPI: "1999999984", ProviderTaxID: taxID, PayerIDs: []string{payerID}})

	if err != nil || len(got) != 2 {
		t.Fatalf("got = %+v, %v, want the two with this payer", got, err)
	}
	if got[0].ID != enr1 || got[0].Status != clearinghouse.EnrollmentClearinghouseAction || got[0].ProviderID != prv1 || got[0].PayerID != payerID ||
		!slices.Equal(got[0].Transactions, []string{clearinghouse.TransactionRemittance}) {
		t.Errorf("first = %+v", got[0])
	}
	if got[1].ID != "enr-3" || got[1].Status != clearinghouse.EnrollmentLive || got[1].PayerID != payerID {
		t.Errorf("second = %+v", got[1])
	}
	sent := (*log)[0].query
	if sent.Get("providerNpis") != "1999999984" || sent.Get("providerTaxIds") != "123456789" || sent.Get("sortBy") != "createdAt:asc" || sent.Has("payerIds") {
		t.Errorf("query = %v, want the provider's NPI and bare EIN, oldest first, and no payerIds", sent)
	}
}

func TestStedi_AListItCannotReadInFullIsAnErrorNotAShorterList(t *testing.T) {
	for name, second := range map[string]reply{
		"a page that fails":         {503, ``},
		"a status it does not know": {200, `{"items":[{"id":"enr-2","status":"SOMETHING_NEW","payer":{"submittedPayerIdOrAlias":"MCDNY"}}]}`},
	} {
		s, _ := stediServer(t, map[string]reply{
			enrollmentListRoute:                   {200, `{"items":[{"id":"enr-1","status":"LIVE","payer":{"submittedPayerIdOrAlias":"MCDNY"}}],"nextPageToken":"p2"}`},
			enrollmentListRoute + "?pageToken=p2": second,
		})
		got, err := s.ListEnrollments(context.Background(), clearinghouse.EnrollmentQuery{PayerIDs: []string{payerID}})
		if got != nil || !clearinghouse.IsRetryable(err) {
			t.Errorf("%s: got %+v, %v, want only a retryable error", name, got, err)
		}
	}
}

func TestStedi_UploadsASignedPDFThenClosesTheTask(t *testing.T) {
	var put string
	var putType string
	upload := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		put, putType = string(b), r.Header.Get("Content-Type")
		if r.Header.Get("Authorization") != "" {
			t.Error("the presigned upload carries the API key")
		}
	}))
	t.Cleanup(upload.Close)
	s, log := stediServer(t, map[string]reply{
		"POST /2024-09-01/enrollments/enr-1/documents": {200, `{"uploadUrl":"` + upload.URL + `/put","documentId":"doc-1"}`},
		"POST /2024-09-01/tasks/t1":                    {200, `{}`},
	})
	got, err := s.UploadEnrollmentDocument(context.Background(), clearinghouse.EnrollmentDocument{EnrollmentID: enr1, TaskID: "t1", Name: "signed.pdf", PDF: []byte("%PDF-1.7")})
	if err != nil || got.DocumentID != "doc-1" {
		t.Fatalf("got = %+v, %v", got, err)
	}
	if put != "%PDF-1.7" || putType != "application/pdf" {
		t.Errorf("put = %q as %q", put, putType)
	}
	if len(*log) != 2 || (*log)[1].body["completed"] != true {
		t.Errorf("calls = %+v, want the slot then the task completed", *log)
	}
}

func TestStedi_AnUploadThatFailsAtAnyStepIsReturned(t *testing.T) {
	failingPut := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusForbidden) }))
	t.Cleanup(failingPut.Close)
	for name, replies := range map[string]map[string]reply{
		"the slot":    {slotRoute: {500, ``}},
		"a bad URL":   {slotRoute: {200, `{"uploadUrl":"::","documentId":"d"}`}},
		"the put":     {slotRoute: {200, `{"uploadUrl":"` + failingPut.URL + `","documentId":"d"}`}},
		"the task":    {slotRoute: {200, `{"uploadUrl":"` + failingPut.URL + `","documentId":"d"}`}},
		"no put host": {slotRoute: {200, `{"uploadUrl":"http://127.0.0.1:1/x","documentId":"d"}`}},
	} {
		if name == "the task" {
			okPut := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
			t.Cleanup(okPut.Close)
			replies["POST /2024-09-01/enrollments/e/documents"] = reply{200, `{"uploadUrl":"` + okPut.URL + `","documentId":"d"}`}
			replies["POST /2024-09-01/tasks/t"] = reply{422, ``}
		}
		s, _ := stediServer(t, replies)
		if _, err := s.UploadEnrollmentDocument(context.Background(), clearinghouse.EnrollmentDocument{EnrollmentID: "e", TaskID: "t"}); err == nil {
			t.Errorf("%s: want an error", name)
		}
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
			ControlNumber: "L1", ProcedureCode: "T1032", Modifiers: []string{"U1"}, Units: 1, ChargeCents: 9375, ServiceDate: "2027-02-01",
			PlaceOfService: "12", RenderingNPI: "1234567893", RenderingName: "Maya Okonkwo", Diagnoses: []string{diagnosisZ322},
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
		"serviceLines.0.renderingProvider.name.person.firstName": "Maya",
		"serviceLines.0.renderingProvider.name.person.lastName":  "Okonkwo",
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
			  "serviceLines":[{"lineItemControlNumber":"L1","lineItemProviderPaymentAmount":"75.00","serviceAdjustments":[{"claimAdjustmentGroupCode":"CO","adjustmentReasonCode1":"45","adjustmentAmount1":18.75}],"healthCareCheckRemarkCodes":[{"remarkCode":"N20"}]}]}]}]}]}`},
	})
	ack, err := s.RetrieveClaimAcknowledgment(context.Background(), "t-1")
	if err != nil || ack.PatientControlNumber != pcn1 || ack.PayerClaimNumber != icn9 ||
		len(ack.Statuses) != 1 || ack.Statuses[0] != (clearinghouse.StatusMessage{CategoryCode: "A2", StatusCode: "20", Message: "Accepted for processing"}) {
		t.Errorf("ack = %+v, %v", ack, err)
	}
	rem, err := s.RetrieveRemittance(context.Background(), "t-2")
	if err != nil || rem.TraceNumber != "TRN-1" || rem.PayerName != "MEDICAID NY" || rem.PaidOn != "2027-02-20" || len(rem.Claims) != 1 {
		t.Fatalf("remittance = %+v, %v", rem, err)
	}
	claim := rem.Claims[0]
	if claim.PatientControlNumber != pcn1 || claim.PaidCents != 7500 || claim.Adjustments[0] != (clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "45", AmountCents: 1875}) ||
		len(claim.Lines) != 1 || claim.Lines[0].ControlNumber != "L1" || claim.Lines[0].PaidCents != 7500 || claim.Lines[0].Adjustments[0].AmountCents != 1875 || !slices.Equal(claim.Lines[0].RemarkCodes, []string{"N20"}) {
		t.Errorf("claim = %+v", claim)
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
