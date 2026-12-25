package payments

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/stripemode"
)

// The payments.kind values the SQL here compares against, paymentstanding's
// names for the schema's enum (00095, 00103, 00115).
const (
	paymentKindManual = paymentstanding.KindManual
	paymentKindStripe = paymentstanding.KindStripe
)

// PaymentKind is the kind of a payments row a PaymentView reports: one
// recorded by hand, the reversal of it, or a Refund of it. A card Payment's
// own row is the ActivePaymentKind of the Invoice it covers, not a
// PaymentView.
type PaymentKind string

// The three kinds of payments row a PaymentView reports.
const (
	PaymentManual   PaymentKind = "manual"
	PaymentReversal PaymentKind = "reversal"
	PaymentRefund   PaymentKind = "refund"
)

// ActivePaymentKind is the kind of the Payment covering an Invoice, as
// InvoiceView reports it: a card Payment Stripe collected, or one recorded
// by hand.
type ActivePaymentKind string

// The two kinds of Payment that can cover an Invoice.
const (
	ActivePaymentStripe ActivePaymentKind = "stripe"
	ActivePaymentManual ActivePaymentKind = "manual"
)

// MsgInvoiceNotPaidForRefund refuses a Refund against an Invoice that is
// not 'paid' (#1009): nothing was settled, so nothing can go back.
// Separate from MsgInvoiceNotPaid, whose wording names reversing.
const MsgInvoiceNotPaidForRefund = "This Invoice is not paid, so there is no money to refund."

// MsgPaymentNotRefundable refuses a Refund target that is not a Payment
// belonging to :invoiceId -- a Payment this Invoice never had, or a row
// that is itself a reversal or a Refund. A Refund names the money that
// arrived, never another record of money moving.
const MsgPaymentNotRefundable = "This Payment cannot be refunded."

// MsgReversedPaymentCannotBeRefunded refuses a Refund against a Payment
// that has been reversed (#945): a reversal says that money never
// arrived, so there is none to return.
const MsgReversedPaymentCannotBeRefunded = "This Payment was reversed, so there is no money to refund against it."

// MsgRefundExceedsPayment refuses a Refund larger than what its target
// Payment still covers after every earlier Refund against it.
const MsgRefundExceedsPayment = "That is more than is left to refund on this Payment."

// MsgRefundExceedsFailed refuses a by-hand Refund of a card Payment larger
// than what the card refused.
const MsgRefundExceedsFailed = "That is more than the card refused. Refund the rest to the card."

// MsgStripeRefundFailed is what a caller sees when Stripe will not return a
// card Payment, or cannot be reached: nothing was recorded, so trying again
// is safe -- the same Refund asks Stripe under the same idempotency key.
const MsgStripeRefundFailed = "Stripe would not return this payment, so nothing was recorded. Try again, or check this Practice's Stripe Dashboard."

// RefundPaymentRequest is the body of a POST to PostRefundPaymentHandler.
// Unlike recording a Payment, the amount is supplied: a Practice that
// keeps a canceled Engagement's first two visits returns the rest, and a
// partial Refund is the same shape as a full one.
type RefundPaymentRequest struct {
	AmountCents int64 `json:"amountCents"`
	// Method is how the Practice sent the money back. Required when the
	// Payment being returned was recorded by hand, whichever rail its
	// Invoice is on -- returning it is a by-hand act too. On a card
	// Payment Stripe collected it is left empty, and Stripe sends the
	// money back to the card. It may name a method there only for money the
	// card refused: a Refund that failed left the money with the Practice,
	// and she returned it some other way (#4703). Stripe is not asked.
	Method PaymentMethod `json:"method,omitempty"`
	// Note is optional, and required when Method is PaymentMethodOther --
	// RecordPaymentRequest's own rule.
	Note string `json:"note,omitempty"`
}

// resolveRefundTarget is lockPaymentFor for ActRefundPayment, plus the
// act's amount bound: a Refund of more than is left to refund on the
// Payment is refused with MsgRefundExceedsPayment. Under the Payment's
// row lock, so two concurrent Refunds against one Payment serialize and
// the second reads the first's row; 00175's trigger holds the same bound
// in the database.
func resolveRefundTarget(ctx context.Context, tx *sql.Tx, invoiceID, paymentID string, amountCents int64) (lockedPayment, error) {
	target, err := lockPaymentFor(ctx, tx, ActRefundPayment, invoiceID, paymentID)
	if err != nil {
		return lockedPayment{}, err
	}
	if amountCents > target.refundable() {
		return lockedPayment{}, paymentActRefusedError{message: MsgRefundExceedsPayment}
	}
	return target, nil
}

