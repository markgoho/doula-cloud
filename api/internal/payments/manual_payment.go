package payments

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/paymentmethod"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/stripemode"
)

// PaymentMethod is the closed set of ways a manually recorded Payment
// (#271) arrived. PaymentMethodOther requires a note -- see
// RecordPaymentRequest's own doc comment.
type PaymentMethod = paymentmethod.PaymentMethod

// The four values PaymentMethod takes.
const (
	PaymentMethodCheck        = paymentmethod.Check
	PaymentMethodBankTransfer = paymentmethod.BankTransfer
	PaymentMethodCash         = paymentmethod.Cash
	PaymentMethodOther        = paymentmethod.Other
)

var validPaymentMethods = map[PaymentMethod]bool{
	PaymentMethodCheck:        true,
	PaymentMethodBankTransfer: true,
	PaymentMethodCash:         true,
	PaymentMethodOther:        true,
}

// paidOnLayout is the date-only form PaidOn is read in -- GOV.UK's "known
// date" pattern (#404: a chosen instant, not memorized, the same
// reasoning behind every other TextInput type="date" in this codebase),
// so the wire form matches what type="date" posts.
const paidOnLayout = "2006-01-02"

// MsgInvoiceNotOpen is the refusal for recording a Payment, voiding, or
// writing off an Invoice that is not currently 'open' -- a draft never
// reached anybody, a void one was canceled, an uncollectible one was
// already written off, and an already-paid one would double-count.
const MsgInvoiceNotOpen = "This Invoice is not open, so nothing can be recorded or changed against it."

// MsgPaymentOnItsWay refuses recording a Payment by hand while a payment
// on the Invoice is on its way (#2381): the bank debit may still clear,
// and the Client would have paid twice.
const MsgPaymentOnItsWay = "A payment on this Invoice is on its way, so you cannot record one by hand. It will read Paid once the bank payment clears, or you can record one if it does not go through."

// MsgPaymentOnItsWayCannotEnd is MsgPaymentOnItsWay for voiding and writing
// off (#3426): the payment may still clear, and ending the Invoice would
// leave the Client's money on it.
const MsgPaymentOnItsWayCannotEnd = "A payment on this Invoice is on its way, so you cannot void or write it off. It will read Paid once the payment clears, or you can try again if it does not go through."

// MsgCardPaymentUnreachable is the refusal when Stripe could not be asked
// about, or told to cancel, the Invoice's card payment (#3426): with it
// unsettled a Client could still pay, so nothing is recorded.
const MsgCardPaymentUnreachable = "We could not reach the card payment on this Invoice. Try again."

// MsgInvoiceNotPaid refuses reversing a Payment against an Invoice that is
// not currently 'paid' (#945) -- there is nothing to undo.
const MsgInvoiceNotPaid = "This Invoice is not paid, so there is nothing to reverse."

// MsgPaymentNotReversible refuses a reversal target that is not a
// manually recorded Payment belonging to :invoiceId -- either a Payment
// this Invoice never had, a Stripe-collected one (out of scope: refunded
// through Stripe's own refund object instead), or a reversal row itself
// (a reversal cannot itself be reversed).
const MsgPaymentNotReversible = "This Payment cannot be reversed."

// MsgPaymentAlreadyReversed refuses reversing a Payment a second time --
// a reversal row already targets it.
const MsgPaymentAlreadyReversed = "This Payment has already been reversed."

const msgInvoiceNotFound = "invoice not found"

// RecordPaymentRequest is the body of a POST to PostManualPaymentHandler.
// The amount is never supplied -- it is always the Invoice's own
// amount_cents (#271: partial payments stay out of the model).
type RecordPaymentRequest struct {
	Method PaymentMethod `json:"method"`
	// Note is optional for every method, and required when Method is
	// PaymentMethodOther.
	Note string `json:"note,omitempty"`
	// PaidOn is the date the recorder says the money arrived, in
	// paidOnLayout form. It may precede the Invoice's own creation (a
	// deposit that can arrive early) but never the future.
	PaidOn string `json:"paidOn"`
}

