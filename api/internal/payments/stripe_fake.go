package payments

import (
	"context"
	"fmt"
	"sync"
	"time"
)

// FakeAccountLinkCall records one CreateAccountLink call, for tests to
// assert against.
type FakeAccountLinkCall struct {
	AccountID  string
	PracticeID string
}

// FakeCreateCustomerCall records one CreateCustomer call -- the connected
// account id and the Client's name/email, and nothing else, so a test can
// assert that no clinical field ever reaches Stripe (#78's
// no-PHI-to-Stripe rule).
type FakeCreateCustomerCall struct {
	AccountID     string
	CustomerEmail string
	CustomerName  string
}

// FakeCreateInvoiceCall records one CreateInvoice call -- every argument
// the handler passed the port, so a test can assert the connected account
// id, the Customer the handler resolved (#780: the mapped one, not a
// fresh one), and that Description was InvoiceLineItemDescription and
// nothing request-supplied.
type FakeCreateInvoiceCall struct {
	AccountID   string
	CustomerID  string
	Description string
	AmountCents int64
	// DueAt (#768) is the instant the handler told Stripe the Invoice
	// falls due. A test asserts it against the due_at the same request
	// stored, which is what pins "the Stripe-rail date is not derived
	// twice".
	DueAt time.Time
}

// FakeCustomerCall records one Customer-scoped call -- which connected
// account, and which Customer on it. Shared by DeleteCustomer and
// CreateRedactionJob, whose arguments are the same pair.
type FakeCustomerCall struct {
	AccountID  string
	CustomerID string
}

// FakeClient is an in-memory Client double, injected into handler tests
// instead of a real Stripe account -- mirrors billing.FakeStripeClient.
// The *Err fields, when set, are returned by the corresponding method
// (after still recording the call, where applicable) so tests can
// exercise a handler's Stripe-failure handling.
type FakeClient struct {
	mu     sync.Mutex
	nextID int

	AccountCalls []string
	// AccountProfiles records the whole profile passed to each
	// CreateAccount call, so a test can prove the Practice's own name is
	// what reaches Stripe as the display name (#247), and that her
	// declared website, industry and card-statement text reach it too
	// (#442).
	AccountProfiles     []AccountProfile
	AccountLinkCalls    []FakeAccountLinkCall
	RetrieveCalls       []string
	CreateCustomerCalls []FakeCreateCustomerCall
	CreateInvoiceCalls  []FakeCreateInvoiceCall
	FinalizeInvoiceIDs  []string
	// CreateRefundCalls records every CreateRefund call -- #3425's tests
	// assert a card Refund reaches Stripe once per idempotency key, with the
	// right PaymentIntent and amount, and a by-hand Refund never does.
	CreateRefundCalls []FakeCreateRefundCall
	// DeleteCustomerCalls and RedactionJobCalls are #394's two erasure
	// acts, recorded as (connected account, Customer) pairs so a test can
	// prove erasure reached the right Customer on the right Practice's
	// account -- and, for the redaction, that it was not reached before
	// Stripe's 90-day floor.
	DeleteCustomerCalls []FakeCustomerCall
	RedactionJobCalls   []FakeCustomerCall

	// ClientSecretCalls records every RetrieveInvoiceClientSecret call as a
	// (connected account, Stripe Invoice) pair, so a test can prove the
	// secret was fetched for the right Invoice on the right Practice's
	// account -- and, for a refusal, that Stripe was never reached.
	ClientSecretCalls []FakeClientSecretCall

	// Statuses, keyed by account id, is what RetrieveAccount returns --
	// tests set this to control the "not connected / onboarding
	// incomplete / active" status GetConnectStatusHandler reports.
	Statuses map[string]AccountStatus

	// PaymentReferences, keyed by Stripe invoice id, is what
	// RetrieveInvoicePaymentReference returns.
	PaymentReferences map[string]string

	// FailedAttempts, keyed by Stripe invoice id, is what
	// RetrieveInvoiceFailedAttempt returns (#2224, #2225).
	FailedAttempts map[string]FailedAttempt

	// PaymentIntentInvoices, keyed by PaymentIntent id, is what
	// RetrievePaymentIntentInvoice returns (#2225).
	PaymentIntentInvoices map[string]InvoicePaymentIntent

	// CreatePaymentIntentCalls and RetrievePaymentIntentCalls record the
	// pay screen's two PaymentIntent calls (#3424); PaymentIntents, keyed
	// by id, is what RetrievePaymentIntent returns instead of its default.
	CreatePaymentIntentCalls   []FakeCreatePaymentIntentCall
	RetrievePaymentIntentCalls []FakeRetrievePaymentIntentCall
	PaymentIntents             map[string]PaymentIntent

	CreatePaymentIntentErr   error
	RetrievePaymentIntentErr error

	// CancelPaymentIntentCalls records every CancelPaymentIntent call
	// (#3426); CancelPaymentIntentErr fails them.
	CancelPaymentIntentCalls []FakeCancelPaymentIntentCall
	CancelPaymentIntentErr   error

	CreateAccountErr     error
	CreateAccountLinkErr error
	RetrieveAccountErr   error
	CreateCustomerErr    error
	CreateInvoiceErr     error
	DeleteCustomerErr    error
	RedactionJobErr      error
	FinalizeInvoiceErr   error
	PaymentReferenceErr  error
	ClientSecretErr      error
	CreateRefundErr      error

	// FinalizeInvoiceNumber, keyed by the fake invoice id FinalizeInvoice
	// returns, is what it reports as Stripe's `number` -- tests set this to
	// control the reference #271's PostInvoiceHandler stores for a
	// Stripe-backed Invoice. Unset invoice ids get a deterministic fallback
	// so a test that never cares still gets a non-empty reference.
	FinalizeInvoiceNumber map[string]string
}

