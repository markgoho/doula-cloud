package payments

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log"
	"maps"
	"net/http"
	"slices"
	"time"

	"github.com/stripe/stripe-go/v86"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/invoicenotice"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/webhookarrival"
)

// The v1 snapshot event types the Connect endpoint handles (#3424,
// ADR-0076): the four PaymentIntent events that report where a Client's
// card payment stands, and #1009's refund.created (refund_webhook.go), which
// reports a Refund the Practice issued from her own Stripe Dashboard. No
// Invoice or credit-note event: a Stripe Invoice no longer exists. Any other
// event type is logged and dropped. WebhookEvent.Type is a plain string (the
// Client port abstracts away *stripe.Event), so stripe-go's own typed
// constants are converted once here rather than hand-rolling the literals.
//
// #80's account.updated is no longer what this endpoint acts on. A v2
// account does still emit v1 snapshot account.updated on the connected
// account, but its payload is the v1 model -- the three booleans -- which
// cannot express the four-valued capability statuses the practices
// columns now hold. The authoritative v2 state arrives as a thin event at
// PostAccountWebhookHandler below. Any v1 account event that still
// reaches this endpoint falls through to the default branch and is
// logged and dropped.
const (
	eventTypePaymentIntentSucceeded     = string(stripe.EventTypePaymentIntentSucceeded)
	eventTypePaymentIntentPaymentFailed = string(stripe.EventTypePaymentIntentPaymentFailed)
	eventTypePaymentIntentProcessing    = string(stripe.EventTypePaymentIntentProcessing)
	eventTypePaymentIntentCanceled      = string(stripe.EventTypePaymentIntentCanceled)
)

// eventTypeMerchantCapabilityStatusUpdated is the one v2 thin event type
// PostAccountWebhookHandler acts on: a capability on the account's
// merchant configuration changed status. stripe-go v86.3.0 ships no
// constant for the bracketed v2 event names, so this is the literal
// Stripe sends.
const eventTypeMerchantCapabilityStatusUpdated = "v2.core.account[configuration.merchant].capability_status_updated"

// paymentIntentEventObject is the subset of a payment_intent.* event's
// PaymentIntent object the handlers need: its id, which names the Invoice
// (invoices.stripe_payment_intent_id) under the event's connected account,
// what was actually received, and, on a failure, the type of the payment
// method that failed ("card", "us_bank_account"), which the event carries
// inside last_payment_error.
type paymentIntentEventObject struct {
	ID               string `json:"id"`
	AmountReceived   int64  `json:"amount_received"`
	LastPaymentError *struct {
		PaymentMethod *struct {
			Type string `json:"type"`
		} `json:"payment_method"`
	} `json:"last_payment_error"`
}

// failedMethodType is the method type the PaymentIntent last failed with,
// or "" when the event names none.
func (o paymentIntentEventObject) failedMethodType() string {
	if o.LastPaymentError == nil || o.LastPaymentError.PaymentMethod == nil {
		return ""
	}
	return o.LastPaymentError.PaymentMethod.Type
}

// PostConnectWebhookHandler receives Stripe's Connect snapshot events -- a
// platform-level webhook endpoint, entirely separate from billing's
// Customer/Checkout webhook (#77), which is a different Stripe object
// type with its own signing secret. It verifies the Stripe-Signature
// header itself via client.VerifyWebhookSignature (no staffauth.Middleware
// in front of it -- there is no Practice session to authenticate), then
// dispatches on the event type. Each PaymentIntent event resolves the
// matching invoices row (via its stored PaymentIntent id, scoped by the
// event's account field): payment_intent.succeeded records a card Payment
// and flips an open Invoice to paid; payment_intent.payment_failed records
// the failed attempt and leaves it open, as Stripe does (#2224);
// payment_intent.processing marks a payment on its way and leaves it open
// (#2225); payment_intent.canceled clears a payment on its way. Every move
// is one lifecycle.go declares, and a move the table refuses is logged and
// acknowledged. An event for an unrecognized account id, an Invoice not
// found in DoulaCloud, or any event type not handled here, is logged and
// dropped rather than treated as an error -- Stripe retries indefinitely on
// anything but a 2xx. Replays of the same Stripe event id are recorded in
// stripe_webhook_events (#77's idempotency table, reused here per #80's
// and #82's ticket bodies rather than a second table) and skipped, so a
// retried delivery never re-applies a status transition or creates a
// second payments row. db must be the same low-privilege app_runtime
// connection staffauth.Middleware uses.
//
// This endpoint carries *snapshot* events only. A Stripe event
// destination has one event_payload for all of its events -- subscribing
// one destination to both a thin and a snapshot event type is rejected
// outright (verified against the Sandbox, #247) -- so the v2 account
// events go to PostAccountWebhookHandler on its own route, with its own
// secret.
func PostConnectWebhookHandler(db *sql.DB, clients stripemode.Pair[Client], hook stripemode.Webhook, enq tasknudge.Enqueuer) apierr.Endpoint[apierr.NoBody] {
	return apierr.Respond(func(w apierr.Reply[apierr.NoBody], r *http.Request) {
		event, origin, ok := webhookarrival.OpenStripe(w, r, "payments: connect webhook", hook,
			func(body []byte, sigHeader, webhookSecret string) (WebhookEvent, error) {
				return clients.Main.VerifyWebhookSignature(body, sigHeader, webhookSecret)
			},
			func(e WebhookEvent) (string, bool) { return e.ID, e.Livemode })
		if !ok {
			return
		}
		event.Origin = origin

		handle, ok := connectEventHandlers[event.Type]
		if !ok {
			webhookarrival.Mark(r.Context(), webhookarrival.Dropped)
			log.Printf("payments: connect webhook: dropping unhandled event type %q (id %s)", event.Type, event.ID)
			w.WriteHeader(http.StatusOK)
			return
		}
		handle(w, r, db, clients.For(origin.Testing), event, enq)
	})
}