// PaymentView is one payments row -- a manually recorded Payment (as
// returned by PostManualPaymentHandler), its reversal (#945, as returned
// by PostReversePaymentHandler), or a Refund of it (#1009, as returned by
// PostRefundPaymentHandler). TargetPaymentID is set on the two kinds that
// point at another Payment, a reversal and a Refund; Reason only on a
// reversal; Method and Note on a manually recorded Payment and on a
// Refund that the Practice sent back herself.
type PaymentView struct {
	ID        string `json:"id"`
	InvoiceID string `json:"invoiceId"`
	// Kind is the payments row's own kind -- "manual", "reversal" or
	// "refund" for a row this package's handlers return -- so a caller
	// never has to infer a Refund from the sign of AmountCents, which it
	// shares with a reversal.
	Kind            PaymentKind   `json:"kind"`
	AmountCents     int64         `json:"amountCents"`
	Method          PaymentMethod `json:"method,omitempty"`
	Note            *string       `json:"note,omitempty"`
	TargetPaymentID *string       `json:"targetPaymentId,omitempty"`
	Reason          *string       `json:"reason,omitempty"`
	PaidAt          time.Time     `json:"paidAt"`
	CreatedAt       time.Time     `json:"createdAt"`
}

// resolveInvoiceForPractice locks :invoiceId's row FOR UPDATE within
// practiceID, returning its current status, amount, billing mode and the
// Engagement it hangs off of -- the
// shared prologue for recording a Payment, voiding, and writing off, all
// of which must see and hold the row's true current state against a
// concurrent webhook or a second request racing the same Invoice.
// sql.ErrNoRows when the Invoice does not exist, or is not this
// Practice's (RLS already scopes the read; the WHERE clause is app-layer
// redundancy on top of it, the same belt-and-braces every other handler
// in this package applies).
func resolveInvoiceForPractice(ctx context.Context, tx *sql.Tx, practiceID, invoiceID string) (status invoicestatus.Status, amountCents int64, billingMode BillingMode, engagementID string, err error) {
	err = tx.QueryRowContext(ctx,
		`SELECT i.status, i.amount_cents, i.billing_mode, e.id
		   FROM invoices i
		   JOIN contracts c ON c.id = i.contract_id
		   JOIN engagements e ON e.id = c.engagement_id
		  WHERE i.id = $1 AND i.practice_id = $2
		  FOR UPDATE OF i`,
		invoiceID, practiceID,
	).Scan(&status, &amountCents, &billingMode, &engagementID)
	// coverage:ignore reason: the sql.ErrNoRows branch is exercised by unit tests; a non-ErrNoRows DB failure here is not
	if err != nil {
		return "", 0, "", "", fmt.Errorf("payments: resolve invoice for practice: %w", err)
	}
	return status, amountCents, billingMode, engagementID, nil
}

// requireInvoiceAtPractice is resolveInvoiceForPractice for a handler: an
// Invoice that is not this Practice's is a 404 and any other failure a
// 500, written here.
func requireInvoiceAtPractice(w http.ResponseWriter, r *http.Request, tx *sql.Tx, practiceID, invoiceID string) (status invoicestatus.Status, amountCents int64, billingMode BillingMode, engagementID string, ok bool) {
	status, amountCents, billingMode, engagementID, err := resolveInvoiceForPractice(r.Context(), tx, practiceID, invoiceID)
	if errors.Is(err, sql.ErrNoRows) {
		apierr.WriteError(w, msgInvoiceNotFound, http.StatusNotFound)
		return "", 0, "", "", false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", 0, "", "", false
	}
	return status, amountCents, billingMode, engagementID, true
}

// paidOnAfterPracticeToday reports whether paidOn is later than the
// Practice's own calendar day at instant at, in loc -- the Practice's
// stated zone (ADR-0036, #1167). paidOn is always parsed in paidOnLayout
// form, at UTC midnight, as Day.Time is, so the two compare as plain
// calendar dates rather than instants.
func paidOnAfterPracticeToday(paidOn, at time.Time, loc *time.Location) bool {
	return paidOn.After(practicetimezone.DayOf(at, loc).Time())
}

