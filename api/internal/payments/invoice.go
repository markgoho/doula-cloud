package payments

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"reflect"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/invoicenotice"
	"doula-cloud/api/internal/invoicereminder"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/overdue"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

// invoicePageSize is the fixed number of Invoices GetInvoicesHandler
// returns per page -- mirrors message.pageSize's "fixed size is enough
// for paginated to be true" reasoning.
const invoicePageSize = 30

// fieldMethod is the wire and diff name of a Payment's or a Refund's
// method -- a field-error key on a 400 and a key in an Activity diff.
// Named once because #1009 gave it a second writer.
const fieldMethod = "method"

// InvoiceView is one Invoice, as returned by both PostInvoiceHandler (the
// row just created) and GetInvoicesHandler (a page of existing rows).
//
// Reference and BillingMode are #271's additions: Reference is a
// human-readable identifier a check "for invoice ___" can be matched
// against on paper (a by-hand Invoice's own per-Practice sequence, or
// Stripe's own `number`), and BillingMode says which rail the Invoice was
// born on -- an Invoice keeps the rail it was raised under even if the
// Practice's own billing_mode later changes, so this is read off the row
// itself, never off the Practice's current setting.
type InvoiceView struct {
	ID          string    `json:"id"`
	ContractID  string    `json:"contractId"`
	Status      string    `json:"status"`
	AmountCents int64     `json:"amountCents"`
	Currency    string    `json:"currency"`
	CreatedAt   time.Time `json:"createdAt"`
	// PaidOn (#1965) is the calendar day this Invoice was paid, in
	// YYYY-MM-DD form, absent while it is not paid: the day the recorder
	// typed for a by-hand Payment, or the day Stripe's instant falls on in
	// the Practice's zone for a card one (invoicePaidOn). The instant
	// itself stays on the row and on the payments row, for the audit
	// trail; a screen prints a day.
	PaidOn *string `json:"paidOn,omitempty"`
	// DueOn (#768, #1965) is the calendar day this Invoice falls due, in
	// YYYY-MM-DD form: the day its stored due_at falls on in the
	// Practice's zone. due_at is written onto the row when the Invoice is
	// raised from the Practice's payment terms of that moment, so
	// changing the terms later never moves an Invoice already billed.
	DueOn string `json:"dueOn"`
	// RaisedOn (#2146) is the calendar day this Invoice was raised, in
	// YYYY-MM-DD form: the day CreatedAt falls on in the Practice's zone,
	// so an Owner and a contractor on one Engagement read the same Raised
	// day for the same Invoice, whatever zone each reads it in.
	RaisedOn    string      `json:"raisedOn"`
	Reference   string      `json:"reference"`
	BillingMode BillingMode `json:"billingMode"`
	// ActivePaymentID (#945) is the one Payment currently covering this
	// Invoice, if any -- nil unless the Invoice is 'paid' by a row nothing
	// has reversed. What the two acts that name a specific Payment need in
	// their own path: PostReversePaymentHandler's :paymentId and, since
	// #1009, PostRefundPaymentHandler's. A Stripe-collected ('stripe' kind)
	// Payment appears here too as of #1009, because a Refund can reach one;
	// reversal cannot, and refuses a Stripe-backed Invoice at its own gate
	// rather than relying on this column to hide it.
	ActivePaymentID *string `json:"activePaymentId,omitempty"`
	// ActivePaymentKind (#1009) is that Payment's kind -- "stripe" for a
	// card Payment Stripe collected, "manual" for one recorded by hand --
	// set whenever ActivePaymentID is. A Refund of each asks a different
	// question (a method for a by-hand one; a warning that Stripe keeps
	// its fee for a card one), and a Stripe-backed Invoice can carry
	// either, so the rail alone cannot tell a screen which to ask.
	ActivePaymentKind ActivePaymentKind `json:"activePaymentKind,omitempty"`
	// ActivePaymentMethod and ActivePaymentNote (#2241) are how a by-hand
	// Payment was made and what its recorder wrote, set only when
	// ActivePaymentKind is "manual", so the Invoice can answer "how was
	// this paid?". Never on a contractor's row (contractorInvoiceRows) nor
	// the Client's, which carries the method and never the note (#981).
	ActivePaymentMethod PaymentMethod `json:"activePaymentMethod,omitempty"`
	ActivePaymentNote   string        `json:"activePaymentNote,omitempty"`
	// RefundedCents (#1009) is how much of this Invoice has gone back to
	// the Client, as a positive number -- 0 when none has. The Invoice's
	// own status says nothing about it and deliberately never will: a
	// refunded Invoice stays 'paid', exactly as Stripe's own does
	// (00115_payment_refund.sql), so this field is the only thing that
	// answers "is this Client owed money back".
	RefundedCents int64 `json:"refundedCents"`
	// RefundableCents is how much a Staff member may still return against
	// ActivePaymentID -- what is left on it, when the Invoice and the
	// Payment are where TransitionRefund and ActRefundPayment start from --
	// and 0 when there is nothing to return. Reversible is whether
	// TransitionReversePayment and ActReversePayment both admit reversing
	// it. The routes ask the same two declarations, so a screen that offers
	// "Refund payment" and "Reverse payment" from these offers exactly what
	// the routes would take (paymentActsOpen).
	RefundableCents int64 `json:"refundableCents"`
	Reversible      bool  `json:"reversible"`
	// RefundableByHandCents is how much of RefundableCents may go back some
	// way other than the card that paid, because the card refused it
	// (#4703). 0 for a Payment recorded by hand, whose Refunds are all by hand.
	RefundableByHandCents int64 `json:"refundableByHandCents,omitzero"`
	// DaysOverdue (#2122) is how many whole Practice days this Invoice is
	// past DueOn, and 0 when it is not overdue, not open, or has a payment
	// on its way (PaymentProcessing, which a screen reads first): counted by
	// overdue.Days at the request's one instant, the same rule and the
	// same count PracticeInvoiceView.DaysOverdue and a contractor's row
	// carry, so one Invoice reads Overdue on every Staff screen or on
	// none. A screen reads Overdue from it and never judges lateness
	// itself.
	DaysOverdue int `json:"daysOverdue"`
	// PaymentProcessing (#2225) is true while a payment on this open
	// Invoice is on its way -- a bank debit, for days -- and false
	// otherwise. The status stays open, as Stripe keeps it
	// (paymentProcessingExpr).
	PaymentProcessing bool `json:"paymentProcessing"`
	// MedicaidOverrideActivityID (#3478) is the Activity entry in which an
	// Owner or an Admin stated the Invoice is for a service Medicaid does not cover,
	// absent on every Invoice raised the ordinary way. Sent on the raising
	// response.
	MedicaidOverrideActivityID string `json:"medicaidOverrideActivityId,omitempty"`
	// HoursCents and Visits (#4285) are on an Invoice filled in from hours
	// worked: what the hours came to at the Contract's rates, and the Visits
	// it covers. AmountCents can differ, held to what was left to bill or
	// changed by hand. Staff only: ClientInvoiceView has neither.
	HoursCents *int64         `json:"hoursCents,omitempty"`
	Visits     []InvoiceVisit `json:"visits,omitempty"`
	InvoiceStamps
	InvoiceReminding
}

