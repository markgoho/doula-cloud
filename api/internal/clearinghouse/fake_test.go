package clearinghouse_test

import (
	"context"
	"errors"
	"net/http"
	"reflect"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/clearinghouse"
)

func TestFake_AnswersFromWhatATestScriptedInOrderThenFromItsDefaults(t *testing.T) {
	ctx := context.Background()
	f := clearinghouse.NewFake()
	clearinghouse.Script(f, clearinghouse.MethodCheckEligibility, clearinghouse.EligibilityResult{
		Rejections: []clearinghouse.Rejection{{Code: "75", Description: "Subscriber not found"}},
	}, nil)
	f.Fail(clearinghouse.MethodCheckEligibility, &clearinghouse.Error{Kind: clearinghouse.Timeout, Message: "slow"})

	req := clearinghouse.EligibilityRequest{PayerID: payerID, MemberID: memberID, Name: clearinghouse.Person{FirstName: firstName, LastName: lastName}, DateOfBirth: dob}
	first, err := f.CheckEligibility(ctx, req)
	if err != nil || len(first.Rejections) != 1 {
		t.Fatalf("first = %+v, %v, want the scripted rejection", first, err)
	}
	if _, err := f.CheckEligibility(ctx, req); !clearinghouse.IsRetryable(err) {
		t.Fatalf("second err = %v, want the scripted retryable timeout", err)
	}
	third, err := f.CheckEligibility(ctx, req)
	if err != nil || len(third.Plans) != 1 || !third.Plans[0].Active || third.Name != req.Name {
		t.Fatalf("third = %+v, %v, want the default active plan with the subscriber's name", third, err)
	}
	if got := f.Calls(clearinghouse.MethodCheckEligibility); len(got) != 3 || got[0].Arg != req {
		t.Errorf("calls = %+v, want all three with their request", got)
	}
}

func TestFake_RefusesAScriptedAnswerOfTheWrongType(t *testing.T) {
	f := clearinghouse.NewFake()
	clearinghouse.Script(f, clearinghouse.MethodSubmitClaim, "not a receipt", nil)
	if _, err := f.SubmitClaim(context.Background(), clearinghouse.ClaimSubmission{}); err == nil {
		t.Fatal("want an error for a script of the wrong type")
	}
}

func TestFake_KeepsAnEnrollmentItCreatedAndAnswersARepeatedClaimTheSame(t *testing.T) {
	ctx := context.Background()
	f := clearinghouse.NewFake()

	created, err := f.CreateEnrollment(ctx, clearinghouse.EnrollmentRequest{ProviderID: prv1, PayerID: payerID, Transactions: []string{clearinghouse.TransactionClaims}})
	if err != nil || created.Status != clearinghouse.EnrollmentDraft || created.ProviderID != prv1 {
		t.Fatalf("created = %+v, %v, want a draft for the provider", created, err)
	}
	read, err := f.RetrieveEnrollment(ctx, created.ID)
	if err != nil || read.ID != created.ID || read.Status != created.Status {
		t.Fatalf("read = %+v, %v, want what was created", read, err)
	}
	sent, err := f.SubmitEnrollment(ctx, clearinghouse.EnrollmentSubmission{EnrollmentID: created.ID})
	if err != nil || sent.ID != created.ID || sent.Status != clearinghouse.EnrollmentClearinghouseAction {
		t.Fatalf("sent = %+v, %v, want the draft now being worked", sent, err)
	}
	if _, err := f.SubmitEnrollment(ctx, clearinghouse.EnrollmentSubmission{EnrollmentID: created.ID}); err == nil || clearinghouse.IsRetryable(err) {
		t.Fatalf("a second submission = %v, want it refused", err)
	}
	if unknown, _ := f.RetrieveEnrollment(ctx, "nope"); unknown.Status != clearinghouse.EnrollmentDraft {
		t.Errorf("unknown = %+v, want a draft", unknown)
	}

	claim := clearinghouse.ClaimSubmission{IdempotencyKey: "PCN123"}
	a, _ := f.SubmitClaim(ctx, claim)
	b, _ := f.SubmitClaim(ctx, claim)
	if !reflect.DeepEqual(a, b) || !a.Accepted {
		t.Errorf("receipts = %+v and %+v, want one accepted receipt for one key", a, b)
	}

	if closed, err := f.CompleteEnrollmentTask(ctx, clearinghouse.TaskCompletion{EnrollmentID: created.ID, TaskID: "t"}); err != nil || closed.DocumentID != "" {
		t.Fatalf("closed = %+v, %v, want no document", closed, err)
	}
	if form, err := f.DownloadEnrollmentDocument(ctx, "doc"); err != nil || http.DetectContentType(form) != "application/pdf" {
		t.Fatalf("form = %q, %v, want a PDF", form, err)
	}
	doc, err := f.CompleteEnrollmentTask(ctx, clearinghouse.TaskCompletion{EnrollmentID: created.ID, TaskID: "t", Document: &clearinghouse.TaskDocument{Name: "form.pdf", PDF: []byte("%PDF")}})
	if err != nil || doc.DocumentID == "" {
		t.Fatalf("doc = %+v, %v", doc, err)
	}
	if _, err := f.CheckClaimStatus(ctx, clearinghouse.ClaimStatusRequest{}); err != nil {
		t.Fatal(err)
	}
	if _, err := f.RetrieveClaimAcknowledgment(ctx, "t-1"); err != nil {
		t.Fatal(err)
	}
	if _, err := f.RetrieveRemittance(ctx, "t-2"); err != nil {
		t.Fatal(err)
	}
	methods := make([]string, 0)
	for _, c := range f.CallLog() {
		methods = append(methods, c.Method)
	}
	want := []string{
		clearinghouse.MethodCreateEnrollment, clearinghouse.MethodRetrieveEnrollment, clearinghouse.MethodSubmitEnrollment, clearinghouse.MethodSubmitEnrollment, clearinghouse.MethodRetrieveEnrollment,
		clearinghouse.MethodSubmitClaim, clearinghouse.MethodSubmitClaim, clearinghouse.MethodCompleteEnrollmentTask, clearinghouse.MethodDownloadEnrollmentDocument, clearinghouse.MethodCompleteEnrollmentTask,
		clearinghouse.MethodCheckClaimStatus, clearinghouse.MethodRetrieveClaimAcknowledgment, clearinghouse.MethodRetrieveRemittance,
	}
	if !slices.Equal(methods, want) {
		t.Errorf("call log = %v, want %v", methods, want)
	}
}