// DateNoun is the words a by-hand record form's date control is labeled
// with, so a refusal of that date names it the way the form does: an
// Invoice's Payment asks for the "date received", a Fee Payment (#2271)
// for the "date paid".
type DateNoun string

// The two DateNoun values.
const (
	DateReceived DateNoun = "date received"
	DatePaid     DateNoun = "date paid"
)

// ReadRecordPaymentRequest decodes and checks a by-hand record's method,
// note and date: the questions a Payment recorded against an Invoice
// (#271) and a Fee Payment (#2271) both ask, refused the same way and
// keyed by the same `details` fields so one form reads either refusal.
// On a refusal it writes the response and returns false.
func ReadRecordPaymentRequest(w http.ResponseWriter, r *http.Request, tx *sql.Tx, practiceID string, dateNoun DateNoun) (RecordPaymentRequest, time.Time, bool) {
	var req RecordPaymentRequest
	if !apierr.DecodeJSON(w, r, &req) {
		return req, time.Time{}, false
	}
	if !validPaymentMethods[req.Method] {
		// Write, not WriteFieldError: the details value opens with
		// "Select", not "method" -- the wire's own name for the field
		// -- so it genuinely differs from the summary Message, which
		// stays exactly as it was (#1037, #1189). The details value is
		// the payment form's own empty-Method words (#1913): the form
		// opens with no method chosen, so an absent method is the
		// likeliest way here, and both places say the same thing.
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
			`method must be "check", "bank_transfer", "cash", or "other"`,
			map[string]string{fieldMethod: "Select how the payment was made"})
		return req, time.Time{}, false
	}
	if req.Method == PaymentMethodOther && req.Note == "" {
		// The details value matches RecordPaymentForm.svelte's own
		// client-side check for this exact condition rather than opening
		// with "note", the wire's own name for the field (#1189). The
		// summary Message a caller reads is left exactly as it was
		// (#1037).
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
			`note is required when method is "other"`,
			map[string]string{"note": `Enter a note for "Other"`})
		return req, time.Time{}, false
	}
	paidOn, err := time.Parse(paidOnLayout, req.PaidOn)
	if err != nil {
		// Write, not WriteFieldError: the details value opens with the
		// noun on the form's own date control, not "paidOn" -- so it
		// genuinely differs from the summary Message, which stays
		// exactly as it was (#1037, #1189).
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
			"paidOn must be a date in YYYY-MM-DD form",
			map[string]string{"paidOn": "Enter the " + string(dateNoun) + " as a real date, like 2027-04-23"})
		return req, time.Time{}, false
	}
	// The zone comes from practicetimezone, which owns it for every
	// calendar-day comparison in the BFF (#1166): visit.DeriveType was
	// the first reader, this guard is the second (#1167, ADR-0036).
	zone, err := practicetimezone.Load(r.Context(), tx, practiceID)
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return req, time.Time{}, false
	}
	if paidOnAfterPracticeToday(paidOn, clock.Now(r.Context()), zone) {
		// The details value names no calendar day -- not "today", not a
		// date (#1062). That choice is what keeps this wording correct
		// across #1167's own change of comparison: it named no day when
		// the comparison ran against UTC's, and still names none now
		// that it runs against the Practice's own. Write, not
		// WriteFieldError: the details value opens with "The date",
		// matching RecordPaymentForm.svelte's own client-side check for
		// this exact condition, rather than "paidOn", the wire's own
		// name for the field -- so it genuinely differs from the
		// summary Message, which stays exactly as it was (#1189).
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
			"paidOn cannot be in the future",
			map[string]string{"paidOn": "The date cannot be in the future"})
		return req, time.Time{}, false
	}
	return req, paidOn, true
}