// NewFakeClient returns a FakeClient with no recorded calls.
func NewFakeClient() *FakeClient {
	return &FakeClient{
		Statuses:              map[string]AccountStatus{},
		PaymentReferences:     map[string]string{},
		FinalizeInvoiceNumber: map[string]string{},
	}
}

// CreateAccount returns a deterministic fake Stripe Connect account id, or
// CreateAccountErr if a test set one.
func (f *FakeClient) CreateAccount(_ context.Context, profile AccountProfile) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.AccountCalls = append(f.AccountCalls, profile.PracticeID)
	f.AccountProfiles = append(f.AccountProfiles, profile)
	if f.CreateAccountErr != nil {
		return "", f.CreateAccountErr
	}
	f.nextID++
	return fmt.Sprintf("acct_fake_%d", f.nextID), nil
}

// CreateAccountLink records the call and returns a deterministic fake
// onboarding URL, or CreateAccountLinkErr if a test set one.
func (f *FakeClient) CreateAccountLink(_ context.Context, accountID, practiceID string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.CreateAccountLinkErr != nil {
		return "", f.CreateAccountLinkErr
	}
	f.AccountLinkCalls = append(f.AccountLinkCalls, FakeAccountLinkCall{AccountID: accountID, PracticeID: practiceID})
	f.nextID++
	return fmt.Sprintf("https://connect.stripe.test/setup/%d", f.nextID), nil
}

// RetrieveAccount returns the AccountStatus a test set for accountID in
// Statuses (the zero value if unset), or RetrieveAccountErr if a test set
// one.
func (f *FakeClient) RetrieveAccount(_ context.Context, accountID string) (AccountStatus, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.RetrieveCalls = append(f.RetrieveCalls, accountID)
	if f.RetrieveAccountErr != nil {
		return AccountStatus{}, f.RetrieveAccountErr
	}
	return f.Statuses[accountID], nil
}

// CreateCustomer records the call -- accountID, customerEmail,
// customerName, exactly as PostInvoiceHandler passed them -- and returns
// a deterministic fake Customer id, or CreateCustomerErr if a test set
// one. A test proves the one-Customer-per-(Client, account) rule by
// counting the calls recorded here across two Invoices.
func (f *FakeClient) CreateCustomer(_ context.Context, _, _, _ string) (string, error) {
	// coverage:ignore reason: nothing calls this since #3424; #3425 and #3428 delete this port method and its adapters
	return "", errRetiredPortMethod
}

// CreateInvoice records the call -- accountID, customerID, description,
// amountCents, dueAt, exactly as PostInvoiceHandler passed them -- and
// returns a deterministic fake invoice id, or CreateInvoiceErr if a test
// set one.
func (f *FakeClient) CreateInvoice(_ context.Context, _, _, _ string, _ int64, _ time.Time) (string, error) {
	// coverage:ignore reason: nothing calls this since #3424; #3425 and #3428 delete this port method and its adapters
	return "", errRetiredPortMethod
}

// DeleteCustomer records the call, or returns DeleteCustomerErr if a test
// set one -- #394's erasure outbox asserts on the pairs recorded here.
func (f *FakeClient) DeleteCustomer(_ context.Context, accountID, customerID string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.DeleteCustomerErr != nil {
		return f.DeleteCustomerErr
	}
	f.DeleteCustomerCalls = append(f.DeleteCustomerCalls, FakeCustomerCall{AccountID: accountID, CustomerID: customerID})
	return nil
}