// ContractorInvoiceView is one Invoice as a contractor Doula reads it on an
// Engagement she holds a granted attachment on (#2094, ADR-0008's
// amendment of 2026-10-26): when it was raised, when it falls due, when it
// was paid, and where it stands. It is a separate struct from InvoiceView,
// not InvoiceView with its money left empty, so no amount, currency,
// Payment or Refund can reach her by a field someone forgets to blank.
// Its money is the Practice's price, and she reads only her own fee.
type ContractorInvoiceView struct {
	ID     string `json:"id"`
	Status string `json:"status"`
	// RaisedOn is the day the Invoice was raised, YYYY-MM-DD in the
	// Practice's zone: the date a contractor checks before she raises
	// another, so she does not bill a Client twice.
	RaisedOn string  `json:"raisedOn"`
	DueOn    string  `json:"dueOn"`
	PaidOn   *string `json:"paidOn,omitempty"`
	// DaysOverdue is the count InvoiceView.DaysOverdue carries, copied
	// rather than counted again (#2122): 0 unless the Invoice is open and
	// past its due day.
	DaysOverdue int `json:"daysOverdue"`
	// PaymentProcessing is InvoiceView's own (#2225): a status, never an
	// amount, so hers to read under ADR-0008's #2094 amendment.
	PaymentProcessing bool `json:"paymentProcessing"`
	// Visits is InvoiceView's own: hours and no money.
	Visits []InvoiceVisit `json:"visits,omitempty"`
}

// ContractorInvoicesResponse is GetInvoicesHandler's 200 for a contractor
// Doula (#2094): the same cursor envelope as ListInvoicesResponse, holding
// ContractorInvoiceView rows.
type ContractorInvoicesResponse struct {
	Items      []ContractorInvoiceView `json:"items"`
	NextCursor *string                 `json:"nextCursor,omitempty"`
	HasMore    bool                    `json:"hasMore"`
	// HasUnbilled says only whether any of the Contract's price is left to
	// bill, never how much: she may raise an Invoice and may not read the
	// price (ADR-0008).
	HasUnbilled bool `json:"hasUnbilled"`
	// SoldByTheHour and LastReminders are ListInvoicesResponse's own.
	SoldByTheHour bool                     `json:"soldByTheHour"`
	LastReminders []invoicereminder.Timing `json:"lastReminders"`
	// OpenCount and OverdueCount (#2991) are how many of the Engagement's
	// Invoices are open and how many of those are overdue, over all of them
	// rather than this page, and NextDueOn is the earliest due day among the
	// open ones not yet overdue (YYYY-MM-DD, absent where none). Counts and a
	// day, never an amount (ADR-0008).
	OpenCount    int     `json:"openCount"`
	OverdueCount int     `json:"overdueCount"`
	NextDueOn    *string `json:"nextDueOn,omitempty"`
}

