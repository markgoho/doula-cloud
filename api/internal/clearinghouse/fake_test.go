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

	created, err := f.CreateEnrollment(ctx, clearinghouse.EnrollmentRequest{PayerID: payerID, Transactions: []string{clearinghouse.TransactionClaims}})
	if err != nil || created.Status != clearinghouse.EnrollmentClearinghouseAction || created.ProviderID == "" {
		t.Fatalf("created = %+v, %v", created, err)
	}
	again, err := f.CreateEnrollment(ctx, clearinghouse.EnrollmentRequest{ProviderID: prv1, PayerID: payerID})
	if err != nil || again.ProviderID != prv1 || again.ID == created.ID {
		t.Fatalf("again = %+v, %v, want the provider reused and a new id", again, err)
	}
	read, err := f.RetrieveEnrollment(ctx, created.ID)
	if err != nil || read.ID != created.ID || read.Status != created.Status {
		t.Fatalf("read = %+v, %v, want what was created", read, err)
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

	doc, err := f.UploadEnrollmentDocument(ctx, clearinghouse.EnrollmentDocument{EnrollmentID: created.ID, TaskID: "t", Name: "form.pdf", PDF: []byte("%PDF")})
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
		clearinghouse.MethodCreateEnrollment, clearinghouse.MethodCreateEnrollment, clearinghouse.MethodRetrieveEnrollment, clearinghouse.MethodRetrieveEnrollment,
		clearinghouse.MethodSubmitClaim, clearinghouse.MethodSubmitClaim, clearinghouse.MethodUploadEnrollmentDocument,
		clearinghouse.MethodCheckClaimStatus, clearinghouse.MethodRetrieveClaimAcknowledgment, clearinghouse.MethodRetrieveRemittance,
	}
	if !slices.Equal(methods, want) {
		t.Errorf("call log = %v, want %v", methods, want)
	}
}

func TestFake_ListsOnlyWhatItCreatedForTheProviderAndPayersAskedAbout(t *testing.T) {
	ctx := context.Background()
	f := clearinghouse.NewFake()
	mine := clearinghouse.Provider{NPI: "1", TaxID: "2"}
	create := func(p clearinghouse.Provider, payer string) string {
		e, err := f.CreateEnrollment(ctx, clearinghouse.EnrollmentRequest{Provider: p, PayerID: payer, Transactions: []string{clearinghouse.TransactionClaims}})
		if err != nil {
			t.Fatal(err)
		}
		return e.ID
	}
	first := create(mine, payerID)
	create(mine, "87726")
	create(clearinghouse.Provider{NPI: "1", TaxID: "3"}, payerID)
	create(clearinghouse.Provider{NPI: "9", TaxID: "2"}, payerID)
	second := create(mine, payerID)

	got, err := f.ListEnrollments(ctx, clearinghouse.EnrollmentQuery{ProviderNPI: "1", ProviderTaxID: "2", PayerIDs: []string{payerID}})

	if err != nil || len(got) != 2 || got[0].ID != first || got[1].ID != second || got[0].PayerID != payerID ||
		!slices.Equal(got[0].Transactions, []string{clearinghouse.TransactionClaims}) {
		t.Fatalf("got = %+v, %v, want %s then %s", got, err, first, second)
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
	_, err = c.ListEnrollments(ctx, clearinghouse.EnrollmentQuery{})
	errs = append(errs, err)
	_, err = c.RetrieveEnrollment(ctx, "")
	errs = append(errs, err)
	_, err = c.UploadEnrollmentDocument(ctx, clearinghouse.EnrollmentDocument{})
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