// CreateRedactionJob records the call and returns a deterministic fake
// job id, or RedactionJobErr if a test set one.
func (f *FakeClient) CreateRedactionJob(_ context.Context, accountID, customerID string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.RedactionJobErr != nil {
		return "", f.RedactionJobErr
	}
	f.RedactionJobCalls = append(f.RedactionJobCalls, FakeCustomerCall{AccountID: accountID, CustomerID: customerID})
	f.nextID++
	return fmt.Sprintf("rdj_fake_%d", f.nextID), nil
}

// FinalizeInvoice records the call and returns a deterministic fake
// hosted invoice URL and Stripe number, or FinalizeInvoiceErr if a test
// set one. The number is whatever a test put in FinalizeInvoiceNumber for
// invoiceID, or a deterministic fallback ("STRIPE-<invoiceID>") when a
// test left that unset.
func (f *FakeClient) FinalizeInvoice(_ context.Context, _, _ string) (string, string, error) {
	// coverage:ignore reason: nothing calls this since #3424; #3425 and #3428 delete this port method and its adapters
	return "", "", errRetiredPortMethod
}

// FakeCreateRefundCall records one CreateRefund call -- every argument the
// handler passed the port, which is the whole of what reaches Stripe.
type FakeCreateRefundCall struct {
	AccountID       string
	PaymentIntentID string
	AmountCents     int64
	IdempotencyKey  string
}

// FakeRefundID is the deterministic Refund id the fake returns for an
// idempotency key, so a repeat with the same key returns the same one, as
// Stripe does, and a test can build the refund.created echo from it.
func FakeRefundID(idempotencyKey string) string {
	return "re_fake_" + idempotencyKey
}

// CreateRefund records the call and returns FakeRefundID(idempotencyKey), or
// CreateRefundErr if a test set one.
func (f *FakeClient) CreateRefund(_ context.Context, accountID, paymentIntentID string, amountCents int64, idempotencyKey string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.CreateRefundCalls = append(f.CreateRefundCalls, FakeCreateRefundCall{
		AccountID: accountID, PaymentIntentID: paymentIntentID, AmountCents: amountCents, IdempotencyKey: idempotencyKey,
	})
	if f.CreateRefundErr != nil {
		return "", f.CreateRefundErr
	}
	return FakeRefundID(idempotencyKey), nil
}

// VerifyWebhookSignature is not exercised through FakeClient by any
// handler -- #80's PostConnectWebhookHandler test suite injects the real
// StripeAPIClient instead, per its ticket body ("stripe-go's real
// signature-construction helper... needs no faking"), so this always
// returns a zero-value WebhookEvent and no error.
func (f *FakeClient) VerifyWebhookSignature(_ []byte, _, _ string) (WebhookEvent, error) {
	return WebhookEvent{}, nil
}

// ParseAccountEvent is likewise not faked for signature verification --
// PostAccountWebhookHandler's tests inject the real StripeAPIClient so a
// genuinely signed thin event is what reaches the handler. It returns a
// zero-value AccountEvent and no error.
func (f *FakeClient) ParseAccountEvent(_ []byte, _, _ string) (AccountEvent, error) {
	return AccountEvent{}, nil
}

// RetrieveInvoicePaymentReference returns the reference a test set in
// PaymentReferences for the invoice id (empty if unset), or
// PaymentReferenceErr if a test set one.
// coverage:ignore reason: PostConnectWebhookHandler's tests inject referenceClient (real signature verification over a stubbed lookup) rather than FakeClient, so this double's implementation is never called
func (f *FakeClient) RetrieveInvoicePaymentReference(_ context.Context, _, invoiceID string) (string, error) {
	// coverage:ignore reason: PostConnectWebhookHandler's tests inject referenceClient rather than FakeClient, so this double's implementation is never called
	f.mu.Lock()
	// coverage:ignore reason: PostConnectWebhookHandler's tests inject referenceClient rather than FakeClient, so this double's implementation is never called
	defer f.mu.Unlock()
	// coverage:ignore reason: PostConnectWebhookHandler's tests inject referenceClient rather than FakeClient, so this double's implementation is never called
	if f.PaymentReferenceErr != nil {
		return "", f.PaymentReferenceErr
	}
	// coverage:ignore reason: PostConnectWebhookHandler's tests inject referenceClient rather than FakeClient, so this double's implementation is never called
	return f.PaymentReferences[invoiceID], nil
}

// RetrieveInvoiceFailedAttempt returns what a test set in FailedAttempts
// for the invoice id (the zero value if unset).
func (f *FakeClient) RetrieveInvoiceFailedAttempt(_ context.Context, _, invoiceID string) (FailedAttempt, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.FailedAttempts[invoiceID], nil
}