// validateRefundMethod applies RefundPaymentRequest.Method's rule once
// the target's kind is known. It returns false after writing the 400.
// The database cannot hold this rule itself -- whether a Refund names a
// method depends on another row's kind (00115's comment).
func validateRefundMethod(w http.ResponseWriter, req RefundPaymentRequest, target lockedPayment) bool {
	if target.kind == paymentKindStripe {
		if req.Method == "" {
			return true
		}
		if target.returnableByHandCents == 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
				"method must be empty when refunding a card payment none of whose Refunds failed",
				map[string]string{fieldMethod: "Stripe returns a card payment itself, so there is no method to choose"})
			return false
		}
		if req.AmountCents > target.returnableByHandCents {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgRefundExceedsFailed, nil)
			return false
		}
	}
	if !validPaymentMethods[req.Method] {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
			`method must be "check", "bank_transfer", "cash", or "other"`,
			map[string]string{fieldMethod: "Select how the money was refunded"})
		return false
	}
	if req.Method == PaymentMethodOther && req.Note == "" {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
			`note is required when method is "other"`,
			map[string]string{"note": `Enter a note for "Other"`})
		return false
	}
	return true
}

// PostRefundPaymentHandler returns money a Client genuinely paid (#1009):
// an additive row in the append-only payments table -- never an UPDATE or
// DELETE on the Payment it returns -- with a negative amount and a
// pointer to that Payment. The Invoice stays 'paid': the money arrived
// and the bill was settled (00115's comment). This is the opposite fact
// from PostReversePaymentHandler's, which says the money never arrived and
// returns the Invoice to 'open'.
//
// A card Payment is returned through Stripe first (#3425): a Refund of its
// PaymentIntent, and nothing is written when Stripe refuses, so the whole
// Refund fails closed. The Stripe Refund's id is stored as the row's
// reference, which is what the refund.created echo is matched by. A Payment
// recorded by hand, on either kind of Invoice, is returned in DoulaCloud
// alone -- no Stripe call, because Stripe never held that money. So is what a
// card refused, once a method is named for it (#4703).
//
// Holding the Invoice row lock across the Stripe call is deliberate, not
// incidental: the Refund fires refund.created back at the Connect webhook,
// and that handler locks the same Invoice row before looking for this
// Refund's reference. It therefore waits for this transaction to commit and
// finds the row, rather than recording the same money a second time.
//
// Owner and Admin is declared at the mount, not checked here (#990's
// pattern, matching PostManualPaymentHandler and
// PostReversePaymentHandler). Must be mounted behind staffauth.Middleware.
func PostRefundPaymentHandler(clients stripemode.Pair[Client]) apierr.Endpoint[PaymentView] {
	return staffauth.HandlerOf(func(w apierr.Reply[PaymentView], r *http.Request, c staffauth.Call) {
		tx, practiceID, invoiceID, paymentID := c.Tx, c.PracticeID, c.ID("invoiceId"), c.ID("paymentId")

		var req RefundPaymentRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if req.AmountCents <= 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
				"amountCents must be greater than zero",
				map[string]string{"amountCents": "Enter an amount to refund greater than $0.00"})
			return
		}

		status, _, billingMode, engagementID, ok := requireInvoiceAtPractice(w, r, tx, practiceID, invoiceID)
		if !ok {
			return
		}
		if ok, refusal := TransitionRefund.Check(status, billingMode); !ok {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, refusal, nil)
			return
		}

		target, err := resolveRefundTarget(r.Context(), tx, invoiceID, paymentID, req.AmountCents)
		var refused paymentActRefusedError
		switch {
		case errors.Is(err, sql.ErrNoRows):
			apierr.WriteError(w, MsgPaymentNotRefundable, http.StatusNotFound)
			return
		case errors.As(err, &refused):
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, refused.message, nil)
			return
		case err != nil:
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !validateRefundMethod(w, req, target) {
			return
		}
		var stripeRefundID sql.NullString
		if target.kind == paymentKindStripe && req.Method == "" {
			id, ok := issueCardRefund(w, r, tx, clients, practiceID, paymentID, target, req.AmountCents)
			if !ok {
				return
			}
			stripeRefundID = sql.NullString{String: id, Valid: true}
		}

		var method, note sql.NullString
		if req.Method != "" {
			method = sql.NullString{String: string(req.Method), Valid: true}
		}
		if req.Note != "" {
			note = sql.NullString{String: req.Note, Valid: true}
		}

		refundedAt := clock.Now(r.Context()).UTC()
		var refundID string
		var createdAt time.Time
		if err := tx.QueryRowContext(r.Context(),
			`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id, method, note, stripe_payment_reference)
			 VALUES ($1, $2, $3, 'refund', $4, $5, $6, $7) RETURNING id, created_at`,
			invoiceID, -req.AmountCents, refundedAt, paymentID, method, note, stripeRefundID,
		).Scan(&refundID, &createdAt); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if err := recordRefundActivity(r.Context(), tx, practiceID, engagementID, invoiceID, paymentID, refundID, -req.AmountCents, method, activity.StaffActor(c.StaffID), ""); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		view := PaymentView{
			ID:              refundID,
			InvoiceID:       invoiceID,
			Kind:            PaymentRefund,
			AmountCents:     -req.AmountCents,
			Method:          PaymentMethod(method.String),
			TargetPaymentID: &paymentID,
			PaidAt:          refundedAt,
			CreatedAt:       createdAt,
		}
		if note.Valid {
			view.Note = &note.String
		}
		w.JSON(http.StatusCreated, view)
	}, staffauth.PathID("invoice", "invoiceId"), staffauth.PathID("payment", "paymentId"))
}

