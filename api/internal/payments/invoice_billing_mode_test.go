package payments_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/testdb"
)

// These tests hold the rule of #3423: an Invoice is billed the way it was
// raised, whatever the Practice's own billing mode says later.

// TestClientGetPayment_AnInvoiceRaisedByCardStaysPayableAfterTheSwitchToByHand
// is the Owner who switches a Practice from by card to by hand: the
// Invoice already raised keeps its mode, so the Client mid-payment is not
// stranded.
func TestClientGetPayment_AnInvoiceRaisedByCardStaysPayableAfterTheSwitchToByHand(t *testing.T) {
	w := newPayWorld(t, "pay-switch-to-hand")
	raised := seedInvoice(t, w.db, w.me.practiceID, w.me.contractID, "in_switch_card", invoiceStatusOpen, 5000, time.Now())
	testdb.SeedBillingMode(t, w.db, w.me.practiceID, string(payments.BillingModeByHand))

	status, body := w.get(t, raised)

	if status != http.StatusOK {
		t.Fatalf("status = %d, want 200 for an Invoice raised by card; body %s", status, body)
	}
}

// TestClientGetPayment_AnInvoiceRaisedByHandStaysByHandAfterTheSwitchToCard
// is the same rule the other way: the Practice's later choice of card does
// not offer the Client a payment the Practice raised as one it collects.
func TestClientGetPayment_AnInvoiceRaisedByHandStaysByHandAfterTheSwitchToCard(t *testing.T) {
	w := newPayWorld(t, "pay-switch-to-card")
	raised := seedByHandInvoice(t, w.db, w.me.practiceID, w.me.contractID)
	testdb.SeedBillingMode(t, w.db, w.me.practiceID, string(payments.BillingModeStripe))

	status, body := w.get(t, raised)

	if status != http.StatusConflict || !strings.Contains(body, "Your Practice collects this Invoice directly.") {
		t.Fatalf("status %d body %s, want 409 saying the Practice collects it directly", status, body)
	}
	if len(w.stripe.ClientSecretCalls) != 0 {
		t.Fatalf("a by-hand Invoice reached Stripe: %+v", w.stripe.ClientSecretCalls)
	}
}

// TestInvoiceBillingMode_IsFixedAtRaising proves the database refuses a
// change to an Invoice's mode, for any role.
func TestInvoiceBillingMode_IsFixedAtRaising(t *testing.T) {
	w := newPayWorld(t, "pay-mode-fixed")
	raised := seedByHandInvoice(t, w.db, w.me.practiceID, w.me.contractID)

	_, err := w.db.Admin.ExecContext(t.Context(), `UPDATE invoices SET billing_mode = 'stripe' WHERE id = $1`, raised)

	if err == nil || !strings.Contains(err.Error(), "billing mode is set when it is raised") {
		t.Fatalf("update err = %v, want the set-once refusal", err)
	}
	if got := testdb.Scalar[string](t, w.db.Admin, `SELECT billing_mode::text FROM invoices WHERE id = $1`, raised); got != string(payments.BillingModeByHand) {
		t.Fatalf("billing_mode = %q, want it unchanged", got)
	}
}