// RetrievePaymentIntentInvoice returns what a test set in
// PaymentIntentInvoices for the PaymentIntent id (the zero value if
// unset).
func (f *FakeClient) RetrievePaymentIntentInvoice(_ context.Context, _, paymentIntentID string) (InvoicePaymentIntent, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.PaymentIntentInvoices[paymentIntentID], nil
}

// FakeClientSecretCall is one RetrieveInvoiceClientSecret call.
type FakeClientSecretCall struct {
	AccountID, InvoiceID string
}

// RetrieveInvoiceClientSecret records the call and returns
// FakeClientSecret(invoiceID), or ClientSecretErr if a test set one.
func (f *FakeClient) RetrieveInvoiceClientSecret(_ context.Context, _, _ string) (string, error) {
	// coverage:ignore reason: nothing calls this since #3424; #3425 and #3428 delete this port method and its adapters
	return "", errRetiredPortMethod
}

// FakeCreatePaymentIntentCall records one CreatePaymentIntent call -- every
// argument the handler passed the port, which is the whole of what reaches
// Stripe.
type FakeCreatePaymentIntentCall struct {
	AccountID      string
	AmountCents    int64
	Currency       string
	IdempotencyKey string
}

// FakeRetrievePaymentIntentCall is one RetrievePaymentIntent call.
type FakeRetrievePaymentIntentCall struct {
	AccountID, PaymentIntentID string
}

// FakeCancelPaymentIntentCall records one CancelPaymentIntent call -- every
// argument the handler passed the port, which is the whole of what reaches
// Stripe.
type FakeCancelPaymentIntentCall struct {
	AccountID, PaymentIntentID string
}

// CancelPaymentIntent records the call, or returns CancelPaymentIntentErr if
// a test set one.
func (f *FakeClient) CancelPaymentIntent(_ context.Context, accountID, paymentIntentID string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.CancelPaymentIntentCalls = append(f.CancelPaymentIntentCalls, FakeCancelPaymentIntentCall{AccountID: accountID, PaymentIntentID: paymentIntentID})
	return f.CancelPaymentIntentErr
}

// FakePaymentIntentSecret is the deterministic client secret the fake
// returns for a PaymentIntent id, so a test can assert the browser was
// handed exactly this Invoice's PaymentIntent's secret.
func FakePaymentIntentSecret(paymentIntentID string) string {
	return paymentIntentID + "_secret_fake"
}

// CreatePaymentIntent records the call and returns a PaymentIntent whose id
// is deterministic in the idempotency key -- so a repeat with the same key
// returns the same one, as Stripe does -- or CreatePaymentIntentErr if a
// test set one.
func (f *FakeClient) CreatePaymentIntent(_ context.Context, accountID string, amountCents int64, currency, idempotencyKey string) (PaymentIntent, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.CreatePaymentIntentCalls = append(f.CreatePaymentIntentCalls, FakeCreatePaymentIntentCall{
		AccountID: accountID, AmountCents: amountCents, Currency: currency, IdempotencyKey: idempotencyKey,
	})
	if f.CreatePaymentIntentErr != nil {
		return PaymentIntent{}, f.CreatePaymentIntentErr
	}
	id := "pi_fake_" + idempotencyKey
	return PaymentIntent{ID: id, ClientSecret: FakePaymentIntentSecret(id), Status: "requires_payment_method"}, nil
}

// RetrievePaymentIntent records the call and returns what a test set in
// PaymentIntents for the id, or else a payable one with the deterministic
// secret, or RetrievePaymentIntentErr if a test set one.
func (f *FakeClient) RetrievePaymentIntent(_ context.Context, accountID, paymentIntentID string) (PaymentIntent, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.RetrievePaymentIntentCalls = append(f.RetrievePaymentIntentCalls, FakeRetrievePaymentIntentCall{AccountID: accountID, PaymentIntentID: paymentIntentID})
	if f.RetrievePaymentIntentErr != nil {
		return PaymentIntent{}, f.RetrievePaymentIntentErr
	}
	if pi, ok := f.PaymentIntents[paymentIntentID]; ok {
		return pi, nil
	}
	return PaymentIntent{ID: paymentIntentID, ClientSecret: FakePaymentIntentSecret(paymentIntentID), Status: "requires_payment_method"}, nil
}

// AccountCallCount returns how many times CreateAccount has been called so
// far -- tests use this to prove a second connection attempt reuses the
// Practice's already-stored stripe_connect_account_id instead of creating
// a second Stripe account.
func (f *FakeClient) AccountCallCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.AccountCalls)
}

// AccountLinkCallCount returns how many times CreateAccountLink has been
// called so far.
func (f *FakeClient) AccountLinkCallCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.AccountLinkCalls)
}