// issueCardRefund asks Stripe to return amountCents of a card Payment's
// PaymentIntent, and reports the Refund's id. It returns false after writing
// the refusal. The idempotency key names the Payment, what it has already
// returned and how many of its Refunds failed, so a retry of one Refund finds
// the first one's Stripe Refund rather than making a second, and the next
// Refund against the same Payment gets a key of its own. Without the failures
// a Refund made again after one failed would repeat the failed one's key, and
// Stripe would answer with that Refund instead of making another (#1410).
func issueCardRefund(w http.ResponseWriter, r *http.Request, tx *sql.Tx, clients stripemode.Pair[Client], practiceID, paymentID string, target lockedPayment, amountCents int64) (string, bool) {
	var accountID, paymentIntentID string
	var forTesting bool
	var failedRefunds int
	if err := tx.QueryRowContext(r.Context(),
		`SELECT COALESCE(pr.stripe_connect_account_id, ''), COALESCE(p.stripe_payment_reference, ''), pr.for_testing, `+paymentstanding.FailedRefundsExpr+`
		   FROM payments p, practices pr
		  WHERE p.id = $1 AND pr.id = $2`,
		paymentID, practiceID,
	).Scan(&accountID, &paymentIntentID, &forTesting, &failedRefunds); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", false
	}
	key := fmt.Sprintf("refund-%s-%d-%d-%d", paymentID, target.refundedCents, failedRefunds, amountCents)
	var refundID string
	var err error
	if accountID == "" || paymentIntentID == "" {
		err = errors.New("payments: card payment has no connected account or PaymentIntent to refund")
	} else {
		refundID, err = clients.For(forTesting).CreateRefund(r.Context(), accountID, paymentIntentID, amountCents, key)
	}
	if err != nil {
		log.Printf("payments: refund payment %s: %v", paymentID, err)
		apierr.WriteError(w, MsgStripeRefundFailed, http.StatusBadGateway)
		return "", false
	}
	return refundID, true
}

// diffKeyRefundID is the Refund an entry is about, on payment_refunded and
// payment_refund_failed, so a reader can pair the two.
const diffKeyRefundID = "refundId"

// recordRefundActivity writes a payment_refunded entry: who, when (the
// row's own created_at), against which Payment, and how much -- the
// audit trail #1009 asks for. method rides along when there is one, so
// the log answers "how did the money go back" too. The note never does:
// PostManualPaymentHandler's diff excludes a note the same way, so a
// personal-data field lives only in the one column the erasure sweep
// reaches (client.redactPaymentNotes).
func recordRefundActivity(ctx context.Context, tx *sql.Tx, practiceID, engagementID, invoiceID, targetPaymentID, refundID string, amountCents int64, method sql.NullString, actor activity.Actor, origin string) error {
	fields := map[string]any{diffKeyAmountCents: amountCents, "targetPaymentId": targetPaymentID, diffKeyRefundID: refundID}
	if method.Valid {
		fields[fieldMethod] = method.String
	}
	if origin != "" {
		fields["origin"] = origin
	}
	diff, err := json.Marshal(fields)
	if err != nil {
		// coverage:ignore reason: a map of strings and an int64 always marshals cleanly, not exercised by unit tests
		return fmt.Errorf("payments: marshal refund activity: %w", err)
	}
	if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, actor, activity.ActionPaymentRefunded, diff, activity.About(activity.DiffKeyInvoiceID, invoiceID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: record refund activity: %w", err)
	}
	return nil
}