func TestFake_KeepsOneProviderForAnNPIAndTaxIDWithThePracticeThatRegisteredIt(t *testing.T) {
	ctx := context.Background()
	f := clearinghouse.NewFake()
	query := clearinghouse.ProviderQuery{NPI: testNPI, TaxID: taxID}
	registration := clearinghouse.ProviderRegistration{PracticeID: practice1, Provider: clearinghouse.Provider{NPI: testNPI, TaxID: taxID}}
	if none, err := f.FindProvider(ctx, query); err != nil || none.ID != "" {
		t.Fatalf("before = %+v, %v, want none", none, err)
	}

	registered, err := f.RegisterProvider(ctx, registration)
	if err != nil || registered.ID == "" || registered.PracticeID != practice1 {
		t.Fatalf("registered = %+v, %v", registered, err)
	}

	if found, err := f.FindProvider(ctx, query); err != nil || found != registered {
		t.Errorf("found = %+v, %v, want %+v", found, err, registered)
	}
	if _, err := f.RegisterProvider(ctx, registration); err == nil || clearinghouse.IsRetryable(err) {
		t.Errorf("a second registration = %v, want it refused", err)
	}
}

func TestFake_VerifiesAWebhookAsTheRealClientDoes(t *testing.T) {
	body := enrollmentActivated
	if _, err := clearinghouse.NewFake().VerifyWebhook(signed(t, body), []byte(body), secret, deliveredAt); err != nil {
		t.Errorf("a signed delivery: %v", err)
	}
	if _, err := clearinghouse.NewFake().VerifyWebhook(http.Header{}, []byte(body), secret, deliveredAt); !errors.Is(err, clearinghouse.ErrBadSignature) {
		t.Errorf("an unsigned delivery: %v, want ErrBadSignature", err)
	}
}

func TestError_ReportsWhatToDoAboutIt(t *testing.T) {
	for _, c := range []struct {
		err       *clearinghouse.Error
		retryable bool
		text      string
	}{
		{&clearinghouse.Error{Kind: clearinghouse.Unavailable, Status: 503, Message: "down"}, true, "clearinghouse: unavailable (HTTP 503): down"},
		{&clearinghouse.Error{Kind: clearinghouse.Timeout, Message: "slow"}, true, "clearinghouse: timeout: slow"},
		{&clearinghouse.Error{Kind: clearinghouse.InFlight}, true, "clearinghouse: in_flight: "},
		{&clearinghouse.Error{Kind: clearinghouse.Refused}, false, "clearinghouse: refused: "},
		{&clearinghouse.Error{Kind: clearinghouse.NotConfigured}, false, "clearinghouse: not_configured: "},
	} {
		if got := clearinghouse.IsRetryable(c.err); got != c.retryable || c.err.Error() != c.text {
			t.Errorf("%v: retryable %v, text %q; want %v, %q", c.err.Kind, got, c.err.Error(), c.retryable, c.text)
		}
	}
	if clearinghouse.IsRetryable(errors.New("plain")) {
		t.Error("a plain error is not retryable")
	}
}

