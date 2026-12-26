package billing

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"log"
	"math"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/stripe/stripe-go/v86"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/webhookarrival"
)

const paymentFeeTimeout = 5 * time.Second

// The fee Stripe charged for the payment, or nil when it cannot be read:
// a purchase is never failed for want of it, and the estimate stands in.
func paymentFee(ctx context.Context, stripeClient StripeClient, paymentIntentID string) *int64 {
	if stripeClient == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, paymentFeeTimeout)
	defer cancel()
	cents, err := stripeClient.PaymentFeeCents(ctx, paymentIntentID)
	if err != nil || cents < 0 || cents > math.MaxInt32 {
		log.Printf("billing: purchase webhook: no fee read for payment %s: %v", paymentIntentID, err)
		return nil
	}
	return &cents
}

func refusePayload(w http.ResponseWriter, r *http.Request, event stripe.Event, field, message string) {
	log.Printf("billing: purchase webhook: refusing event %s (%s): %s", event.ID, event.Type, field)
	webhookarrival.Mark(r.Context(), webhookarrival.PayloadRefused)
	apierr.WriteError(w, message, http.StatusBadRequest)
}

const purchaseEventType = stripe.EventTypeCheckoutSessionCompleted

// The dispute events PostPurchaseWebhookHandler acts on. funds_withdrawn is
// the one sure sign that an inquiry became a dispute (#4320).
var disputeEventTypes = []stripe.EventType{
	stripe.EventTypeChargeDisputeCreated,
	stripe.EventTypeChargeDisputeClosed,
	stripe.EventTypeChargeDisputeFundsWithdrawn,
}

// HandledEventTypes is every event type PostPurchaseWebhookHandler acts on.
// stripe_destinations_test.go holds it equal to the platform route's
// enabled_events in terraform/stripe/destinations.json (#2390).
func HandledEventTypes() []string {
	types := []string{string(purchaseEventType)}
	for _, t := range disputeEventTypes {
		types = append(types, string(t))
	}
	return types
}

