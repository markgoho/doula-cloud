package payments_test

import (
	"slices"
	"testing"

	"doula-cloud/api/internal/webhookarrival"
)

// newUnreferencedRefundFixture is newRefundWebhookFixture with a card
// Payment whose reference is empty.
func newUnreferencedRefundFixture(t *testing.T, name string) refundWebhookFixture {
	t.Helper()
	return seedRefundWebhookFixture(t, name, false)
}

// TestConnectWebhook_RefundNamingNoPaymentIntentMatchesNothing: a Refund
// with no PaymentIntent must not match a Payment whose reference is the
// empty string, which would be any unreferenced card Payment's.
func TestConnectWebhook_RefundNamingNoPaymentIntentMatchesNothing(t *testing.T) {
	f := newUnreferencedRefundFixture(t, "no_pi")

	deliver(t, f, refundPayload(t, "evt_no_pi", f.accountID, "re_no_pi", "", statusSucceeded, 100))

	if got := len(refundRowsFor(t, f.db, f.invoiceID)); got != 0 {
		t.Fatalf("refund rows = %d, want 0", got)
	}
}

// TestConnectWebhook_RefundNeverTakesAnotherPaymentIntentsPayment: a Refund
// of a PaymentIntent this Invoice's Payment does not record attaches to
// nothing.
func TestConnectWebhook_RefundNeverTakesAnotherPaymentIntentsPayment(t *testing.T) {
	f := newRefundWebhookFixture(t, "other_pi")

	deliver(t, f, refundPayload(t, "evt_other_pi", f.accountID, "re_other_pi", "pi_someone_else", statusSucceeded, 100))

	if got := len(refundRowsFor(t, f.db, f.invoiceID)); got != 0 {
		t.Fatalf("refund rows = %d, want 0", got)
	}
}

// TestConnectWebhook_RefundOnAnInvoiceThatIsNotPaidIsRefused: the Staff
// Refund refuses an Invoice that is not paid, and the webhook path asks
// TransitionStripeRefunded the same question. The two records already
// disagree, so the Refund is not written; it is acknowledged, and counted
// as refused on the Platform's webhook screen for a person to reconcile.
func TestConnectWebhook_RefundOnAnInvoiceThatIsNotPaidIsRefused(t *testing.T) {
	f := newRefundWebhookFixture(t, "not_paid")
	if _, err := f.db.Admin.ExecContext(t.Context(), `UPDATE invoices SET status = 'uncollectible', paid_at = NULL WHERE id = $1`, f.invoiceID); err != nil {
		t.Fatalf("write the Invoice off: %v", err)
	}

	deliver(t, f, refundPayload(t, "evt_not_paid", f.accountID, "re_not_paid", f.pi, statusSucceeded, 100))

	if got := len(refundRowsFor(t, f.db, f.invoiceID)); got != 0 {
		t.Fatalf("refund rows = %d, want 0", got)
	}
	want := []arrival{{webhookarrival.Refused, "evt_not_paid", stripeEventTypeRefundCreated}}
	if got := arrivalsOn(t, f.db, "stripe_connect"); !slices.Equal(got, want) {
		t.Fatalf("arrivals = %v, want %v", got, want)
	}
}
