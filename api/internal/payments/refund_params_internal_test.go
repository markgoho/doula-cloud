package payments

import (
	"reflect"
	"testing"

	"github.com/stripe/stripe-go/v86"
)

// TestRefundCreateParams holds what #3425's CreateRefund sends to Stripe:
// the connected account's header, the idempotency key, the PaymentIntent and
// the amount, and nothing that could carry a name, a note or any health
// information -- no metadata, reason, customer or instructions email.
func TestRefundCreateParams(t *testing.T) {
	params := refundCreateParams("acct_refund", "pi_refund", 5000, "refund-abc")

	if params.StripeAccount == nil || *params.StripeAccount != "acct_refund" {
		t.Fatalf("StripeAccount = %v, want acct_refund", params.StripeAccount)
	}
	if params.IdempotencyKey == nil || *params.IdempotencyKey != "refund-abc" {
		t.Fatalf("IdempotencyKey = %v, want refund-abc", params.IdempotencyKey)
	}
	if params.PaymentIntent == nil || *params.PaymentIntent != "pi_refund" || params.Amount == nil || *params.Amount != 5000 {
		t.Fatalf("payment intent, amount = %v, %v, want pi_refund, 5000", params.PaymentIntent, params.Amount)
	}

	want := &stripe.RefundCreateParams{PaymentIntent: params.PaymentIntent, Amount: params.Amount}
	want.StripeAccount = params.StripeAccount
	want.IdempotencyKey = params.IdempotencyKey
	if !reflect.DeepEqual(params, want) {
		t.Fatalf("params carry something beyond account, key, payment intent and amount:\n got %+v\nwant %+v", params, want)
	}
}