// contractorInvoiceRows is items with every money field left behind:
// each row is built field by field from what ContractorInvoiceView holds.
func contractorInvoiceRows(items []InvoiceView) []ContractorInvoiceView {
	rows := make([]ContractorInvoiceView, 0, len(items))
	for _, it := range items {
		rows = append(rows, ContractorInvoiceView{
			ID:                it.ID,
			Status:            it.Status,
			RaisedOn:          it.RaisedOn,
			DueOn:             it.DueOn,
			PaidOn:            it.PaidOn,
			DaysOverdue:       it.DaysOverdue,
			PaymentProcessing: it.PaymentProcessing,
			Visits:            it.Visits,
		})
	}
	return rows
}

// CreateInvoiceRequest is the body of a POST to PostInvoiceHandler.
// An Invoice bills part or all of the Contract it is raised against
// (#2829): AmountCents names how much, and a request that names none
// bills everything the Contract has not yet billed, so a first Invoice
// raised that way is the Contract's whole price (#947). The amount is
// bounded by the Contract (contracts.amount_cents, #967), so no request
// body -- an Owner's included -- can make Invoices that together disagree
// with the signed Contract.
//
// BillingMode is read only the first time this Practice ever raises an
// Invoice -- resolveBillingMode ignores it once a Practice's billing_mode
// is already set (#271).
//
// DueOn and GestationalWeek are #2828's two ways to name the day the
// Invoice falls due, in place of the Practice's payment terms, which
// decide it when neither is sent. DueOn is a calendar day, YYYY-MM-DD, in
// the Practice's zone. GestationalWeek is a week of pregnancy, resolved
// from a birth Engagement's due date: week 40 is the due date. At most one
// may be sent.
type CreateInvoiceRequest struct {
	AmountCents     *int64  `json:"amountCents,omitempty"`
	BillingMode     *string `json:"billingMode,omitempty"`
	DueOn           *string `json:"dueOn,omitempty"`
	GestationalWeek *int    `json:"gestationalWeek,omitempty"`
	// NotCoveredService (#3478) is an Owner's or an Admin's statement that the Invoice is
	// for a service Medicaid does not cover, the one thing that lets an
	// Invoice onto an Engagement with a Medicaid Payer. Chosen from the
	// program's list or written in; ignored where no Medicaid Payer is.
	NotCoveredService *string `json:"notCoveredService,omitempty"`
	// Hours fills the Invoice in from hours worked (#4285), on a Contract
	// sold by the hour. With no AmountCents the amount is what they come to,
	// held to what is left to bill. The hours count as billed whatever the
	// amount.
	Hours *InvoiceHoursRequest `json:"hours,omitzero"`
	// Reminders is when to email the Client about this Invoice again (#3299).
	// One whose day has already come is left out. Absent sets none and leaves
	// what the next Invoice starts from as it was; empty is a choice of none.
	Reminders []invoicereminder.Timing `json:"reminders,omitzero"`
}

// railOf is the BillingMode an InvoiceTransition's Check asks for, read off
// the Invoice's own stored billing_mode: the mode it was raised under, never
// the Practice's current one.
func railOf(billingMode string) BillingMode {
	return BillingMode(billingMode)
}

// ListInvoicesResponse is the standard cursor-pagination envelope from
// docs/api-design.md section 4, mirroring message.ListResponse.
type ListInvoicesResponse struct {
	Items      []InvoiceView `json:"items"`
	NextCursor *string       `json:"nextCursor,omitempty"`
	HasMore    bool          `json:"hasMore"`
	// ContractBilling is the Engagement's current Contract's price, what
	// its Invoices have billed and what is left (#2829); absent while the
	// Engagement has no Contract.
	ContractBilling *ContractBilling `json:"contractBilling,omitzero"`
	// Owed (#2755) is what every open Invoice of the Engagement adds up to
	// and what part of it is overdue. The contractor's response has none:
	// she reads no money (ADR-0008).
	Owed *OwedSummary `json:"owed,omitzero"`
	// SoldByTheHour is whether the current Contract is signed and sold by the
	// hour, so an Invoice can fill in from hours worked (#4285).
	SoldByTheHour bool `json:"soldByTheHour"`
	// LastReminders is what the Practice chose the last time it sent an
	// Invoice, which the next one starts from (#3299).
	LastReminders []invoicereminder.Timing `json:"lastReminders"`
}

