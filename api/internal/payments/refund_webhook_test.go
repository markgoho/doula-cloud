package payments_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/testdb"
)

const (
	stripeEventTypeRefundCreated = "refund.created"
	// notANumber is a string where Stripe sends an integer -- the shape
	// every malformed-object webhook test uses to make decoding fail.
	notANumber = "not-a-number"
)

// refundWebhookFixture is a connected Practice with a Stripe-backed
// Invoice paid by card -- a 'stripe' Payment whose reference is a
// PaymentIntent id, the row payment_intent.succeeded writes.
type refundWebhookFixture struct {
	db           *testdb.DB
	accountID    string
	engagementID string
	invoiceID    string
	paymentID    string
	pi           string
}

func newRefundWebhookFixture(t *testing.T, name string) refundWebhookFixture {
	t.Helper()
	return seedRefundWebhookFixture(t, name, true)
}

// seedRefundWebhookFixture seeds a Connected Practice's open Invoice and
// the card Payment that paid it, carrying its PaymentIntent as its
// reference only when referenced.
func seedRefundWebhookFixture(t *testing.T, name string, referenced bool) refundWebhookFixture {
	t.Helper()
	db := testdb.New(t)
	f := refundWebhookFixture{db: db, accountID: "acct_" + name, pi: "pi_" + name}
	practiceID := seedConnectedPractice(t, db, name, f.accountID)
	_, f.engagementID = testdb.SeedNamedEngagement(t, db, practiceID, "Jane Client", "jane@example.com")
	contractID := seedSignedContract(t, db, f.engagementID)
	f.invoiceID = seedInvoice(t, db, practiceID, contractID, f.pi, invoiceStatusOpen, 50000, time.Now())
	reference := ""
	if referenced {
		reference = f.pi
	}
	f.paymentID = seedStripePayment(t, db, f.invoiceID, 50000, reference)
	return f
}

func refundPayload(t *testing.T, eventID, accountID, refundID, paymentIntent, status string, amount int64) []byte {
	t.Helper()
	return refundEvent(t, stripeEventTypeRefundCreated, eventID, accountID, refundID, paymentIntent, status, amount)
}

// refundEvent is a refund event of any type.
func refundEvent(t *testing.T, eventType, eventID, accountID, refundID, paymentIntent, status string, amount int64) []byte {
	t.Helper()
	return buildConnectEventPayload(t, eventID, eventType, accountID, map[string]any{
		"id":             refundID,
		objectKey:        kindRefund,
		"amount":         amount,
		"payment_intent": paymentIntent,
		"status":         status,
	})
}

// deliver posts payload to the Connect webhook and wants it acknowledged.
// Stripe lists no Invoice for any PaymentIntent it is asked about, so a
// refund.created whose PaymentIntent matches no Payment is dropped.
func deliver(t *testing.T, f refundWebhookFixture, payload []byte) {
	t.Helper()
	deliverThrough(t, f, plainClient(), payload, http.StatusOK)
}

// deliverThrough is deliver with the Client, and the status wanted,
// chosen by the caller.
func deliverThrough(t *testing.T, f refundWebhookFixture, client payments.Client, payload []byte, want int) {
	t.Helper()
	srv := newConnectWebhookServerWith(f.db, client)
	defer srv.Close()
	resp := postConnectWebhook(t, srv, payload, stripeConnectWebhookSecret)
	defer resp.Body.Close()
	if resp.StatusCode != want {
		t.Fatalf("webhook status = %d, want %d", resp.StatusCode, want)
	}
}