// PostManualPaymentHandler records a Payment that did not come through
// Stripe (#271) -- Owner and Admin only, matching ADR-0008's
// Contract-money read row. Accepted only against an 'open' Invoice, for
// its full amount; refused on draft, void, uncollectible, or an Invoice
// already paid. It first looks at the Invoice's stored PaymentIntent
// (settleWithoutCard, #3426): a payment on its way is refused, an unfinished
// PaymentIntent is canceled, and Stripe being unreachable fails the whole
// record closed -- nothing is saved. Must be mounted behind
// staffauth.Middleware.
//
// Owner and Admin is declared at the mount, not checked here (#990,
// following #970's own move for Contract writes): the handler no longer
// calls staffauth.RequireOwnerOrAdmin, because a Doula is refused by the
// gate before this runs. Widening or narrowing this route means editing
// its ir.ReplayableGated role list in mount.go.
func PostManualPaymentHandler(clients stripemode.Pair[Client]) apierr.Endpoint[PaymentView] {
	return staffauth.HandlerOf(func(w apierr.Reply[PaymentView], r *http.Request, c staffauth.Call) {
		tx, practiceID, invoiceID := c.Tx, c.PracticeID, c.ID("invoiceId")

		req, paidOn, ok := ReadRecordPaymentRequest(w, r, tx, practiceID, DateReceived)
		if !ok {
			return
		}

		status, amountCents, billingMode, engagementID, ok := requireInvoiceAtPractice(w, r, tx, practiceID, invoiceID)
		if !ok {
			return
		}
		if ok, refusal := TransitionRecordPayment.Check(status, billingMode); !ok {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, refusal, nil)
			return
		}
		refused, err := settleWithoutCard(r.Context(), tx, clients, invoiceID, MsgPaymentOnItsWay)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if refused != nil {
			refused.write(w)
			return
		}

		var note sql.NullString
		if req.Note != "" {
			note = sql.NullString{String: req.Note, Valid: true}
		}

		var paymentID string
		var createdAt time.Time
		if err := tx.QueryRowContext(r.Context(),
			`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, method, note)
			 VALUES ($1, $2, $3, 'manual', $4, $5) RETURNING id, created_at`,
			invoiceID, amountCents, paidOn, string(req.Method), note,
		).Scan(&paymentID, &createdAt); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := moveInvoice(r.Context(), tx, invoiceID, TransitionRecordPayment, `, paid_at = $3`, paidOn); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if !recordEngagementActivity(w, r, c, engagementID, invoiceID, activity.ActionPaymentRecorded,
			map[string]any{fieldMethod: string(req.Method), diffKeyAmountCents: amountCents}) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}

		view := PaymentView{
			ID:          paymentID,
			InvoiceID:   invoiceID,
			Kind:        PaymentManual,
			AmountCents: amountCents,
			Method:      req.Method,
			PaidAt:      paidOn,
			CreatedAt:   createdAt,
		}
		if note.Valid {
			view.Note = &note.String
		}
		w.JSON(http.StatusCreated, view)
	}, staffauth.PathID("invoice", "invoiceId"))
}