type connectEventHandler func(w http.ResponseWriter, r *http.Request, db *sql.DB, client Client, event WebhookEvent, enq tasknudge.Enqueuer)

// connectEventHandlers is every event type PostConnectWebhookHandler acts
// on. stripe_destinations_test.go holds it equal to the connect route's
// enabled_events in terraform/stripe/destinations.json (#2390).
var connectEventHandlers = map[string]connectEventHandler{
	eventTypePaymentIntentSucceeded: handlePaymentIntentSucceeded,
	eventTypePaymentIntentPaymentFailed: func(w http.ResponseWriter, r *http.Request, db *sql.DB, _ Client, event WebhookEvent, _ tasknudge.Enqueuer) {
		handlePaymentIntentFailed(w, r, db, event)
	},
	eventTypePaymentIntentProcessing: func(w http.ResponseWriter, r *http.Request, db *sql.DB, client Client, event WebhookEvent, _ tasknudge.Enqueuer) {
		handlePaymentIntentProcessing(w, r, db, client, event)
	},
	eventTypePaymentIntentCanceled: func(w http.ResponseWriter, r *http.Request, db *sql.DB, _ Client, event WebhookEvent, _ tasknudge.Enqueuer) {
		handlePaymentIntentCanceled(w, r, db, event)
	},
	eventTypeRefundCreated: func(w http.ResponseWriter, r *http.Request, db *sql.DB, _ Client, event WebhookEvent, _ tasknudge.Enqueuer) {
		handleRefundCreated(w, r, db, event)
	},
	eventTypeRefundFailed:  handleRefundFailure,
	eventTypeRefundUpdated: handleRefundFailure,
}

func handleRefundFailure(w http.ResponseWriter, r *http.Request, db *sql.DB, _ Client, event WebhookEvent, _ tasknudge.Enqueuer) {
	handleRefundFailed(w, r, db, event)
}

// ConnectEventTypes is every event type the connect route acts on, sorted.
func ConnectEventTypes() []string {
	return slices.Sorted(maps.Keys(connectEventHandlers))
}

// AccountEventTypes is every event type the account route acts on.
func AccountEventTypes() []string {
	return []string{eventTypeMerchantCapabilityStatusUpdated}
}

// beginEvent begins a transaction and records eventID in
// stripe_webhook_events, the shared idempotency prologue every event-type
// branch below runs before doing any type-specific work. ok=false means
// the response is already written: a 500, or the 200 that acknowledges a
// redelivery whose event id an earlier delivery recorded (nothing is
// re-applied). Callers defer rollbackUnlessCommitted(tx, committed) and
// pass committed to commitAndAck.
func beginEvent(w http.ResponseWriter, r *http.Request, db *sql.DB, eventID string) (tx *sql.Tx, committed *bool, ok bool) {
	tx, ok = dbtx.Begin(w, r, db)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
		return nil, nil, false
	}
	rows, ok := dbtx.ExecRows(r.Context(), w, tx,
		`INSERT INTO stripe_webhook_events (event_id) VALUES ($1) ON CONFLICT (event_id) DO NOTHING`, eventID,
	)
	if !ok {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		_ = tx.Rollback()
		return nil, nil, false
	}
	if rows == 0 {
		commitAndAck(w, tx, new(bool))
		_ = tx.Rollback()
		return nil, nil, false
	}
	return tx, new(bool), true
}

// rollbackUnlessCommitted is the deferred half of beginEvent.
func rollbackUnlessCommitted(tx *sql.Tx, committed *bool) {
	if !*committed {
		// coverage:ignore reason: only reached after a DB failure, not exercised by unit tests
		_ = tx.Rollback()
	}
}

