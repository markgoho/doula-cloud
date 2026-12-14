package payments_test

import (
	"testing"

	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/webhookarrival"
)

// outcomeOf is the one webhook_arrivals outcome recorded for eventID.
func outcomeOf(t *testing.T, db *testdb.DB, eventID string) webhookarrival.Outcome {
	t.Helper()
	for _, a := range testdb.WebhookArrivals(t, db) {
		if a.EventID == eventID {
			return webhookarrival.Outcome(a.Outcome)
		}
	}
	t.Fatalf("no arrival recorded for %s", eventID)
	return ""
}

// TestPostConnectWebhookHandler_PaymentSucceededOnANonOpenInvoiceIsAccepted
// is TransitionStripePaid at the edge: money Stripe says moved is recorded
// against an Invoice that is no longer open, with the arrival Accepted, never
// Refused -- and the status stays where it was.
func TestPostConnectWebhookHandler_PaymentSucceededOnANonOpenInvoiceIsAccepted(t *testing.T) {
	for _, from := range []string{invoiceStatusUncollectible, invoiceStatusVoid, invoiceStatusPaid} {
		t.Run("from "+from, func(t *testing.T) {
			e := newEnv(t, connectAccountOnly())
			_, invoiceID := e.seedStripeInvoice("pi_from_"+from, from, 5000)
			srv := e.connectHook(plainClient())

			deliverConnect(t, srv, paymentSucceededPayload(t, "evt_paid_from_"+from, e.AccountID, "pi_from_"+from))

			if status, _ := invoiceStatusAndPaidAt(t, e.DB, invoiceID); status != from {
				t.Fatalf("status = %q, want %q left alone", status, from)
			}
			if got := outcomeOf(t, e.DB, "evt_paid_from_"+from); got != webhookarrival.Accepted {
				t.Fatalf("arrival outcome = %q, want %q", got, webhookarrival.Accepted)
			}
		})
	}
}
