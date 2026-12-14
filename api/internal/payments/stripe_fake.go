package payments

import (
	"context"
	"fmt"
	"sync"
)

// FakeAccountLinkCall records one CreateAccountLink call, for tests to
// assert against.
type FakeAccountLinkCall struct {
	AccountID  string
	PracticeID string
}

// FakeCall is one call to any port method, in the order it was made: the
// method's name and every argument the caller passed, so a test can assert
// on the whole of what reached Stripe (#3428, ADR-0076).
type FakeCall struct {
	Method string
	Args   []any
}

// FakeClient is an in-memory Client double, injected into handler tests
// instead of a real Stripe account -- mirrors billing.FakeStripeClient.
// The *Err fields, when set, are returned by the corresponding method
// (after still recording the call, where applicable) so tests can
// exercise a handler's Stripe-failure handling.
type FakeClient struct {
	mu     sync.Mutex
	nextID int

	// Calls records every call to every port method, in order, with its
	// arguments. The per-method slices below are the same calls, shaped for
	// the tests that read one method.
	Calls []FakeCall

	AccountCalls []string
	// AccountProfiles records the whole profile passed to each
	// CreateAccount call, so a test can prove the Practice's own name is
	// what reaches Stripe as the display name (#247), and that her
	// declared website, industry and card-statement text reach it too
	// (#442).
	AccountProfiles  []AccountProfile
	AccountLinkCalls []FakeAccountLinkCall
	RetrieveCalls    []string
	// CreateRefundCalls records every CreateRefund call -- #3425's tests
	// assert a card Refund reaches Stripe once per idempotency key, with the
	// right PaymentIntent and amount, and a by-hand Refund never does.
	CreateRefundCalls []FakeCreateRefundCall

	// Statuses, keyed by account id, is what RetrieveAccount returns --
	// tests set this to control the "not connected / onboarding
	// incomplete / active" status GetConnectStatusHandler reports.
	Statuses map[string]AccountStatus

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
	CreateRefundErr      error
}

// NewFakeClient returns a FakeClient with no recorded calls.
func NewFakeClient() *FakeClient {
	return &FakeClient{
		Statuses: map[string]AccountStatus{},
	}
}

// record appends one call to Calls; the caller holds f.mu.
func (f *FakeClient) record(method string, args ...any) {
	f.Calls = append(f.Calls, FakeCall{Method: method, Args: args})
}

// CallLog returns a copy of every call made so far, in order.
func (f *FakeClient) CallLog() []FakeCall {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]FakeCall(nil), f.Calls...)
}

// CreateAccount returns a deterministic fake Stripe Connect account id, or
// CreateAccountErr if a test set one.
func (f *FakeClient) CreateAccount(_ context.Context, profile AccountProfile) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.record("CreateAccount", profile)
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
	f.record("CreateAccountLink", accountID, practiceID)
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
	f.record("RetrieveAccount", accountID)
	f.RetrieveCalls = append(f.RetrieveCalls, accountID)
	if f.RetrieveAccountErr != nil {
		return AccountStatus{}, f.RetrieveAccountErr
	}
	return f.Statuses[accountID], nil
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
	f.record("CreateRefund", accountID, paymentIntentID, amountCents, idempotencyKey)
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
// returns a zero-value WebhookEvent and no error. It records the call
// without its arguments: they are what Stripe sent, not what is sent to it.
func (f *FakeClient) VerifyWebhookSignature(_ []byte, _, _ string) (WebhookEvent, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.record("VerifyWebhookSignature")
	return WebhookEvent{}, nil
}

// ParseAccountEvent is likewise not faked for signature verification --
// PostAccountWebhookHandler's tests inject the real StripeAPIClient so a
// genuinely signed thin event is what reaches the handler. It returns a
// zero-value AccountEvent and no error, and records the call without its
// arguments for the reason VerifyWebhookSignature gives.
func (f *FakeClient) ParseAccountEvent(_ []byte, _, _ string) (AccountEvent, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.record("ParseAccountEvent")
	return AccountEvent{}, nil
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
	f.record("CancelPaymentIntent", accountID, paymentIntentID)
	f.CancelPaymentIntentCalls = append(f.CancelPaymentIntentCalls, FakeCancelPaymentIntentCall{AccountID: accountID, PaymentIntentID: paymentIntentID})
	if f.CancelPaymentIntentErr != nil {
		return f.CancelPaymentIntentErr
	}
	if f.PaymentIntents == nil {
		f.PaymentIntents = map[string]PaymentIntent{}
	}
	canceled := f.PaymentIntents[paymentIntentID]
	canceled.ID, canceled.Status = paymentIntentID, "canceled"
	f.PaymentIntents[paymentIntentID] = canceled
	return nil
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
	f.record("CreatePaymentIntent", accountID, amountCents, currency, idempotencyKey)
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
	f.record("RetrievePaymentIntent", accountID, paymentIntentID)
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
