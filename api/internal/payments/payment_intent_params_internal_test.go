package payments

import (
	"reflect"
	"testing"

	"github.com/stripe/stripe-go/v86"
)

// TestPaymentIntentCreateParams holds what #3424's CreatePaymentIntent sends
// to Stripe: the connected account's header, the idempotency key, an amount,
// a currency and the payment method types card and us_bank_account, and nothing that could carry a
// name, an email, a description or any health information -- no customer,
// description, receipt email, metadata, application fee, transfer or
// on-behalf-of.
func TestPaymentIntentCreateParams(t *testing.T) {
	params := paymentIntentCreateParams("acct_x", 15000, "usd", "invoice-abc")

	if params.StripeAccount == nil || *params.StripeAccount != "acct_x" {
		t.Fatalf("StripeAccount = %v, want acct_x", params.StripeAccount)
	}
	if params.IdempotencyKey == nil || *params.IdempotencyKey != "invoice-abc" {
		t.Fatalf("IdempotencyKey = %v, want invoice-abc", params.IdempotencyKey)
	}
	if *params.Amount != 15000 || *params.Currency != "usd" {
		t.Fatalf("amount, currency = %d, %s, want 15000, usd", *params.Amount, *params.Currency)
	}
	if !reflect.DeepEqual(params.PaymentMethodTypes, stripe.StringSlice([]string{"card", "us_bank_account"})) {
		t.Fatalf("PaymentMethodTypes = %v, want exactly card and us_bank_account", params.PaymentMethodTypes)
	}

	want := &stripe.PaymentIntentCreateParams{
		Amount:             params.Amount,
		Currency:           params.Currency,
		PaymentMethodTypes: params.PaymentMethodTypes,
	}
	want.StripeAccount = params.StripeAccount
	want.IdempotencyKey = params.IdempotencyKey
	if !reflect.DeepEqual(params, want) {
		t.Fatalf("params carry something beyond account, key, amount, currency and payment method types:\n got %+v\nwant %+v", params, want)
	}
}

func TestConnectMerchantCapabilitiesRequestCardAndACH(t *testing.T) {
	got := connectMerchantCapabilities()
	if got.CardPayments == nil || !*got.CardPayments.Requested {
		t.Fatalf("card payments not requested: %+v", got.CardPayments)
	}
	if got.ACHDebitPayments == nil || !*got.ACHDebitPayments.Requested {
		t.Fatalf("ach debit payments not requested: %+v", got.ACHDebitPayments)
	}
}

// TestPaymentIntentCancelParams holds what #3426's CancelPaymentIntent sends
// to Stripe: the connected account's header and the PaymentIntent id in the
// path, and no cancellation reason, expansion, metadata or idempotency key.
func TestPaymentIntentCancelParams(t *testing.T) {
	params := paymentIntentCancelParams("acct_cancel")

	if params.StripeAccount == nil || *params.StripeAccount != "acct_cancel" {
		t.Fatalf("StripeAccount = %v, want acct_cancel", params.StripeAccount)
	}
	want := &stripe.PaymentIntentCancelParams{}
	want.StripeAccount = params.StripeAccount
	if !reflect.DeepEqual(params, want) {
		t.Fatalf("params carry something beyond the account:\n got %+v\nwant %+v", params, want)
	}
}

func TestPaymentIntentOf(t *testing.T) {
	got := paymentIntentOf(&stripe.PaymentIntent{
		ID: "pi_1", ClientSecret: "pi_1_secret", Status: stripe.PaymentIntentStatusProcessing,
		PaymentMethod: &stripe.PaymentMethod{Type: stripe.PaymentMethodTypeUSBankAccount},
	})
	want := PaymentIntent{ID: "pi_1", ClientSecret: "pi_1_secret", Status: "processing", PaymentMethodType: string(stripe.PaymentMethodTypeUSBankAccount)}
	if got != want {
		t.Fatalf("paymentIntentOf = %+v, want %+v", got, want)
	}
	if bare := paymentIntentOf(&stripe.PaymentIntent{ID: "pi_2"}); bare.PaymentMethodType != "" {
		t.Fatalf("method type = %q, want none when the method is not expanded", bare.PaymentMethodType)
	}
}