// commitAndAck commits tx and, on success, marks *committed true (so the
// caller's deferred rollback becomes a no-op) and writes a 200. On a
// commit failure it writes 500 instead, leaving *committed false so the
// deferred rollback runs.
func commitAndAck(w http.ResponseWriter, tx *sql.Tx, committed *bool) {
	if err := tx.Commit(); err != nil {
		// coverage:ignore reason: DB commit failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	*committed = true
	w.WriteHeader(http.StatusOK)
}

// onEventsAccount keeps an event to the Practices on the Stripe account it
// came from (#4710). $2 and $3 are its stripemode.Origin's Shared and Testing.
const onEventsAccount = `($2 OR for_testing = $3)`

// resolvePracticeForEvent resolves accountID to a Practice and scopes the
// rest of tx to it (app.current_practice_id), so every later read and
// write on invoices and payments is filtered by RLS too. Split out of
// resolveInvoiceForEvent for #1009's refund.created, which reaches a
// Payment by its PaymentIntent and has no Stripe invoice id to look up.
// sql.ErrNoRows for an account no Practice holds.
func resolvePracticeForEvent(ctx context.Context, tx *sql.Tx, accountID string, origin stripemode.Origin) (practiceID string, err error) {
	if err := tx.QueryRowContext(ctx,
		`SELECT id FROM practices WHERE stripe_connect_account_id = $1 AND `+onEventsAccount, accountID, origin.Shared, origin.Testing,
	).Scan(&practiceID); err != nil {
		// coverage:ignore reason: the sql.ErrNoRows branch (unrecognized account) is exercised by unit tests; a non-ErrNoRows DB failure here is not
		return "", fmt.Errorf("payments: resolve practice for webhook event: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', $1, true)`, practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("payments: scope webhook event tx to practice: %w", err)
	}
	return practiceID, nil
}

// resolveInvoiceForEvent resolves accountID to a Practice (the same
// account-resolution rule handleCapabilityStatusUpdated uses) and, on a
// match,
// sets app.current_practice_id on tx for the rest of the transaction --
// the session variable staffauth.Middleware would otherwise have set
// per-request, which this webhook never gets (see
// PostConnectWebhookHandler's doc comment) -- before looking up the
// invoices row matching paymentIntentID. Setting the session var first,
// rather than joining invoices to practices directly, means the INSERT/
// UPDATE callers issue afterward on invoices and payments are correctly
// scoped by invoices_practice_visibility and payments_practice_visibility
// too, not just this read. Returns sql.ErrNoRows if either the account or
// the PaymentIntent id is unrecognized, so callers can log-and-drop
// rather than error. Also returns practiceID -- handleInvoicePaid needs
// it to queue a payment_received_outbox row (#344).
func resolveInvoiceForEvent(ctx context.Context, tx *sql.Tx, paymentIntentID, accountID string, origin stripemode.Origin) (invoiceID, practiceID string, err error) {
	practiceID, err = resolvePracticeForEvent(ctx, tx, accountID, origin)
	if err != nil {
		return "", "", err
	}

	if err := tx.QueryRowContext(ctx,
		`SELECT id FROM invoices WHERE stripe_payment_intent_id = $1`, paymentIntentID,
	).Scan(&invoiceID); err != nil {
		// coverage:ignore reason: the sql.ErrNoRows branch (unknown invoice) is exercised by unit tests; a non-ErrNoRows DB failure here is not
		return "", "", fmt.Errorf("payments: resolve invoice for webhook event: %w", err)
	}
	return invoiceID, practiceID, nil
}

// resolveEventInvoice is resolveInvoiceForEvent for an event handler. An
// unrecognized account or unknown PaymentIntent id is logged and dropped
// -- committed and acknowledged, per #82's ticket body, not treated as an
// error -- and ok is false; a database failure is a 500.
func resolveEventInvoice(w http.ResponseWriter, r *http.Request, tx *sql.Tx, committed *bool, event WebhookEvent, paymentIntentID string) (invoiceID, practiceID string, ok bool) {
	invoiceID, practiceID, err := resolveInvoiceForEvent(r.Context(), tx, paymentIntentID, event.Account, event.Origin)
	if errors.Is(err, sql.ErrNoRows) {
		webhookarrival.Mark(r.Context(), webhookarrival.Dropped)
		log.Printf("payments: connect webhook: dropping %s for unresolved invoice of payment intent %q (account %q, event id %s)", event.Type, paymentIntentID, event.Account, event.ID)
		commitAndAck(w, tx, committed)
		return "", "", false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", "", false
	}
	return invoiceID, practiceID, true
}

// invoiceEvent is what an event about one Invoice holds once it is claimed
// and resolved: the open transaction, whether it committed, and the
// Invoice and Practice the PaymentIntent id named.
type invoiceEvent struct {
	tx                    *sql.Tx
	committed             *bool
	invoiceID, practiceID string
}

func (e invoiceEvent) rollbackUnlessCommitted() {
	rollbackUnlessCommitted(e.tx, e.committed)
}

// beginInvoiceEvent is the prologue of every handler for an event about
// one Invoice: decode the payload, claim the event, and resolve the
// Invoice it names (paymentIntentID reads that id off the decoded
// payload). ok=false means the response is already written -- a 500, or
// the 200 acknowledging a replay or an event for an Invoice this system
// does not know. Callers defer ev.rollbackUnlessCommitted() straight
// after.
func beginInvoiceEvent[T any](w http.ResponseWriter, r *http.Request, db *sql.DB, event WebhookEvent, paymentIntentID func(T) string) (obj T, ev invoiceEvent, ok bool) {
	if err := json.Unmarshal(event.Data, &obj); err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return obj, invoiceEvent{}, false
	}
	tx, committed, ok := beginEvent(w, r, db, event.ID)
	if !ok {
		return obj, invoiceEvent{}, false
	}
	invoiceID, practiceID, ok := resolveEventInvoice(w, r, tx, committed, event, paymentIntentID(obj))
	if !ok {
		rollbackUnlessCommitted(tx, committed)
		return obj, invoiceEvent{}, false
	}
	return obj, invoiceEvent{tx: tx, committed: committed, invoiceID: invoiceID, practiceID: practiceID}, true
}

// recordInvoiceEvent writes one Engagement activity row for something
// Stripe reported about invoiceID, reaching the Engagement and its
// Client through invoices -> contracts -> engagements. byClient picks the
// actor: the Client herself for her own payment or attempt, DoulaCloud
// for what the Practice did in her own Stripe account (ADR-0022).
func recordInvoiceEvent(ctx context.Context, tx *sql.Tx, practiceID, invoiceID string, action activity.EngagementAction, diff jsontext.Value, byClient bool) error {
	var engagementID, clientID string
	if err := tx.QueryRowContext(ctx,
		`SELECT e.id, e.client_id
		 FROM invoices i
		 JOIN contracts c ON c.id = i.contract_id
		 JOIN engagements e ON e.id = c.engagement_id
		 WHERE i.id = $1`,
		invoiceID,
	).Scan(&engagementID, &clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: resolve engagement for %s: %w", action, err)
	}
	actor := activity.SystemActor()
	if byClient {
		actor = activity.ClientActor(clientID)
	}
	if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, actor, action, diff, activity.About(activity.DiffKeyInvoiceID, invoiceID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: record %s: %w", action, err)
	}
	return nil
}

// beginPaymentIntentEvent is beginInvoiceEvent for a payment_intent.* event:
// the Invoice is the one that stores the event's PaymentIntent id.
func beginPaymentIntentEvent(w http.ResponseWriter, r *http.Request, db *sql.DB, event WebhookEvent) (paymentIntentEventObject, invoiceEvent, bool) {
	return beginInvoiceEvent(w, r, db, event, func(o paymentIntentEventObject) string { return o.ID })
}

// stripeMethodTimeout bounds how long the method lookup may hold up
// recording the money.
const stripeMethodTimeout = 10 * time.Second

// stripeMethodUsed is the type of payment method a PaymentIntent was paid
// with, "card" or "us_bank_account" (ADR-0076), for a Superbill to print
// (#3980). The event cannot say: its payment_method is only an id, and its
// payment_method_types is what was offered. A lookup that fails, or names
// neither type, answers nil: the money is recorded all the same, and nothing
// is guessed.
func stripeMethodUsed(ctx context.Context, client Client, event WebhookEvent) *string {
	var pi paymentIntentEventObject
	if err := json.Unmarshal(event.Data, &pi); err != nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, stripeMethodTimeout)
	defer cancel()
	intent, err := client.RetrievePaymentIntent(ctx, event.Account, pi.ID)
	if err != nil {
		log.Printf("payments: connect webhook: %s %s: payment method not read, recording the payment without it: %v", event.Type, pi.ID, err)
		return nil
	}
	switch intent.PaymentMethodType {
	case string(stripe.PaymentMethodTypeCard), string(stripe.PaymentMethodTypeUSBankAccount):
		return &intent.PaymentMethodType
	}
	log.Printf("payments: connect webhook: %s %s: payment method type %q is not one the pay page offers, recording the payment without it", event.Type, pi.ID, intent.PaymentMethodType)
	return nil
}

