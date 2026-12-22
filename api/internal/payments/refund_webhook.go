package payments

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log"
	"net/http"

	"github.com/stripe/stripe-go/v86"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/webhookarrival"
)

// eventTypeRefundCreated is the one v1 snapshot event type that reports
// money going back to a Client (#1009): it fires for every card Refund, one
// DoulaCloud issued or one the Practice issued from her own Stripe
// Dashboard, which is how the second reaches DoulaCloud's record. The
// credit_note.created event the Invoicing flow also needed is gone with
// Stripe Invoices (#3424).
const eventTypeRefundCreated = string(stripe.EventTypeRefundCreated)

// refundObject is the subset of a refund.created event's Refund the
// handler needs. payment_intent is how it reaches a payments row: a card
// Payment's row stores that id as its stripe_payment_reference
// (RetrieveInvoicePaymentReference), and a Refund carries no Invoice id.
type refundObject struct {
	ID            string `json:"id"`
	Amount        int64  `json:"amount"`
	PaymentIntent string `json:"payment_intent"`
	Status        string `json:"status"`
}

// errRefundAlreadyRecorded signals that a Refund row already carries this
// event's reference -- the echo of a Refund PostRefundPaymentHandler just
// issued, or the second of a card Refund's two events.
var errRefundAlreadyRecorded = errors.New("payments: refund already recorded")

// stripeRefundRefusedError is a Refund Stripe reported on an Invoice
// TransitionStripeRefunded does not start from.
type stripeRefundRefusedError struct{ refusal string }

func (e stripeRefundRefusedError) Error() string { return "payments: " + e.refusal }

// recordStripeRefund is the shared body of both event handlers, run once
// each has resolved the Practice and found the Payment being returned.
// It locks the Invoice row first, then checks for the echo, and only
// then writes -- the order handleInvoicePaid's already-paid guard uses,
// for the same reason: PostRefundPaymentHandler holds this Invoice's row
// lock across its own Stripe call, so this handler waits here until that
// transaction commits, and then finds its Refund row.
//
// The Refund carries no method and no note: Stripe does not report how a
// Practice returned out-of-band money, and nobody in DoulaCloud wrote a
// note. Its actor is DoulaCloud, which is true in ADR-0022's own sense
// -- the product recorded it, with nobody here asking -- and the diff's
// origin says the Practice issued it from her Stripe Dashboard, which is
// what the Staff-facing sentence reads.
func recordStripeRefund(ctx context.Context, tx *sql.Tx, practiceID, invoiceID, targetPaymentID string, amountCents int64, reference string) error {
	status, _, billingMode, engagementID, err := resolveInvoiceForPractice(ctx, tx, practiceID, invoiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- each caller already proved this row exists
		return err
	}
	if ok, refusal := TransitionStripeRefunded.Check(status, billingMode); !ok {
		return stripeRefundRefusedError{refusal: refusal}
	}
	var exists bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM payments WHERE kind = 'refund' AND stripe_payment_reference = $1)`, reference,
	).Scan(&exists); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: check refund already recorded: %w", err)
	}
	if exists {
		return errRefundAlreadyRecorded
	}
	if _, err := resolveRefundTarget(ctx, tx, invoiceID, targetPaymentID, amountCents); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id, stripe_payment_reference)
		 VALUES ($1, $2, $3, 'refund', $4, $5)`,
		invoiceID, -amountCents, clock.Now(ctx).UTC(), targetPaymentID, reference,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: insert stripe refund: %w", err)
	}
	return recordRefundActivity(ctx, tx, practiceID, engagementID, invoiceID, targetPaymentID, -amountCents, sql.NullString{}, activity.SystemActor(), activity.OriginStripeDashboard)
}