// PostInvoiceHandler creates an Invoice against :engagementId's current
// Contract, for the amount the request names or else everything the
// Contract has not yet billed, never more than the Contract's price
// (#947, #2829). Raising stays open to any Staff
// with reach, no role gate (matching Contract's default, #68), mounted
// with attaching=true so an unattached contractor 404s instead.
//
// #275: the Contract must be billable at all, per contracts.TransitionBill
// -- Signed and still in force. A Draft, a Sent (unsigned), or a Voided
// Contract 409s here, before anything else is checked.
//
// The Invoice is raised the same way in either billing mode (#3424,
// ADR-0076): one local transaction that numbers it from the Practice's one
// sequence, writes it open, records invoice_raised, and queues the Client's
// "you have a new invoice" Notification (#3427). No Stripe call is
// made and no Connect gate or Client email is required -- the billing mode
// (resolveBillingMode, which also handles the "ask once, inline" case where
// none is set yet) is stored on the Invoice and decides only how the Client
// pays it. A by-card Invoice's PaymentIntent is made later, when the Client
// opens the pay screen.
func PostInvoiceHandler(enq tasknudge.Enqueuer) apierr.Endpoint[InvoiceView] {
	return staffauth.HandlerOf(func(w apierr.Reply[InvoiceView], r *http.Request, c staffauth.Call) {
		contractID, priceCents, ok := billableContract(w, r, c)
		if !ok {
			return
		}
		var req CreateInvoiceRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		// A refusal of a named amount would say what is left to bill (#4389).
		if c.Reader.IsAmbientContractor() && req.AmountCents != nil {
			apierr.WriteError(w, msgAmountIsNotYours, http.StatusForbidden)
			return
		}
		if refusal := unknownReminder(req.Reminders); refusal != nil {
			refusal.write(w)
			return
		}
		statement, billing, ok := raiseBilling(w, r, c, contractID, priceCents, req)
		if !ok {
			return
		}
		var hours *hoursFill
		var refusal *invoiceRefusal
		var err error
		if req.Hours != nil {
			hours, refusal, err = hoursToBill(r.Context(), c, contractID, *req.Hours)
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if refusal != nil {
			refusal.write(w)
			return
		}
		if hours != nil && req.AmountCents == nil {
			req.AmountCents = new(hours.heldTo(billing))
		}
		amountCents, refusal := invoiceAmount(req, billing)
		if refusal != nil {
			refusal.write(w)
			return
		}
		rs, ok := startRaising(w, r, c, contractID, req.BillingMode)
		if !ok {
			return
		}
		rs.choose(req.Reminders)
		dueAt, refusal, err := rs.dueAt(r.Context(), c, req, rs.raisedAt)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if refusal != nil {
			refusal.write(w)
			return
		}

		overrideID := ""
		if statement != nil {
			overrideID, err = recordMedicaidOverride(r.Context(), c, *statement)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		view, ok := rs.raise(w, r, c, newInvoice{amountCents: amountCents, raisedAt: rs.raisedAt, dueAt: dueAt, overrideActivityID: overrideID, hours: hours})
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		if err := invoicenotice.QueueRaised(r.Context(), c.Tx, c.PracticeID, view.ID, c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !rs.finish(w, r, c, enq) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}

		// #2002: a contractor may raise the Invoice (ADR-0008's write
		// table) and may not read its money (its read table, as amended
		// on #282), so what she gets back says it exists and on which
		// rail, and names no amount.
		if c.Reader.IsAmbientContractor() {
			apierr.WriteJSON(w, http.StatusCreated, RaisedInvoice{ID: view.ID, Status: view.Status, BillingMode: view.BillingMode})
			return
		}
		w.JSON(http.StatusCreated, view)
	}, staffauth.Engagement()).Also(reflect.TypeFor[RaisedInvoice]())
}

// RaisedInvoice is PostInvoiceHandler's 201 for a contractor Doula
// (#2002): the Invoice's identity, state and rail, with none of its
// money. The screen needs the rail, because the first Invoice a Practice
// raises is also where its billing mode is set.
type RaisedInvoice struct {
	ID          string      `json:"id"`
	Status      string      `json:"status"`
	BillingMode BillingMode `json:"billingMode"`
}

// billableContract is where every raise starts: the Engagement's current
// Contract, locked, and its price, refused unless the Contract may be billed
// and the Client may be sent an Invoice. The lock comes before both checks,
// so a void or an Erasure that began first is seen by them (#4248).
func billableContract(w http.ResponseWriter, r *http.Request, c staffauth.Call) (contractID string, priceCents int64, ok bool) {
	contractID, contractStatus, priceCents, ok := resolveInvoiceContract(w, r, c.Tx, c.EngagementID)
	if !ok {
		return "", 0, false
	}
	if billable, refusal := contracts.TransitionBill.Check(contractStatus); !billable {
		apierr.WriteError(w, refusal, http.StatusConflict)
		return "", 0, false
	}
	if !clientstanding.ActCreateInvoice.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
		return "", 0, false
	}
	return contractID, priceCents, true
}

// raiseBilling applies the Medicaid block, then reads what is left to bill.
// billableContract holds the Contract until the transaction ends, so what the
// caller raises next is bounded by a figure no other raise can move.
func raiseBilling(w http.ResponseWriter, r *http.Request, c staffauth.Call, contractID string, priceCents int64, req CreateInvoiceRequest) (statement *medicaidStatement, billing ContractBilling, ok bool) {
	statement, ok = applyMedicaidBlock(w, r, c, req)
	if !ok {
		return nil, ContractBilling{}, false
	}
	billing, err := contractBilling(r.Context(), c.Tx, contractID, priceCents)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, ContractBilling{}, false
	}
	return statement, billing, true
}

// invoiceRaising is what every Invoice of one request shares: the Contract
// it bills, the billing mode, the instant it is raised at, the instant the
// Practice's payment terms give, and the zone its days are read in.
type invoiceRaising struct {
	contractID            string
	mode                  BillingMode
	billingModeAlreadySet bool
	raisedAt              time.Time
	termsDueAt            time.Time
	zone                  *time.Location
	reminders             chosenReminders
}