// handlePaymentIntentSucceeded records a card Payment (#3424): exactly one
// payments row naming the PaymentIntent as its reference, the amount Stripe
// received, and the instant it was recorded, and an open Invoice moves to
// paid. The Practice's "payment received" Notification is queued in the same
// transaction.
//
// A PaymentIntent can succeed against an Invoice that is no longer open --
// paid by hand, voided or written off while the Client was paying. The money
// moved, so it is recorded, never refused: the Payment is written unless
// another already stands on the Invoice (00175 allows one), the Invoice's
// status is left as it is, and the Activity entry carries refundDue so a
// Staff member sees there is money to return.
func handlePaymentIntentSucceeded(w http.ResponseWriter, r *http.Request, db *sql.DB, client Client, event WebhookEvent, enq tasknudge.Enqueuer) {
	method := stripeMethodUsed(r.Context(), client, event)
	pi, ev, ok := beginPaymentIntentEvent(w, r, db, event)
	if !ok {
		return
	}
	defer ev.rollbackUnlessCommitted()
	tx, committed, invoiceID, practiceID := ev.tx, ev.committed, ev.invoiceID, ev.practiceID

	// FOR UPDATE locks the row against a concurrent writer -- a Staff member
	// recording the same money by hand while the card payment lands.
	status, billingMode, ok := lockInvoiceStatus(w, r, tx, invoiceID)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return
	}

	var alreadyRecorded, otherStands bool
	if err := tx.QueryRowContext(r.Context(),
		`SELECT EXISTS (SELECT 1 FROM payments WHERE invoice_id = $1 AND kind = 'stripe' AND stripe_payment_reference = $2),
		        ap.id IS NOT NULL
		   FROM invoices i `+paymentstanding.InvoicePaymentJoin+` WHERE i.id = $1`,
		invoiceID, pi.ID,
	).Scan(&alreadyRecorded, &otherStands); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	if alreadyRecorded {
		log.Printf("payments: connect webhook: %s for invoice %s already recorded, skipping (event id %s)", event.Type, invoiceID, event.ID)
		commitAndAck(w, tx, committed)
		return
	}

	paidAt := clock.Now(r.Context()).UTC()
	open, _ := TransitionStripePaid.Check(status, billingMode)
	var paymentID string
	if open || !otherStands {
		if err := tx.QueryRowContext(r.Context(),
			`INSERT INTO payments (invoice_id, stripe_payment_reference, amount_cents, paid_at, kind, stripe_method) VALUES ($1, $2, $3, $4, 'stripe', $5::stripe_payment_method) RETURNING id`,
			invoiceID, pi.ID, pi.AmountReceived, paidAt, method,
		).Scan(&paymentID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
	}

	var diff jsontext.Value
	if open {
		if err := moveInvoice(r.Context(), tx, invoiceID, TransitionStripePaid, `, paid_at = $3, payment_processing_since = NULL, payment_failed_at = NULL`, paidAt); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
	} else {
		var err error
		diff, err = json.Marshal(map[string]any{
			"refundDue":                 true,
			"invoiceStatus":             string(status),
			"paymentIntentId":           pi.ID,
			diffKeyAmountCents:          pi.AmountReceived,
			"recordedAgainstThePayment": paymentID != "",
		})
		if err != nil {
			// coverage:ignore reason: a map of plain values always marshals
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
	}
	if err := recordInvoiceEvent(r.Context(), tx, practiceID, invoiceID, activity.ActionInvoicePaid, diff, true); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	// Queue #344's "a Payment arrived" Platform Notification on the same
	// tx and after the payments row exists to satisfy payment_id's FK --
	// see 00035_payment_received_outbox.sql for why this needs no
	// rollback-surviving write the way QueueOutOfCreditsNotification does.
	if paymentID != "" {
		if err := QueuePaymentReceivedNotification(r.Context(), tx, paymentID, practiceID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		// #3427: and the Client's own receipt, from DoulaCloud.
		if err := invoicenotice.QueuePaymentReceived(r.Context(), tx, practiceID, invoiceID, paymentID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
	}

	commitAndAck(w, tx, committed)
	// ADR-0013: fired only on this success path, gated on committed --
	// unlike the alreadyRecorded branch above (which also calls
	// commitAndAck but queued no row), and unlike a failed commit, which
	// leaves the just-queued payment_received_outbox row rolled back too.
	if *committed && paymentID != "" {
		tasknudge.Fire(enq, tasknudge.PaymentReceived)(r.Context())
		tasknudge.Fire(enq, tasknudge.InvoiceNotice)(r.Context())
	}
}

// lockInvoiceStatus reads an Invoice's status and the billing mode it was
// raised under, under FOR UPDATE, so two deliveries touching the same
// Invoice serialize. The row is known to exist: resolveInvoiceForEvent
// found it a moment ago.
func lockInvoiceStatus(w http.ResponseWriter, r *http.Request, tx *sql.Tx, invoiceID string) (invoicestatus.Status, BillingMode, bool) {
	var status invoicestatus.Status
	var billingMode BillingMode
	if err := tx.QueryRowContext(r.Context(),
		`SELECT status, billing_mode FROM invoices WHERE id = $1 FOR UPDATE`, invoiceID,
	).Scan(&status, &billingMode); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- resolveInvoiceForEvent already proved this row exists
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", "", false
	}
	return status, billingMode, true
}

// takeStripeMove is how every Connect webhook handler that moves an
// Invoice asks the lifecycle table first: it locks the row ev names and
// asks t.Check whether Stripe's event may move it from where it stands.
// proceed=false means the response is already written. An Invoice already
// where t leaves it is a redelivery under another event id: acknowledged,
// nothing applied. One t does not start from is refused: logged, counted
// as refused on the Platform's webhook screen so a person can reconcile
// it with Stripe, and acknowledged -- never a 500, which Stripe would
// redeliver for days with the same answer waiting.
func takeStripeMove(w http.ResponseWriter, r *http.Request, ev invoiceEvent, event WebhookEvent, t InvoiceTransition) (proceed bool) {
	current, billingMode, ok := lockInvoiceStatus(w, r, ev.tx, ev.invoiceID)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return false
	}
	if ok, refusal := t.Check(current, billingMode); !ok {
		webhookarrival.Mark(r.Context(), webhookarrival.Refused)
		log.Printf("payments: connect webhook: refusing %s for invoice %s: %s (event id %s)", event.Type, ev.invoiceID, refusal, event.ID)
		commitAndAck(w, ev.tx, ev.committed)
		return false
	}
	return true
}

// recordPaymentAttempt records an attempt to pay an Invoice on its
// activity trail, with the payment method when Stripe named one.
func recordPaymentAttempt(w http.ResponseWriter, r *http.Request, tx *sql.Tx, practiceID, invoiceID string, action activity.EngagementAction, methodType string) bool {
	diff := map[string]string{}
	if methodType != "" {
		diff[activity.DiffKeyPaymentMethodType] = methodType
	}
	diffJSON, err := json.Marshal(diff)
	if err != nil {
		// coverage:ignore reason: a map of strings always marshals
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	if err := recordInvoiceEvent(r.Context(), tx, practiceID, invoiceID, action, diffJSON, true); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	return true
}

// handlePaymentIntentFailed records one failed attempt to pay an Invoice
// (#2224) and leaves its status alone. Stripe sends this event on every
// failed attempt -- a declined card, a bank debit that bounces days later --
// and keeps the PaymentIntent open for the next one, so the Invoice stays
// open too and she can pay it again with the same PaymentIntent. Creates no
// payments row. The method she tried is the one the event names in
// last_payment_error; none is recorded when it names none.
func handlePaymentIntentFailed(w http.ResponseWriter, r *http.Request, db *sql.DB, event WebhookEvent) {
	pi, ev, ok := beginPaymentIntentEvent(w, r, db, event)
	if !ok {
		return
	}
	defer ev.rollbackUnlessCommitted()

	// A payment that was on its way (#2225) and did not go through is no
	// longer on its way. The Invoice stays open for another try.
	if _, err := ev.tx.ExecContext(r.Context(),
		`UPDATE invoices SET payment_processing_since = NULL, payment_failed_at = $2 WHERE id = $1`, ev.invoiceID, clock.Now(r.Context()),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	if !recordPaymentAttempt(w, r, ev.tx, ev.practiceID, ev.invoiceID, activity.ActionInvoicePaymentFailed, pi.failedMethodType()) {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return
	}

	commitAndAck(w, ev.tx, ev.committed)
}

// handlePaymentIntentCanceled clears what a canceled PaymentIntent leaves
// on its Invoice: a payment on its way is no longer on its way, and an
// Invoice that is still open stops pointing at the canceled PaymentIntent,
// so the Client's next visit to the pay screen makes a new one.
func handlePaymentIntentCanceled(w http.ResponseWriter, r *http.Request, db *sql.DB, event WebhookEvent) {
	_, ev, ok := beginPaymentIntentEvent(w, r, db, event)
	if !ok {
		return
	}
	defer ev.rollbackUnlessCommitted()

	if _, err := ev.tx.ExecContext(r.Context(),
		`UPDATE invoices
		    SET payment_processing_since = NULL,
		        payment_failed_at = NULL,
		        payment_intent_attempt = payment_intent_attempt + CASE WHEN status = 'open' AND stripe_payment_intent_id IS NOT NULL THEN 1 ELSE 0 END,
		        stripe_payment_intent_id = CASE WHEN status = 'open' THEN NULL ELSE stripe_payment_intent_id END
		  WHERE id = $1`, ev.invoiceID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	commitAndAck(w, ev.tx, ev.committed)
}

// handlePaymentIntentProcessing marks a payment on its way (#2225). A
// bank debit is 'processing' for days, and the Invoice stays open
// meanwhile, so the status stays 'open' and payment_processing_since holds
// the fact beside it until payment_intent.succeeded or
// payment_intent.payment_failed clears it. The attempt is recorded as hers,
// with the method she used.
//
// Stripe is asked for the PaymentIntent as it is now, and asked first,
// before the event is claimed: the answer carries its status and method
// type, and without it nothing can be applied, so a failure is a 500 Stripe
// retries, not a replay swallowed later (handleCapabilityStatusUpdated's
// rule). A delivery that arrives after the payment already succeeded or
// failed marks nothing.
func handlePaymentIntentProcessing(w http.ResponseWriter, r *http.Request, db *sql.DB, client Client, event WebhookEvent) {
	var pi paymentIntentEventObject
	if err := json.Unmarshal(event.Data, &pi); err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	intent, err := client.RetrievePaymentIntent(r.Context(), event.Account, pi.ID)
	if err != nil {
		log.Printf("payments: connect webhook: payment_intent.processing %s: retrieve failed: %v", pi.ID, err)
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	tx, committed, ok := beginEvent(w, r, db, event.ID)
	if !ok {
		return
	}
	defer rollbackUnlessCommitted(tx, committed)
	if intent.Status != PaymentIntentStatusProcessing {
		log.Printf("payments: connect webhook: payment_intent.processing %s is now %q, leaving it (event id %s)", pi.ID, intent.Status, event.ID)
		commitAndAck(w, tx, committed)
		return
	}

	invoiceID, practiceID, ok := resolveEventInvoice(w, r, tx, committed, event, pi.ID)
	if !ok {
		return
	}

	// Only an open Invoice has a payment on its way
	// (TransitionPaymentOnItsWay): one paid by hand or voided meanwhile is
	// refused and left as it is.
	if !takeStripeMove(w, r, invoiceEvent{tx: tx, committed: committed, invoiceID: invoiceID, practiceID: practiceID}, event, TransitionPaymentOnItsWay) {
		return
	}
	if _, err := tx.ExecContext(r.Context(),
		`UPDATE invoices SET payment_processing_since = $1, payment_failed_at = NULL WHERE id = $2`,
		clock.Now(r.Context()), invoiceID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	if !recordPaymentAttempt(w, r, tx, practiceID, invoiceID, activity.ActionInvoicePaymentProcessing, intent.PaymentMethodType) {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return
	}

	commitAndAck(w, tx, committed)
}

// PostAccountWebhookHandler receives Stripe's v2 *thin* account events on
// their own route. It exists because Accounts v2 stopped emitting v1
// snapshot events for connected accounts entirely: creating a v2 Account
// in the Sandbox produced six v2 thin events and nothing at all on
// /v1/events (#247). stripe.ConstructEvent -- what
// VerifyWebhookSignature calls -- rejects a thin event by design, so
// verification goes through client.ParseAccountEvent instead. The two
// routes cannot be merged: one Stripe event destination carries one
// event_payload, thin or snapshot, never both.
//
// A thin notification carries no object, only a reference to what
// changed. So on a capability_status_updated event this fetches the
// account's current state from Stripe (client.RetrieveAccount) and
// persists it -- the event says something moved, Stripe's own copy says
// what it moved to. That also means a delivery that arrives out of order
// cannot write a stale status: whatever is fetched is current at the
// moment of the write.
//
// Everything else matches PostConnectWebhookHandler: no
// staffauth.Middleware (there is no session), event ids claimed in
// stripe_webhook_events so a retry is a no-op, and an unrecognized
// account or unhandled type logged and dropped with a 200 rather than
// erroring, because Stripe retries indefinitely on anything else.
func PostAccountWebhookHandler(db *sql.DB, clients stripemode.Pair[Client], hook stripemode.Webhook, enq tasknudge.Enqueuer) apierr.Endpoint[apierr.NoBody] {
	return apierr.Respond(func(w apierr.Reply[apierr.NoBody], r *http.Request) {
		event, origin, ok := webhookarrival.OpenStripe(w, r, "payments: account webhook", hook,
			func(body []byte, sigHeader, webhookSecret string) (AccountEvent, error) {
				return clients.Main.ParseAccountEvent(body, sigHeader, webhookSecret)
			},
			func(e AccountEvent) (string, bool) { return e.ID, e.Livemode })
		if !ok {
			return
		}
		event.Origin = origin

		if event.Type != eventTypeMerchantCapabilityStatusUpdated {
			// Stripe sends several other account events -- created,
			// [identity].updated, [defaults].updated -- none of which
			// change what the Payments screen reports.
			webhookarrival.Mark(r.Context(), webhookarrival.Dropped)
			log.Printf("payments: account webhook: dropping unhandled event type %q (id %s)", event.Type, event.ID)
			w.WriteHeader(http.StatusOK)
			return
		}

		handleCapabilityStatusUpdated(w, r, db, clients.For(origin.Testing), event, enq)
	})
}

// handleCapabilityStatusUpdated applies one
// capability_status_updated thin event: fetches the account's current
// capability statuses and outstanding requirements from Stripe, writes
// them onto the matching practices row along with the event id and time
// that caused the change, appends the same facts to
// stripe_connect_status_history (#1812), and queues #343's payout-incomplete
// Notification on the requirements_due empty -> non-empty transition
// (see 00034_payout_outbox.sql for the trigger/cadence reasoning).
func handleCapabilityStatusUpdated(w http.ResponseWriter, r *http.Request, db *sql.DB, client Client, event AccountEvent, enq tasknudge.Enqueuer) {
	status, err := client.RetrieveAccount(r.Context(), event.AccountID)
	if err != nil {
		// Unlike an unrecognized account, this is a genuine failure to
		// reach Stripe. A 500 is right: Stripe retries, and the next
		// delivery gets another chance to read the state. Nothing is
		// claimed in stripe_webhook_events yet, so that retry is not
		// swallowed as a replay.
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	tx, committed, ok := beginEvent(w, r, db, event.ID)
	if !ok {
		return
	}
	defer rollbackUnlessCommitted(tx, committed)

	// Locks the practices row for the rest of this transaction and reads
	// its pre-update requirements_due, so the empty -> non-empty episode
	// transition below can be judged against what was actually there a
	// moment ago rather than racing a concurrent delivery for the same
	// account. cardinality(), not a Scan into []string, for the same
	// driver reason requirementsStillOutstanding (outbox.go) avoids it.
	var practiceID string
	var oldRequirementsCount int
	err = tx.QueryRowContext(r.Context(),
		`SELECT id, cardinality(stripe_connect_requirements_due) FROM practices WHERE stripe_connect_account_id = $1 AND `+onEventsAccount+` FOR UPDATE`,
		event.AccountID, event.Origin.Shared, event.Origin.Testing,
	).Scan(&practiceID, &oldRequirementsCount)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			// No practice has this connected account id -- logged and
			// dropped, the same rule the Invoice branches follow. The
			// stripe_webhook_events row inserted above still commits, so a
			// retried delivery of this same unrecognized event is also a
			// no-op rather than logging twice.
			webhookarrival.Mark(r.Context(), webhookarrival.Dropped)
			log.Printf("payments: account webhook: dropping capability status update for unrecognized account %q (event id %s)", event.AccountID, event.ID)
			commitAndAck(w, tx, committed)
			return
		}
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	newRequirementsDue := requirementsOrEmpty(status.RequirementsDue)
	processedAt := clock.Now(r.Context())
	// Stripe always sends `created`; a notification without one would
	// otherwise be stored as year 1 and read as the earliest event of all.
	// Our own time is the closest truthful stand-in.
	eventCreatedAt := event.Created
	if eventCreatedAt.IsZero() {
		eventCreatedAt = processedAt
	}
	if _, err := tx.ExecContext(r.Context(),
		`UPDATE practices SET
			stripe_connect_card_payments_status = $1,
			stripe_connect_payouts_status = $2,
			stripe_connect_requirements_due = $3,
			stripe_connect_status_event_id = $4,
			stripe_connect_status_updated_at = $5
		WHERE id = $6`,
		string(status.CardPayments), string(status.Payouts), newRequirementsDue, event.ID, processedAt, practiceID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	// #1812: practices keeps only the latest state, so each applied event
	// also leaves one append-only row -- on this same tx, so the history
	// and the row it explains cannot disagree. Only an applied event gets
	// here: the replay and unrecognized-account branches above have
	// already returned. See 00128_stripe_connect_status_history.sql for
	// why both Stripe's time and ours are kept.
	if _, err := tx.ExecContext(r.Context(),
		`INSERT INTO stripe_connect_status_history
			(practice_id, stripe_event_id, card_payments_status, payouts_status, requirements_due, stripe_event_created_at, processed_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		practiceID, event.ID, string(status.CardPayments), string(status.Payouts), newRequirementsDue, eventCreatedAt, processedAt,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	queuedPayoutNotification := oldRequirementsCount == 0 && len(newRequirementsDue) > 0
	if queuedPayoutNotification {
		if err := QueuePayoutIncompleteNotification(r.Context(), tx, practiceID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
	}

	commitAndAck(w, tx, committed)
	// ADR-0013: fired only when this call actually queued a payout_outbox
	// row and the commit that persisted it succeeded -- not on the
	// alreadyProcessed/unrecognized-account branches above, which also
	// call commitAndAck but queued nothing.
	if *committed && queuedPayoutNotification {
		tasknudge.Fire(enq, tasknudge.Payout)(r.Context())
	}
}