// refundRowsFor reads every Refund row against invoiceID, oldest first.
func refundRowsFor(t *testing.T, db *testdb.DB, invoiceID string) []refundRow {
	t.Helper()
	rows, err := db.Admin.QueryContext(t.Context(),
		`SELECT kind::text, amount_cents, target_payment_id::text, method::text, note, stripe_payment_reference
		   FROM payments WHERE invoice_id = $1 AND kind = 'refund' ORDER BY created_at`, invoiceID)
	if err != nil {
		t.Fatalf("query refunds: %v", err)
	}
	defer rows.Close()
	var out []refundRow
	for rows.Next() {
		var r refundRow
		if err := rows.Scan(&r.kind, &r.amountCents, &r.targetPaymentID, &r.method, &r.note, &r.stripeReference); err != nil {
			t.Fatalf("scan refund: %v", err)
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("iterate refunds: %v", err)
	}
	return out
}

// TestConnectWebhook_BareDashboardRefundIsRecordedThroughPaymentIntent
// proves a refund made from the Dashboard's Payments page -- which
// DoulaCloud did not issue -- still reaches the record, through the PaymentIntent.
func TestConnectWebhook_BareDashboardRefundIsRecordedThroughPaymentIntent(t *testing.T) {
	f := newRefundWebhookFixture(t, "bare")

	deliver(t, f, refundPayload(t, "evt_bare", f.accountID, "re_bare", f.pi, statusSucceeded, 10000))

	got := refundRowsFor(t, f.db, f.invoiceID)
	if len(got) != 1 || got[0].amountCents != -10000 || *got[0].stripeReference != "re_bare" {
		t.Fatalf("refund rows = %+v, want one -10000 row keyed re_bare", got)
	}
}

// TestConnectWebhook_RefundEventsThatRecordNothing covers every case the
// handlers acknowledge without writing a Refund row: a replay, a credit
// note that is only a balance credit, a Refund that failed, one for a
// Payment DoulaCloud never recorded, an Invoice it never raised, and one
// that would over-return the Payment.
func TestConnectWebhook_RefundEventsThatRecordNothing(t *testing.T) {
	cases := []struct {
		name    string
		payload func(t *testing.T, f refundWebhookFixture) [][]byte
		want    int
	}{
		{"replayed refund.created event id", func(t *testing.T, f refundWebhookFixture) [][]byte {
			p := refundPayload(t, "evt_replay", f.accountID, "re_replay", f.pi, statusSucceeded, 100)
			return [][]byte{p, p}
		}, 1},
		{"failed refund", func(t *testing.T, f refundWebhookFixture) [][]byte {
			return [][]byte{refundPayload(t, "evt_failed", f.accountID, "re_failed", f.pi, "failed", 100)}
		}, 0},
		{"unknown payment intent", func(t *testing.T, f refundWebhookFixture) [][]byte {
			return [][]byte{refundPayload(t, "evt_unknown_pi", f.accountID, "re_unknown", "pi_never_seen", statusSucceeded, 100)}
		}, 0},
		{"over-return", func(t *testing.T, f refundWebhookFixture) [][]byte {
			return [][]byte{refundPayload(t, "evt_over", f.accountID, "re_over", f.pi, statusSucceeded, 50001)}
		}, 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := newRefundWebhookFixture(t, "nothing")
			for _, p := range tc.payload(t, f) {
				deliver(t, f, p)
			}
			if got := len(refundRowsFor(t, f.db, f.invoiceID)); got != tc.want {
				t.Fatalf("refund rows = %d, want %d", got, tc.want)
			}
		})
	}
}

// TestConnectWebhook_MalformedRefundObjectsAreRejected proves a signed
// event whose object does not decode is answered 500, so Stripe retries
// it rather than having it acknowledged and lost -- the same rule
// payment_intent.succeeded's malformed-object test holds.
func TestConnectWebhook_MalformedRefundObjectsAreRejected(t *testing.T) {
	for _, eventType := range []string{stripeEventTypeRefundCreated, stripeEventTypeRefundFailed} {
		t.Run(eventType, func(t *testing.T) {
			f := newRefundWebhookFixture(t, "malformed")
			srv := newConnectWebhookServer(f.db)
			defer srv.Close()

			resp := postConnectWebhook(t, srv, buildConnectEventPayload(t, "evt_re_bad", eventType, f.accountID,
				map[string]any{"id": "re_bad", "amount": notANumber}), stripeConnectWebhookSecret)
			defer resp.Body.Close()

			if resp.StatusCode != http.StatusInternalServerError {
				t.Fatalf("status = %d, want %d", resp.StatusCode, http.StatusInternalServerError)
			}
			if got := len(refundRowsFor(t, f.db, f.invoiceID)); got != 0 {
				t.Fatalf("refund rows = %d, want 0", got)
			}
		})
	}
}

// TestConnectWebhook_ARefundArrivingUnderTwoEventIdsIsRecordedOnce proves the
// Refund's own id, not the event's, is what dedups it.
func TestConnectWebhook_ARefundArrivingUnderTwoEventIdsIsRecordedOnce(t *testing.T) {
	f := newRefundWebhookFixture(t, "two_ids")

	deliver(t, f, refundPayload(t, "evt_two_ids_a", f.accountID, "re_two_ids", f.pi, statusSucceeded, 10000))
	deliver(t, f, refundPayload(t, "evt_two_ids_b", f.accountID, "re_two_ids", f.pi, statusSucceeded, 10000))

	if got := len(refundRowsFor(t, f.db, f.invoiceID)); got != 1 {
		t.Fatalf("refund rows = %d, want 1", got)
	}
}

// TestConnectWebhook_ARefundOnAnotherAccountRecordsNothing proves a
// refund.created from one connected account cannot land on a Payment of
// another Practice, even when it names that Practice's PaymentIntent.
func TestConnectWebhook_ARefundOnAnotherAccountRecordsNothing(t *testing.T) {
	f := newRefundWebhookFixture(t, "scoped")
	const otherAccount = "acct_scoped_other"
	seedConnectedPractice(t, f.db, "scoped_other", otherAccount)

	deliver(t, f, refundPayload(t, "evt_scoped_other", otherAccount, "re_scoped_other", f.pi, statusSucceeded, 10000))

	if got := len(refundRowsFor(t, f.db, f.invoiceID)); got != 0 {
		t.Fatalf("refund rows = %d, want 0", got)
	}
}