// newInvoice is one Invoice about to be written, every answer in it
// already checked. scheduled is what a payment schedule adds to its
// Activity entry, nil for an Invoice raised alone.
type newInvoice struct {
	amountCents        int64
	raisedAt           time.Time
	dueAt              time.Time
	overrideActivityID string
	scheduled          map[string]any
	hours              *hoursFill
}

// startRaising reads what the request's Invoices share, and refuses a
// Practice that has not chosen a billing mode and names none.
func startRaising(w http.ResponseWriter, r *http.Request, c staffauth.Call, contractID string, requestedMode *string) (*invoiceRaising, bool) {
	mode, billingModeAlreadySet, err := resolveBillingMode(r.Context(), c.Tx, c.PracticeID, requestedMode)
	if errors.Is(err, errBillingModeRequired) {
		apierr.Write(w, http.StatusUnprocessableEntity, apierr.CodeFailedPrecondition, MsgBillingModeRequired,
			map[string]string{"billingMode": DetailBillingModeRequired})
		return nil, false
	}
	if errors.Is(err, errBillingModeInvalid) {
		apierr.WriteError(w, "Choose how this Practice is paid, by card on Stripe or by hand", http.StatusBadRequest)
		return nil, false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, false
	}
	// #768: one due date, computed once from the Practice's own payment
	// terms and stored, so the date the Client reads and the date the
	// Practice's book ages against cannot drift.
	raisedAt, termsDueAt, err := invoiceDueAt(r.Context(), c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, false
	}
	// #1965: the response names the due day in the Practice's zone, the
	// same day every later read of the Invoice sends.
	zone, err := practicetimezone.Load(r.Context(), c.Tx, c.PracticeID)
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, false
	}
	return &invoiceRaising{contractID: contractID, mode: mode, billingModeAlreadySet: billingModeAlreadySet, raisedAt: raisedAt, termsDueAt: termsDueAt, zone: zone}, true
}

// dueAt is the instant an Invoice raised at raisedAt falls due: on the day
// req names (#2828), or when the Practice's payment terms say.
func (rs *invoiceRaising) dueAt(ctx context.Context, c staffauth.Call, req CreateInvoiceRequest, raisedAt time.Time) (time.Time, *invoiceRefusal, error) {
	chosenDay, refusal, err := requestedDueDay(ctx, c.Tx, c.EngagementID, req, raisedAt, rs.zone)
	if err != nil || refusal != nil {
		return time.Time{}, refusal, err
	}
	if chosenDay == nil {
		return rs.termsDueAt, nil, nil
	}
	return dueAtOnDay(*chosenDay, raisedAt, rs.zone), nil, nil
}

// raise writes one Invoice and its Activity entry. The caller queues the
// Client's Notification, one for the request.
func (rs *invoiceRaising) raise(w http.ResponseWriter, r *http.Request, c staffauth.Call, inv newInvoice) (InvoiceView, bool) {
	view, err := createInvoice(r.Context(), c.Tx, c.PracticeID, rs.contractID, rs.mode, inv)
	if err == nil && inv.hours != nil {
		err = writeHours(r.Context(), c.Tx, c.PracticeID, view.ID, inv.hours)
	}
	var reminders []invoicereminder.Timing
	if err == nil {
		reminders, err = rs.setReminders(r.Context(), c, view.ID, inv.dueAt)
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return InvoiceView{}, false
	}
	view.DueOn = practiceDay(inv.dueAt, rs.zone)
	view.RaisedOn = practiceDay(inv.raisedAt, rs.zone)
	// view.DaysOverdue stays 0: an Invoice raised now falls due on a day
	// that is not before today (ADR-0038), so it cannot be late yet.

	fields := map[string]any{diffKeyAmountCents: inv.amountCents, diffKeyDueOn: view.DueOn}
	maps.Copy(fields, inv.scheduled)
	if len(reminders) > 0 {
		fields[diffKeyReminders] = invoicereminder.ChoiceOf(reminders)
	}
	if inv.hours != nil {
		maps.Copy(fields, inv.hours.activityFields())
	}
	if !recordEngagementActivity(w, r, c, c.EngagementID, view.ID, activity.ActionInvoiceRaised, fields) {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return InvoiceView{}, false
	}
	return view, true
}

