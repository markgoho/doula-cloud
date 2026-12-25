package billing

import (
	"context"
	"fmt"
	"sync"
	"time"
)

// FakeStripeClient is an in-memory StripeClient double, injected into
// handler tests instead of a real Stripe account -- mirrors
// push.FakePusher. CreateCustomerErr and CreateCheckoutSessionErr, when
// set, are returned by the corresponding method (after still recording a
// CreateCustomer call, where applicable) so tests can exercise a handler's
// Stripe-failure handling.
type FakeStripeClient struct {
	mu            sync.Mutex
	nextID        int
	CustomerCalls []string
	Sessions      []CheckoutSessionRequest

	Refunds []RefundCall

	CreateCustomerErr        error
	CreateCheckoutSessionErr error
	RefundPaymentErr         error
	CheckCreditPriceErr      error

	// ReplayedRefundID, when set, is returned by every RefundPayment
	// call -- what Stripe does when a retry carries an idempotency key
	// it has already seen.
	ReplayedRefundID string

	// PlatformAccount and Undelivered are what PlatformAccountID and
	// UndeliveredEventCount answer, unless the matching Err is set.
	PlatformAccount      string
	Undelivered          int
	PlatformAccountErr   error
	UndeliveredEventsErr error
	// UndeliveredSince and UndeliveredUntil record the window of each count
	// asked for.
	UndeliveredSince []time.Time
	UndeliveredUntil []time.Time

	// PaymentFee and PaymentFeeErr are what PaymentFeeCents answers.
	PaymentFee    int64
	PaymentFeeErr error
	// PaymentFeeFor records the PaymentIntent of each fee asked for.
	PaymentFeeFor []string
}

// RefundCall is one recorded RefundPayment call: which payment was
// reversed, under which idempotency key, and by how much.
type RefundCall struct {
	PaymentIntentID string
	IdempotencyKey  string
	AmountCents     int64
}

// NewFakeStripeClient returns a FakeStripeClient with no recorded calls.
func NewFakeStripeClient() *FakeStripeClient {
	return &FakeStripeClient{PlatformAccount: "acct_fake_platform"}
}

// CheckCreditPrice answers CheckCreditPriceErr: nil, a Price at every
// amount, unless a test set one.
func (f *FakeStripeClient) CheckCreditPrice(_ context.Context, _ int64) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.CheckCreditPriceErr
}

// CreateCustomer returns a deterministic fake Stripe Customer id, or
// CreateCustomerErr if a test set one.
func (f *FakeStripeClient) CreateCustomer(_ context.Context, practiceID string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.CustomerCalls = append(f.CustomerCalls, practiceID)
	if f.CreateCustomerErr != nil {
		return "", f.CreateCustomerErr
	}
	f.nextID++
	return fmt.Sprintf("cus_fake_%d", f.nextID), nil
}

// CreateCheckoutSession records the call and returns a deterministic fake
// checkout URL, or CreateCheckoutSessionErr if a test set one.
func (f *FakeStripeClient) CreateCheckoutSession(_ context.Context, req CheckoutSessionRequest) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.CreateCheckoutSessionErr != nil {
		return "", f.CreateCheckoutSessionErr
	}
	f.Sessions = append(f.Sessions, req)
	f.nextID++
	return fmt.Sprintf("https://checkout.stripe.test/session/%d", f.nextID), nil
}

// Calls returns a copy of every CreateCheckoutSession call recorded so
// far.
func (f *FakeStripeClient) Calls() []CheckoutSessionRequest {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]CheckoutSessionRequest(nil), f.Sessions...)
}

// CustomerCallCount returns how many times CreateCustomer has been called
// so far -- tests use this to prove a second purchase reuses the
// Practice's already-stored stripe_customer_id instead of creating a
// second Stripe Customer.
func (f *FakeStripeClient) CustomerCallCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.CustomerCalls)
}

// RefundPayment records the call and returns a deterministic fake Stripe
// Refund id, or RefundPaymentErr if a test set one.
func (f *FakeStripeClient) RefundPayment(_ context.Context, paymentIntentID, idempotencyKey string, amountCents int64) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.RefundPaymentErr != nil {
		return "", f.RefundPaymentErr
	}
	f.Refunds = append(f.Refunds, RefundCall{
		PaymentIntentID: paymentIntentID,
		IdempotencyKey:  idempotencyKey,
		AmountCents:     amountCents,
	})
	if f.ReplayedRefundID != "" {
		return f.ReplayedRefundID, nil
	}
	f.nextID++
	return fmt.Sprintf("re_fake_%d", f.nextID), nil
}

// RefundCalls returns a copy of every RefundPayment call recorded so far.
func (f *FakeStripeClient) RefundCalls() []RefundCall {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]RefundCall(nil), f.Refunds...)
}

// PlatformAccountID answers PlatformAccount, or PlatformAccountErr.
func (f *FakeStripeClient) PlatformAccountID(_ context.Context) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.PlatformAccount, f.PlatformAccountErr
}

// UndeliveredEventCount records the window and answers Undelivered, capped at
// limit, or UndeliveredEventsErr.
func (f *FakeStripeClient) UndeliveredEventCount(_ context.Context, since, until time.Time, limit int) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.UndeliveredSince = append(f.UndeliveredSince, since)
	f.UndeliveredUntil = append(f.UndeliveredUntil, until)
	if f.UndeliveredEventsErr != nil {
		return 0, f.UndeliveredEventsErr
	}
	return min(f.Undelivered, limit), nil
}

// PaymentFeeCents records paymentIntentID and answers PaymentFee, or
// PaymentFeeErr.
func (f *FakeStripeClient) PaymentFeeCents(_ context.Context, paymentIntentID string) (int64, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.PaymentFeeFor = append(f.PaymentFeeFor, paymentIntentID)
	return f.PaymentFee, f.PaymentFeeErr
}