// recordEngagementActivity records action on engagementID in the acting
// Staff member's name, with fields as its diff when there are any. On a
// failure it writes the 500 itself and returns false.
func recordEngagementActivity(w http.ResponseWriter, r *http.Request, c staffauth.Call, engagementID, invoiceID string, action activity.EngagementAction, fields map[string]any) bool {
	var diff jsontext.Value
	if fields != nil {
		var err error
		diff, err = json.Marshal(fields)
		if err != nil {
			// coverage:ignore reason: a map of strings and int64s always marshals cleanly, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return false
		}
	}
	if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, engagementID, activity.StaffActor(c.StaffID), action, diff, activity.About(activity.DiffKeyInvoiceID, invoiceID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	return true
}

// InvoiceTransitionView is what void/write-off return: the Invoice's new
// status.
type InvoiceTransitionView struct {
	Status string `json:"status"`
}

// transitionByHandInvoice is PostVoidInvoiceHandler and
// PostWriteOffInvoiceHandler's shared body -- both are the same shape of
// act (an Owner or Admin moves a by-hand, still-open Invoice to a
// terminal status that is not 'paid') and differ only in the declared
// Transition they make (TransitionVoid, TransitionWriteOff) and the
// Activity action they record.
//
// Owner and Admin is declared at each caller's own mount line, not
// checked here (#990, following #970's own move for Contract writes):
// this shared body no longer calls staffauth.RequireOwnerOrAdmin,
// because a Doula is refused by the gate before either PostVoidInvoiceHandler
// or PostWriteOffInvoiceHandler ever runs. Widening or narrowing either
// route means editing its own ir.ExemptGated role list in mount.go.
func transitionByHandInvoice(clients stripemode.Pair[Client], t InvoiceTransition, action activity.EngagementAction) apierr.Endpoint[InvoiceTransitionView] {
	return staffauth.HandlerOf(func(w apierr.Reply[InvoiceTransitionView], r *http.Request, c staffauth.Call) {
		refused, err := endInvoice(r.Context(), clients, c, c.ID("invoiceId"), t, action)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if refused != nil {
			refused.write(w)
			return
		}
		w.JSON(http.StatusOK, InvoiceTransitionView{Status: string(t.To)})
	}, staffauth.PathID("invoice", "invoiceId"))
}

// endInvoice is the one way an Invoice is voided or written off: its own
// routes and a Contract's void (VoidWithContract, #4433) both make the move
// here. A refusal has written nothing to the Invoice.
func endInvoice(ctx context.Context, clients stripemode.Pair[Client], c staffauth.Call, invoiceID string, t InvoiceTransition, action activity.EngagementAction) (*invoiceRefusal, error) {
	status, _, billingMode, engagementID, err := resolveInvoiceForPractice(ctx, c.Tx, c.PracticeID, invoiceID)
	if errors.Is(err, sql.ErrNoRows) {
		return &invoiceRefusal{status: http.StatusNotFound, code: apierr.CodeNotFound, message: msgInvoiceNotFound}, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	if ok, refusal := t.Check(status, billingMode); !ok {
		return &invoiceRefusal{status: http.StatusConflict, code: apierr.CodeFailedPrecondition, message: refusal}, nil
	}
	if refused, err := settleWithoutCard(ctx, c.Tx, clients, invoiceID, MsgPaymentOnItsWayCannotEnd); refused != nil || err != nil {
		return refused, err
	}
	if err := moveInvoice(ctx, c.Tx, invoiceID, t, ``); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	if err := activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, engagementID, activity.StaffActor(c.StaffID), action, nil, activity.About(activity.DiffKeyInvoiceID, invoiceID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("payments: record %s: %w", t.Name, err)
	}
	return nil, nil //nolint:nilnil // no refusal and no failure is the move having been made
}

// PostVoidInvoiceHandler moves a still-open Invoice to 'void' (#271) -- for
// a mistyped amount or an Invoice raised in error, never a Payment
// reversal. Refused on an Invoice that is not 'open', and held for a payment
// on its way (settleWithoutCard). Must be mounted behind staffauth.Middleware.
func PostVoidInvoiceHandler(clients stripemode.Pair[Client]) http.Handler {
	return transitionByHandInvoice(clients, TransitionVoid, activity.ActionInvoiceVoided)
}

// PostWriteOffInvoiceHandler moves a still-open Invoice to
// 'uncollectible' (#271) -- the Practice giving up on ever collecting it,
// never a Payment reversal. Refused on an Invoice that is not 'open', and
// held for a payment on its way (settleWithoutCard). Must be mounted behind
// staffauth.Middleware.
func PostWriteOffInvoiceHandler(clients stripemode.Pair[Client]) http.Handler {
	return transitionByHandInvoice(clients, TransitionWriteOff, activity.ActionInvoiceWrittenOff)
}

// MsgRefundedPaymentCannotBeReversed refuses reversing a Payment money has
// already been returned against (#1009). A reversal says the money never
// arrived and puts the Client back in debt for it; saying that about
// money the Practice has since sent back to her would bill her again for
// what she was just given. The Refund is the record to correct, if one
// was wrong.
const MsgRefundedPaymentCannotBeReversed = "Money has already been returned against this Payment, so it cannot be reversed."

// ReversePaymentRequest is the body of a POST to
// PostReversePaymentHandler. Reason is always required -- unlike a
// recorded Payment's own optional note, undoing one always needs a stated
// why (#945's own Activity-log acceptance criterion).
type ReversePaymentRequest struct {
	Reason string `json:"reason"`
}

// PostReversePaymentHandler reverses one manually recorded Payment (#945):
// an additive row in the same append-only payments table -- never an
// UPDATE or DELETE on the original -- that nets the original's amount to
// zero and returns its Invoice to 'open' once nothing covers it any more.
// What the Payment must be is ActReversePayment's: a by-hand one (a card
// Payment, a reversal or a Refund row is MsgPaymentNotReversible, as a
// nonexistent id is), standing Live -- not already reversed
// (MsgPaymentAlreadyReversed) and with no money gone back against it
// (MsgRefundedPaymentCannotBeReversed). lockPaymentFor asks it under the
// Payment's row lock; payments_one_reversal_per_payment (00115) and
// 00175's trigger refuse the same rows in the database.
//
// Refused against an Invoice that is not currently 'paid' (MsgInvoiceNotPaid),
// on whichever mode it was raised under. It sends nothing to Stripe: a card
// Payment is refunded, never reversed (#3426). Must be mounted behind
// staffauth.Middleware.
//
// Owner and Admin is declared at the mount, not checked here (#990's
// pattern, matching PostManualPaymentHandler above): widening or
// narrowing this route means editing its ir.ReplayableGated role list in
// mount.go.
func PostReversePaymentHandler() apierr.Endpoint[PaymentView] {
	return staffauth.HandlerOf(func(w apierr.Reply[PaymentView], r *http.Request, c staffauth.Call) {
		tx, practiceID, invoiceID, paymentID := c.Tx, c.PracticeID, c.ID("invoiceId"), c.ID("paymentId")

		var req ReversePaymentRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if req.Reason == "" {
			// Write, not WriteFieldError: the details value matches
			// InvoiceSection.svelte's own client-side check for this exact
			// condition rather than opening with "reason", the wire's own
			// name for the field -- so it genuinely differs from the
			// summary Message, which stays exactly as it was (#1189).
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
				"reason cannot be blank",
				map[string]string{"reason": "Enter a reason for reversing this payment"})
			return
		}

		status, _, billingMode, engagementID, ok := requireInvoiceAtPractice(w, r, tx, practiceID, invoiceID)
		if !ok {
			return
		}
		if ok, refusal := TransitionReversePayment.Check(status, billingMode); !ok {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, refusal, nil)
			return
		}

		target, err := lockPaymentFor(r.Context(), tx, ActReversePayment, invoiceID, paymentID)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, MsgPaymentNotReversible, http.StatusNotFound)
			return
		}
		if refused, ok := errors.AsType[paymentActRefusedError](err); ok {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, refused.message, nil)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		reversedAt := clock.Now(r.Context()).UTC()
		var reversalID string
		var createdAt time.Time
		if err := tx.QueryRowContext(r.Context(),
			`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id, reason)
			 VALUES ($1, $2, $3, 'reversal', $4, $5) RETURNING id, created_at`,
			invoiceID, -target.amountCents, reversedAt, paymentID, req.Reason,
		).Scan(&reversalID, &createdAt); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := moveInvoice(r.Context(), tx, invoiceID, TransitionReversePayment, `, paid_at = NULL`); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// reason is deliberately excluded from this diff -- PostManualPaymentHandler's
		// own diff excludes note the same way, so a personal-data-bearing
		// field never lands anywhere but the one column the erasure sweep
		// (client.redactPaymentReasons) actually reaches.
		if !recordEngagementActivity(w, r, c, engagementID, invoiceID, activity.ActionPaymentReversed,
			map[string]any{diffKeyAmountCents: -target.amountCents, "targetPaymentId": paymentID}) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}

		view := PaymentView{
			ID:              reversalID,
			InvoiceID:       invoiceID,
			Kind:            PaymentReversal,
			AmountCents:     -target.amountCents,
			TargetPaymentID: &paymentID,
			Reason:          &req.Reason,
			PaidAt:          reversedAt,
			CreatedAt:       createdAt,
		}
		w.JSON(http.StatusCreated, view)
	}, staffauth.PathID("invoice", "invoiceId"), staffauth.PathID("payment", "paymentId"))
}
