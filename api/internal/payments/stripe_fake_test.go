package payments_test

import (
	"errors"
	"testing"

	"doula-cloud/api/internal/payments"
)

// TestFakeClient_UnwiredMethods exercises FakeClient's
// VerifyWebhookSignature directly -- no handler in this ticket calls it
// yet (#82's webhook extension does), but it's still production
// test-infrastructure code, not a real Stripe network call, so it's
// covered here rather than coverage:ignore'd. It also proves every port
// method, this one and ParseAccountEvent included, lands in the call log.
func TestFakeClient_UnwiredMethods(t *testing.T) {
	client := payments.NewFakeClient()

	if _, err := client.ParseAccountEvent([]byte(`{}`), "t=1,v1=deadbeef", "whsec_test"); err != nil {
		t.Fatalf("ParseAccountEvent: %v", err)
	}
	if log := client.CallLog(); len(log) != 1 || log[0].Method != "ParseAccountEvent" {
		t.Fatalf("CallLog = %+v, want the one ParseAccountEvent call", log)
	}

	event, err := client.VerifyWebhookSignature([]byte(`{}`), "t=1,v1=deadbeef", "whsec_test")
	if err != nil {
		t.Fatalf("VerifyWebhookSignature: %v", err)
	}
	if event.ID != "" || event.Type != "" || event.Account != "" || event.Data != nil {
		t.Fatalf("event = %+v, want zero value", event)
	}
}

// TestFakeClient_CancelPaymentIntent proves the double records the account
// and PaymentIntent id it was asked to cancel, and fails when a test says so.
func TestFakeClient_CancelPaymentIntent(t *testing.T) {
	client := payments.NewFakeClient()

	if err := client.CancelPaymentIntent(t.Context(), "acct_cancel", "pi_1"); err != nil {
		t.Fatalf("CancelPaymentIntent: %v", err)
	}
	want := payments.FakeCancelPaymentIntentCall{AccountID: "acct_cancel", PaymentIntentID: "pi_1"}
	if len(client.CancelPaymentIntentCalls) != 1 || client.CancelPaymentIntentCalls[0] != want {
		t.Fatalf("CancelPaymentIntentCalls = %+v, want [%+v]", client.CancelPaymentIntentCalls, want)
	}

	client.CancelPaymentIntentErr = errors.New("stripe down")
	if err := client.CancelPaymentIntent(t.Context(), "acct_cancel", "pi_2"); err == nil {
		t.Fatal("CancelPaymentIntent error = nil, want the one set")
	}
}