// finishRefundEvent turns recordStripeRefund's outcome into the webhook's
// reply. Every outcome that is not a database failure is acknowledged
// with a 200 -- Stripe retries anything else indefinitely -- and the ones
// that recorded nothing say why in the log.
func finishRefundEvent(w http.ResponseWriter, r *http.Request, tx *sql.Tx, committed *bool, event WebhookEvent, err error) {
	switch {
	case err == nil:
	case errors.Is(err, errRefundAlreadyRecorded):
		log.Printf("payments: connect webhook: %s already recorded, skipping (event id %s)", event.Type, event.ID)
	case errors.Is(err, sql.ErrNoRows), errors.As(err, new(paymentActRefusedError)), errors.As(err, new(stripeRefundRefusedError)):
		// Stripe returned money against an Invoice or a Payment
		// DoulaCloud's record cannot take it against. Stripe caps a refund
		// at what it collected, which is what the Payment row recorded, so
		// this means the two records already disagreed before this event
		// arrived. Refused rather than written -- a Payment is never
		// over-returned, and a Refund only ever returns a Payment that
		// stands on a paid Invoice (00175) -- logged, and counted as
		// refused on the Platform's webhook screen, which is what an
		// operator reconciles from: takeStripeMove's rule.
		webhookarrival.Mark(r.Context(), webhookarrival.Refused)
		log.Printf("payments: connect webhook: %s cannot be recorded against DoulaCloud's Payment (event id %s): %v", event.Type, event.ID, pgerr.Loggable(err))
	default:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	commitAndAck(w, tx, committed)
}

// handleRefundCreated records a card Refund as a Refund row, unless it is
// already recorded. Reached through the PaymentIntent, since a Refund
// carries no Invoice id (refundedStripePayment).
func handleRefundCreated(w http.ResponseWriter, r *http.Request, db *sql.DB, event WebhookEvent) {
	var refund refundObject
	if err := json.Unmarshal(event.Data, &refund); err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	// A failed or canceled Refund returned nothing. One that is created
	// pending and later fails is a new fact this model cannot hold yet --
	// #1410.
	if refund.Status == "failed" || refund.Status == "canceled" {
		log.Printf("payments: connect webhook: refund %s is %s, nothing returned (event id %s)", refund.ID, refund.Status, event.ID)
		w.WriteHeader(http.StatusOK)
		return
	}

	tx, committed, ok := beginEvent(w, r, db, event.ID)
	if !ok {
		return
	}
	defer rollbackUnlessCommitted(tx, committed)

	practiceID, err := resolvePracticeForEvent(r.Context(), tx, event.Account)
	var invoiceID, targetPaymentID string
	if err == nil {
		targetPaymentID, invoiceID, err = refundedStripePayment(r.Context(), tx, practiceID, refund.PaymentIntent)
	}
	if errors.Is(err, sql.ErrNoRows) {
		// Not every Refund on a Practice's account is against an Invoice
		// DoulaCloud raised; one that is not has nothing to attach to.
		log.Printf("payments: connect webhook: dropping refund.created %s for unresolved payment %q (account %q, event id %s)", refund.ID, refund.PaymentIntent, event.Account, event.ID)
		commitAndAck(w, tx, committed)
		return
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		// A DB failure: a 500, so Stripe redelivers.
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	finishRefundEvent(w, r, tx, committed, event, recordStripeRefund(r.Context(), tx, practiceID, invoiceID, targetPaymentID, refund.Amount, refund.ID))
}

// refundedStripePayment finds the card Payment a Refund returns, by the
// PaymentIntent the Refund names: the 'stripe' Payment whose reference is
// that PaymentIntent (payments_stripe_reference, 00175), which is how every
// card Payment is recorded (#3424), on an Invoice of the Practice whose
// connected account sent the event. sql.ErrNoRows when nothing here is that
// PaymentIntent's.
func refundedStripePayment(ctx context.Context, tx *sql.Tx, practiceID, paymentIntentID string) (paymentID, invoiceID string, err error) {
	if paymentIntentID == "" {
		// A Refund naming no PaymentIntent would otherwise match a
		// Payment whose reference is the empty string -- any Invoice's.
		return "", "", fmt.Errorf("payments: refund names no paymentintent: %w", sql.ErrNoRows)
	}
	err = tx.QueryRowContext(ctx,
		`SELECT p.id, p.invoice_id FROM payments p JOIN invoices i ON i.id = p.invoice_id
		  WHERE p.kind = 'stripe' AND p.stripe_payment_reference = $1 AND i.practice_id = $2`, paymentIntentID, practiceID,
	).Scan(&paymentID, &invoiceID)
	if err != nil {
		return "", "", fmt.Errorf("payments: payment for paymentintent %s: %w", paymentIntentID, err)
	}
	return paymentID, invoiceID, nil
}