func TestLoad_RefusesWhatWouldReachTheWrongAccount(t *testing.T) {
	env := func(m map[string]string) func(string) string {
		return func(k string) string { return m[k] }
	}
	for _, c := range []struct {
		name    string
		getenv  func(string) string
		want    clearinghouse.Mode
		wantErr bool
	}{
		{"no key", env(nil), "", false},
		{"no key but a stray mode", env(map[string]string{modeVar: productionMode}), "", false},
		{"a test key", env(map[string]string{keyVar: "k", modeVar: "test"}), clearinghouse.Test, false},
		{"a production key on Cloud Run", env(map[string]string{keyVar: "k", modeVar: productionMode, "K_SERVICE": "doula-api"}), clearinghouse.Production, false},
		{"a key with no mode", env(map[string]string{keyVar: "k"}), "", true},
		{"a mode that is neither", env(map[string]string{keyVar: "k", modeVar: "live"}), "", true},
		{"a production key on a laptop", env(map[string]string{keyVar: "k", modeVar: productionMode}), "", true},
	} {
		t.Run(c.name, func(t *testing.T) {
			cfg, err := clearinghouse.Load(c.getenv)
			if (err != nil) != c.wantErr || cfg.Mode != c.want {
				t.Errorf("Load = %+v, %v; want mode %q, error %v", cfg, err, c.want, c.wantErr)
			}
		})
	}
}

func TestNewClient_NeverWiresAFakeThatAcceptsAnythingOnCloudRun(t *testing.T) {
	if _, ok := clearinghouse.NewClient(clearinghouse.Config{}, nil).(*clearinghouse.Fake); !ok {
		t.Error("no key locally: want the fake")
	}
	if _, ok := clearinghouse.NewClient(clearinghouse.Config{APIKey: "k", Mode: clearinghouse.Test}, nil).(*clearinghouse.Stedi); !ok {
		t.Error("a key: want the Stedi adapter")
	}
	onCloudRun := clearinghouse.NewClient(clearinghouse.Config{OnCloudRun: true}, nil)
	if _, ok := onCloudRun.(clearinghouse.Unconfigured); !ok {
		t.Fatalf("no key on Cloud Run: got %T, want Unconfigured", onCloudRun)
	}
}

func TestUnconfigured_FailsEveryCallAndVerifiesNothingWithoutASecret(t *testing.T) {
	ctx := context.Background()
	c := clearinghouse.Unconfigured{}
	var errs []error
	_, err := c.CheckEligibility(ctx, clearinghouse.EligibilityRequest{})
	errs = append(errs, err)
	_, err = c.CreateEnrollment(ctx, clearinghouse.EnrollmentRequest{})
	errs = append(errs, err)
	_, err = c.SubmitEnrollment(ctx, clearinghouse.EnrollmentSubmission{})
	errs = append(errs, err)
	_, err = c.FindProvider(ctx, clearinghouse.ProviderQuery{})
	errs = append(errs, err)
	_, err = c.RegisterProvider(ctx, clearinghouse.ProviderRegistration{})
	errs = append(errs, err)
	_, err = c.RetrieveEnrollment(ctx, "")
	errs = append(errs, err)
	_, err = c.CompleteEnrollmentTask(ctx, clearinghouse.TaskCompletion{})
	errs = append(errs, err)
	_, err = c.DownloadEnrollmentDocument(ctx, "")
	errs = append(errs, err)
	_, err = c.SubmitClaim(ctx, clearinghouse.ClaimSubmission{})
	errs = append(errs, err)
	_, err = c.CheckClaimStatus(ctx, clearinghouse.ClaimStatusRequest{})
	errs = append(errs, err)
	_, err = c.RetrieveClaimAcknowledgment(ctx, "")
	errs = append(errs, err)
	_, err = c.RetrieveRemittance(ctx, "")
	errs = append(errs, err)
	for i, err := range errs {
		var e *clearinghouse.Error
		if !errors.As(err, &e) || e.Kind != clearinghouse.NotConfigured || clearinghouse.IsRetryable(err) {
			t.Errorf("call %d: %v, want a permanent NotConfigured error", i, err)
		}
	}
	if _, err := c.VerifyWebhook(http.Header{}, nil, "", time.Time{}); !errors.Is(err, clearinghouse.ErrNoSecret) {
		t.Errorf("verify = %v, want ErrNoSecret", err)
	}
}