// PostPurchaseWebhookHandler receives Stripe's Customer/Checkout events --
// a new, platform-level webhook endpoint, entirely separate from #38's
// (not yet implemented) Connect webhook, which is a different Stripe
// object type. It verifies the Stripe-Signature header itself (no
// staffauth.Middleware in front of it -- there is no Practice session to
// authenticate), and on a confirmed `checkout.session.completed` event
// with payment_status "paid", appends a `+N purchase` credit_ledger row
// for the Practice named in the event's metadata. Replays of the same
// Stripe event id are recorded in stripe_webhook_events and skipped, so a
// retried delivery never double-credits the ledger. db must be the same
// low-privilege app_runtime connection staffauth.Middleware uses.
//
// An event from the Sandbox credits only a Practice for testing, and one from
// the live account only a Practice that is not (#4710).
func PostPurchaseWebhookHandler(db *sql.DB, hook stripemode.Webhook, clients stripemode.Pair[StripeClient]) apierr.Endpoint[apierr.NoBody] {
	return apierr.Respond(func(w apierr.Reply[apierr.NoBody], r *http.Request) {
		event, origin, ok := webhookarrival.OpenStripe(w, r, "billing: purchase webhook", hook,
			func(body []byte, sigHeader, webhookSecret string) (stripe.Event, error) {
				return stripe.ConstructEvent(body, sigHeader, webhookSecret, stripe.WithIgnoreAPIVersionMismatch())
			},
			func(e stripe.Event) (string, bool) { return e.ID, e.Livemode })
		if !ok {
			return
		}

		// Every other event type -- including payment_intent.succeeded,
		// which fires alongside checkout.session.completed for the same
		// Checkout but under a *different* event id -- is acknowledged and
		// ignored. Crediting off both would double-credit a single
		// purchase, since dedupe is keyed by event id, not by the
		// underlying Checkout Session.
		if slices.Contains(disputeEventTypes, event.Type) {
			handleDisputeEvent(w, r, db, event)
			return
		}
		if event.Type != purchaseEventType {
			webhookarrival.Mark(r.Context(), webhookarrival.Dropped)
			w.WriteHeader(http.StatusOK)
			return
		}

		var session stripe.CheckoutSession
		if err := json.Unmarshal(event.Data.Raw, &session); err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// Async payment methods can leave a completed Checkout Session
		// unpaid; only a confirmed payment ever credits the ledger.
		if session.PaymentStatus != stripe.CheckoutSessionPaymentStatusPaid {
			w.WriteHeader(http.StatusOK)
			return
		}

		practiceID := session.Metadata[metadataPracticeID]
		if _, err := uuid.Parse(practiceID); err != nil {
			refusePayload(w, r, event, "metadata.practice_id", "invalid practice id")
			return
		}
		quantity, err := strconv.Atoi(session.Metadata["quantity"])
		if err != nil || quantity < 1 {
			refusePayload(w, r, event, "metadata.quantity", "invalid quantity metadata")
			return
		}

		// What the lot cost, taken from the Session rather than from our
		// own idea of the price, because the Session is what the Practice
		// actually paid. amount_subtotal is the pre-tax figure -- every
		// line item is tax_behavior "exclusive" (apportion.go), so
		// amount_total would fold New York's tax into the unit price and
		// refund it twice.
		//
		// A subtotal that does not divide evenly by the quantity would
		// mean storing a lossy price, and a lossy price is a refund
		// computed wrong three years from now. Refuse it and let Stripe
		// retry: nothing has been written yet.
		if session.AmountSubtotal <= 0 || session.AmountSubtotal%int64(quantity) != 0 {
			refusePayload(w, r, event, "amount_subtotal", "checkout session subtotal doesn't divide by quantity")
			return
		}
		unitPriceCents := session.AmountSubtotal / int64(quantity)
		var taxCents int64
		if session.TotalDetails != nil {
			taxCents = session.TotalDetails.AmountTax
		}
		// The object a refund has to be issued against, so Stripe Tax
		// reverses the tax it reported to New York. Unexpanded in a
		// webhook payload, so this carries the id and nothing else --
		// which is all the ledger keeps.
		if session.PaymentIntent == nil || session.PaymentIntent.ID == "" {
			refusePayload(w, r, event, "payment_intent", "checkout session has no payment intent")
			return
		}

		feeCents := paymentFee(r.Context(), clients.For(origin.Testing), session.PaymentIntent.ID)

		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		// The webhook runs with no staffauth.Middleware in front of it, so
		// nothing else sets this session variable -- the Stripe signature
		// verified above is what licenses setting it here, standing in for
		// the membership check Middleware would otherwise perform.
		if _, err := tx.ExecContext(r.Context(),
			`SELECT set_config('app.current_practice_id', $1, true)`, practiceID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		var otherAccounts bool
		if err := tx.QueryRowContext(r.Context(),
			`SELECT NOT $2 AND EXISTS (SELECT 1 FROM practices WHERE id = $1 AND for_testing <> $3)`,
			practiceID, origin.Shared, origin.Testing,
		).Scan(&otherAccounts); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if otherAccounts {
			refusePayload(w, r, event, "metadata.practice_id", "practice is on the other Stripe account")
			return
		}

		rows, ok := dbtx.ExecRows(r.Context(), w, tx,
			`INSERT INTO stripe_webhook_events (event_id) VALUES ($1) ON CONFLICT (event_id) DO NOTHING`, event.ID,
		)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
			return
		}
		if rows == 0 {
			// Already processed this Stripe event id -- commit the no-op
			// tx and acknowledge, without crediting a second time.
			_ = tx.Commit()
			w.WriteHeader(http.StatusOK)
			return
		}

		// Holds the payment against a dispute of it arriving at the same
		// moment: one of the two sees what the other wrote.
		for _, q := range []struct {
			sql  string
			args []any
		}{{sql: platformWebhookVar}, {sql: disputePaymentLockSQL, args: []any{session.PaymentIntent.ID}}} {
			if _, err := tx.ExecContext(r.Context(), q.sql, q.args...); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		var lotID string
		if err := tx.QueryRowContext(r.Context(),
			`INSERT INTO credit_ledger
			     (practice_id, origin, quantity, unit_price_cents, tax_cents, stripe_payment_intent_id, stripe_fee_cents, billing_state)
			 VALUES ($1, 'purchase', $2, $3, $4, $5, $6, $7) RETURNING id`,
			practiceID, quantity, unitPriceCents, taxCents, session.PaymentIntent.ID, feeCents, billingState(session.CustomerDetails),
		).Scan(&lotID); err != nil {
			if pgerr.IsForeignKeyViolation(err) {
				// A local stack buys on the same Sandbox, and Stripe sends
				// production those purchases too. Its Practices are not
				// production's, so there is nothing here to credit or fix.
				if !event.Livemode {
					log.Printf("billing: purchase webhook: dropping Sandbox event %s (%s): no such Practice here", event.ID, event.Type)
					webhookarrival.Mark(r.Context(), webhookarrival.Dropped)
					w.WriteHeader(http.StatusOK)
					return
				}
				refusePayload(w, r, event, "metadata.practice_id: no such Practice", "no such practice")
				return
			}
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if err := settleHeldDisputes(r.Context(), tx, practiceID, lotID, session.PaymentIntent.ID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		dbtx.CommitWith(w, tx, http.StatusOK)
	})
}

var stateCode = regexp.MustCompile(`^[A-Z]{2}$`)

// billingState is the state the purchase was billed to, nil outside the
// United States. A sale is counted toward a state's sales tax by it (#388).
func billingState(details *stripe.CheckoutSessionCustomerDetails) *string {
	if details == nil || details.Address == nil || details.Address.Country != "US" {
		return nil
	}
	state := strings.ToUpper(strings.TrimSpace(details.Address.State))
	if !stateCode.MatchString(state) {
		return nil
	}
	return &state
}

// handleDisputeEvent applies a dispute of a platform charge. Stripe retries
// anything but a 2xx, so an event with nothing to act on is acknowledged.
func handleDisputeEvent(w http.ResponseWriter, r *http.Request, db *sql.DB, event stripe.Event) {
	var dispute stripe.Dispute
	if err := json.Unmarshal(event.Data.Raw, &dispute); err != nil {
		refusePayload(w, r, event, "data.object", "invalid dispute")
		return
	}
	report, ok := reportOf(dispute)
	if !ok {
		webhookarrival.Mark(r.Context(), webhookarrival.Dropped)
		w.WriteHeader(http.StatusOK)
		return
	}

	// jscpd:ignore-start -- each webhook dedupes into its own provider's table
	tx, ok := dbtx.Begin(w, r, db)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
		return
	}
	defer dbtx.Rollback(tx)

	rows, ok := dbtx.ExecRows(r.Context(), w, tx,
		`INSERT INTO stripe_webhook_events (event_id) VALUES ($1) ON CONFLICT (event_id) DO NOTHING`, event.ID,
	)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
		return
	}
	// jscpd:ignore-end
	if rows != 0 {
		matched, err := recordDispute(r.Context(), tx, report)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			log.Printf("billing: dispute webhook: event %s: %v", event.ID, err)
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !matched {
			webhookarrival.Mark(r.Context(), webhookarrival.Dropped)
		}
	}
	dbtx.CommitWith(w, tx, http.StatusOK)
}