// finish runs once the request's Invoices are written. A first-time billing
// mode is persisted only now -- see resolveBillingMode's comment on why
// this cannot happen earlier.
func (rs *invoiceRaising) finish(w http.ResponseWriter, r *http.Request, c staffauth.Call, enq tasknudge.Enqueuer) bool {
	if !rs.billingModeAlreadySet {
		if err := setBillingMode(r.Context(), c.Tx, c.PracticeID, rs.mode, c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return false
		}
	}
	if err := rs.rememberReminders(r.Context(), c.Tx, c.PracticeID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	tasknudge.Register(r.Context(), tasknudge.Fire(enq, tasknudge.InvoiceNotice))
	return true
}

// createInvoice raises an Invoice in either billing mode (#3424): open
// immediately, no Stripe call, no Connect gate, no Client-email requirement.
// Its reference is claimed from the Practice's own per-Practice sequence,
// atomically, so two concurrent Invoices can never collide. created_at is
// raisedAt, the instant dueAt was counted from (#1992).
func createInvoice(ctx context.Context, tx *sql.Tx, practiceID, contractID string, mode BillingMode, inv newInvoice) (InvoiceView, error) {
	var hoursCents *int64
	var visits []InvoiceVisit
	if inv.hours != nil {
		hoursCents, visits = &inv.hours.cents, inv.hours.visits
	}
	var seq int
	if err := tx.QueryRowContext(ctx,
		`UPDATE practices SET next_invoice_sequence = next_invoice_sequence + 1 WHERE id = $1 RETURNING next_invoice_sequence - 1`,
		practiceID,
	).Scan(&seq); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return InvoiceView{}, fmt.Errorf("payments: claim invoice sequence: %w", err)
	}
	reference := fmt.Sprintf("INV-%04d", seq)

	var invoiceID string
	var createdAt time.Time
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, currency, reference, due_at, created_at, billing_mode, medicaid_override_activity_id, hours_cents)
		 VALUES ($1, $2, 'open', $3, 'usd', $4, $5, $6, $7, NULLIF($8, '')::uuid, $9) RETURNING id, created_at`,
		practiceID, contractID, inv.amountCents, reference, inv.dueAt, inv.raisedAt, string(mode), inv.overrideActivityID, hoursCents,
	).Scan(&invoiceID, &createdAt); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return InvoiceView{}, fmt.Errorf("payments: create invoice: %w", err)
	}

	return InvoiceView{
		ID:          invoiceID,
		ContractID:  contractID,
		Status:      string(invoicestatus.Open),
		AmountCents: inv.amountCents,
		Currency:    "usd",
		CreatedAt:   createdAt,
		Reference:   reference,
		BillingMode: mode,

		MedicaidOverrideActivityID: inv.overrideActivityID,
		HoursCents:                 hoursCents,
		Visits:                     visits,
	}, nil
}

// GetInvoicesHandler lists every Invoice ever created against
// :engagementId's Contract(s), newest first, cursor-paginated -- by
// Engagement rather than "the current Contract row" alone, so an
// Invoice's billing history survives a Contract Void-then-recreate
// (#72): a superseded, voided Contract's Invoices stay visible. Who
// reads what: an Owner, an Admin and an employed Doula read every Invoice
// with its money (ADR-0008's money row as amended by #282). A contractor
// Doula reads the same rows as ContractorInvoicesResponse, dates and
// status with no money at all (#2094, ADR-0008's amendment of
// 2026-10-26), and only on an Engagement she holds a granted attachment
// on; any other Engagement is not found for her. Must be mounted behind
// staffauth.Middleware.
func GetInvoicesHandler() apierr.Endpoint[ListInvoicesResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListInvoicesResponse], r *http.Request, c staffauth.Call) {
		after, ok := pagecursor.FromQuery(w, r, decodeInvoiceCursor, "This page of the list can't be found. Load the list again.")
		if !ok {
			return
		}

		// #1965: the paid and due days are the Practice's own.
		zone, err := practicetimezone.Load(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		days := bookDays{zone: zone, now: clock.Now(r.Context())}
		items, next, err := listInvoices(r.Context(), c.Tx, c.EngagementID, after, days)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		var billing *ContractBilling
		var rates map[carehours.Kind]int64
		contractID, priceCents, err := fetchCurrentContract(r.Context(), c.Tx, c.EngagementID)
		if err == nil {
			read, readErr := contractBilling(r.Context(), c.Tx, contractID, priceCents)
			billing = &read
			rates, err = readHourlyRates(r.Context(), c.Tx, contractID)
			err = errors.Join(readErr, err)
		}
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		lastReminders, err := invoicereminder.LastChoice(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		hasMore := next != nil
		owed, err := readOwedSummary(r.Context(), c.Tx, c.EngagementID, days)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if c.Reader.IsAmbientContractor() {
			apierr.WriteJSON(w, http.StatusOK, ContractorInvoicesResponse{
				Items:         contractorInvoiceRows(items),
				NextCursor:    next,
				HasMore:       hasMore,
				HasUnbilled:   billing != nil && billing.UnbilledCents > 0,
				SoldByTheHour: rates != nil,
				LastReminders: lastReminders,
				OpenCount:     owed.OpenCount,
				OverdueCount:  owed.OverdueCount,
				NextDueOn:     owed.NextDueOn,
			})
			return
		}
		page := make([]stampedRow, len(items))
		for i := range items {
			it := &items[i]
			page[i] = it.row(c.EngagementID, it.ID, it.Status, it.ActivePaymentKind, it.RefundedCents)
		}
		reminding := listedReminding(items, func(it *InvoiceView) (string, *InvoiceReminding) { return it.ID, &it.InvoiceReminding })
		if err := setInvoiceReminding(r.Context(), c.Tx, reminding, zone); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := setInvoiceStamps(r.Context(), c.Tx, c.PracticeID, page); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, ListInvoicesResponse{Items: items, NextCursor: next, HasMore: hasMore, ContractBilling: billing, Owed: owed, SoldByTheHour: rates != nil, LastReminders: lastReminders})
	}, staffauth.EngagementReach("Engagement not found")).Also(reflect.TypeFor[ContractorInvoicesResponse]())
}

// resolveInvoiceContract locks engagementID's current Contract and returns
// its id, status and amount (contracts.LockCurrent). amountCents is the
// Contract's own amount_cents (#967): its price, which the Invoices raised
// against it may not together pass (#947, #2829). Writes the appropriate
// error response itself and returns ok=false on any failure.
func resolveInvoiceContract(w http.ResponseWriter, r *http.Request, tx *sql.Tx, engagementID string) (contractID string, contractStatus contracts.Status, amountCents int64, ok bool) {
	contractID, contractStatus, amountCents, err := contracts.LockCurrent(r.Context(), tx, engagementID)
	if errors.Is(err, sql.ErrNoRows) {
		apierr.WriteError(w, "This Engagement has no Contract", http.StatusNotFound)
		return "", "", 0, false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", "", 0, false
	}

	return contractID, contractStatus, amountCents, true
}

// fetchCurrentContract returns the id and amount of engagementID's most
// recently created Contract row, or a wrapped sql.ErrNoRows if none exists
// yet. amountCents (contracts.amount_cents, #967) is the price its Invoices
// may not together pass (#947, #2829). It takes no lock, so it is for a
// read: a raise goes through resolveInvoiceContract.
func fetchCurrentContract(ctx context.Context, tx *sql.Tx, engagementID string) (id string, amountCents int64, err error) {
	err = tx.QueryRowContext(ctx,
		`SELECT id, amount_cents FROM contracts WHERE engagement_id = $1 ORDER BY created_at DESC LIMIT 1`, engagementID,
	).Scan(&id, &amountCents)
	// coverage:ignore reason: the sql.ErrNoRows branch is exercised by unit tests; a non-ErrNoRows DB failure here is not
	if err != nil {
		return "", 0, fmt.Errorf("payments: fetch current contract: %w", err)
	}
	return id, amountCents, nil
}

// activePaymentJoin is the Payment standing on each Invoice, alias ap
// (paymentstanding.InvoicePaymentJoin): the one Payment currently
// covering it, if any. Both acts that target a specific Payment need its
// id in their own path rather than just :invoiceId --
// PostReversePaymentHandler (#945) and PostRefundPaymentHandler (#1009)
// -- and a Staff screen needs its kind, because a Stripe-backed Invoice
// can be covered by a card Payment or by one recorded by hand against it,
// and a Refund of the two asks different questions. A refunded Payment
// still stands (paymentstanding.FullyRefunded): only a reversal takes one
// off its Invoice.
const activePaymentJoin = paymentstanding.InvoicePaymentJoin

// refundedCentsColumn is how much of an Invoice has been returned to the
// Client (#1009) -- a positive number, and 0 when none has: the standing
// Payment's refunded_cents, since every Refund on an Invoice returns the
// Payment standing on it. It is the whole reason the Invoice's own status
// does not have to move: "is this Client owed money back, and how much
// came back already" is answered here, and never by invoice_status, which
// stays 'paid' exactly as Stripe's own does (00115's comment).
const refundedCentsColumn = `COALESCE(ap.refunded_cents, 0) AS refunded_cents`

// standingPaymentColumns are the standing Payment's columns an Invoice
// list reads, after refundedCentsColumn: its amount and its standing,
// from which paymentActsOpen works out what a person may still do with
// it.
const standingPaymentColumns = `ap.amount_cents, ap.standing`

// paymentProcessingExpr is whether a payment on an Invoice is on its way
// (#2225), as the payment_processing column: invoicestatus's one
// expression, which the Clients list's rollup reads too, so no two
// screens -- Staff or Client -- disagree.
const paymentProcessingExpr = invoicestatus.PaymentOnItsWayExpr + ` AS payment_processing`

// listInvoicesQuery and listInvoicesAfterQuery share the same column list
// and JOIN; the only difference is the cursor's WHERE clause and LIMIT
// placeholder position -- mirrors message's listMessagesQuery /
// listMessagesAfterQuery split. Joined through contracts (rather than a
// direct contract_id = $1 filter) so an Invoice created against a
// since-voided Contract still lists under the Engagement that Contract
// belonged to.
const listInvoicesQuery = `SELECT i.id, i.contract_id, i.status, i.amount_cents, i.currency, i.created_at, i.paid_at, i.due_at, i.reference, i.billing_mode, ap.id, ap.kind, ap.method, ap.note, ` + refundedCentsColumn + `, ` + standingPaymentColumns + `, ` + paymentProcessingExpr + `, i.hours_cents, ` + reopenedColumn + `
	FROM invoices i
	JOIN contracts c ON c.id = i.contract_id
	` + activePaymentJoin + `
	WHERE c.engagement_id = $1
	ORDER BY i.created_at DESC, i.id DESC LIMIT $2`

const listInvoicesAfterQuery = `SELECT i.id, i.contract_id, i.status, i.amount_cents, i.currency, i.created_at, i.paid_at, i.due_at, i.reference, i.billing_mode, ap.id, ap.kind, ap.method, ap.note, ` + refundedCentsColumn + `, ` + standingPaymentColumns + `, ` + paymentProcessingExpr + `, i.hours_cents, ` + reopenedColumn + `
	FROM invoices i
	JOIN contracts c ON c.id = i.contract_id
	` + activePaymentJoin + `
	WHERE c.engagement_id = $1 AND (i.created_at, i.id) < ($2, $3)
	ORDER BY i.created_at DESC, i.id DESC LIMIT $4`

// listInvoices fetches one page of Invoices under engagementID, filtered
// explicitly on top of the RLS scoping staffauth.Middleware already set
// up on tx -- the app layer's own filter, so a bug in either one alone
// can't leak rows.
func listInvoices(ctx context.Context, tx *sql.Tx, engagementID string, after *invoiceCursor, days bookDays) ([]InvoiceView, *string, error) {
	var rows *sql.Rows
	var err error
	if after != nil {
		rows, err = tx.QueryContext(ctx, listInvoicesAfterQuery, engagementID, after.createdAt, after.invoiceID, invoicePageSize+1)
	} else {
		rows, err = tx.QueryContext(ctx, listInvoicesQuery, engagementID, invoicePageSize+1)
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return nil, nil, fmt.Errorf("payments: list invoices: %w", err)
	}
	defer func() { _ = rows.Close() }()

	items := []InvoiceView{}
	for rows.Next() {
		var it InvoiceView
		var paidAt sql.NullTime
		var dueAt time.Time
		var activePaymentID, activePaymentKind, activePaymentMethod, activePaymentNote, activePaymentStanding sql.NullString
		var activePaymentAmount sql.NullInt64
		if err := rows.Scan(&it.ID, &it.ContractID, &it.Status, &it.AmountCents, &it.Currency, &it.CreatedAt, &paidAt, &dueAt, &it.Reference, &it.BillingMode, &activePaymentID, &activePaymentKind, &activePaymentMethod, &activePaymentNote, &it.RefundedCents, &activePaymentAmount, &activePaymentStanding, &it.PaymentProcessing, &it.HoursCents, &it.reopened); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, nil, fmt.Errorf("payments: scan invoice row: %w", err)
		}
		it.PaidOn = invoicePaidOn(paidAt, activePaymentKind.String == paymentKindManual, days.zone)
		it.DueOn = practiceDay(dueAt, days.zone)
		it.RaisedOn = practiceDay(it.CreatedAt, days.zone)
		it.DaysOverdue = overdue.Days(it.Status, it.PaymentProcessing, dueAt, days.now, days.zone)
		if activePaymentID.Valid {
			it.ActivePaymentID = &activePaymentID.String
			it.ActivePaymentKind = ActivePaymentKind(activePaymentKind.String)
		}
		if activePaymentKind.String == paymentKindManual {
			it.ActivePaymentMethod = PaymentMethod(activePaymentMethod.String)
			it.ActivePaymentNote = activePaymentNote.String
		}
		it.RefundableCents, it.Reversible = paymentActsOpen(invoicestatus.Status(it.Status), it.BillingMode, activePaymentKind.String,
			paymentstanding.Standing(activePaymentStanding.String), activePaymentAmount.Int64-it.RefundedCents)
		items = append(items, it)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, nil, fmt.Errorf("payments: iterate invoice rows: %w", err)
	}

	items, next, _ := pagecursor.Cut(items, invoicePageSize, func(v InvoiceView) (time.Time, string) {
		return v.CreatedAt, v.ID
	})
	if err := addHours(ctx, tx, items, days.zone); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, err
	}
	if err := addRefundableByHand(ctx, tx, items); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, err
	}
	return items, next, nil
}

func addRefundableByHand(ctx context.Context, tx *sql.Tx, items []InvoiceView) error {
	var cardPayments []string
	for _, it := range items {
		if it.ActivePaymentKind == ActivePaymentKind(paymentKindStripe) && it.RefundableCents > 0 {
			cardPayments = append(cardPayments, *it.ActivePaymentID)
		}
	}
	if len(cardPayments) == 0 {
		return nil
	}
	byHand, err := paymentstanding.ReadReturnableByHand(ctx, tx, cardPayments)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: %w", err)
	}
	for i := range items {
		if items[i].ActivePaymentID != nil {
			items[i].RefundableByHandCents = min(byHand[*items[i].ActivePaymentID], items[i].RefundableCents)
		}
	}
	return nil
}

// invoiceCursor is a page boundary: the (created_at, id) tuple of the
// last Invoice on the previous page, matching the DESC tiebreak
// listInvoices orders by -- mirrors message.messageCursor.
type invoiceCursor struct {
	createdAt time.Time
	invoiceID string
}

// decodeInvoiceCursor reverses pagecursor.Encode, rejecting anything
// malformed rather than letting a bad cursor silently return the wrong
// page.
func decodeInvoiceCursor(s string) (invoiceCursor, error) {
	c, err := pagecursor.Decode(s)
	if err != nil {
		return invoiceCursor{}, fmt.Errorf("payments: decode invoice cursor: %w", err)
	}
	return invoiceCursor{createdAt: c.At, invoiceID: c.ID}, nil
}
