package payments

import (
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/invoicenotice"
	"doula-cloud/api/internal/invoicereminder"
	"doula-cloud/api/internal/money"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

// MinScheduleParts and MaxScheduleParts bound how many Invoices one payment
// schedule makes.
const (
	MinScheduleParts = 2
	MaxScheduleParts = 12
)

const (
	fieldParts = "parts"

	msgPartNeedsDueDay    = "Give every Invoice in the payment schedule a due day."
	detailPartNeedsDueDay = "Give a date or a week of pregnancy"
)

// PaymentScheduleRequest is the body of a POST to PostPaymentScheduleHandler
// (#3939). BillingMode is read only while the Practice has none, as on
// CreateInvoiceRequest.
type PaymentScheduleRequest struct {
	Parts       []PaymentSchedulePart `json:"parts"`
	BillingMode *string               `json:"billingMode,omitempty"`
	// Reminders is CreateInvoiceRequest's own, set on every part it is not
	// too late for.
	Reminders []invoicereminder.Timing `json:"reminders,omitzero"`
}

// PaymentSchedulePart is one Invoice of the schedule: its amount, and its
// due day as a date or as a week of pregnancy, exactly one of the two.
type PaymentSchedulePart struct {
	AmountCents     int64   `json:"amountCents"`
	DueOn           *string `json:"dueOn,omitempty"`
	GestationalWeek *int    `json:"gestationalWeek,omitempty"`
}

func (p PaymentSchedulePart) invoice() CreateInvoiceRequest {
	return CreateInvoiceRequest{AmountCents: &p.AmountCents, DueOn: p.DueOn, GestationalWeek: p.GestationalWeek}
}

// PaymentScheduleResponse is the Invoices the schedule made, in the order
// the request named them.
type PaymentScheduleResponse struct {
	Invoices []InvoiceView `json:"invoices"`
}

// PostPaymentScheduleHandler raises several Invoices against
// :engagementId's current Contract in one transaction (#3939). Each part
// passes the checks PostInvoiceHandler makes and is written by the same
// code; together they may not pass what the Contract has left to bill. The
// Client gets one Notification for all of them (#4010).
//
// Every part is checked before the first is written: the middleware commits
// this transaction even when the answer is a refusal, so a refusal after a
// write would leave part of a schedule behind.
//
// An Engagement with a Medicaid Payer is refused outright. The
// statement that a service is not covered (#3478) is about one Invoice, so
// it is made on the single raise.
func PostPaymentScheduleHandler(enq tasknudge.Enqueuer) apierr.Endpoint[PaymentScheduleResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[PaymentScheduleResponse], r *http.Request, c staffauth.Call) {
		contractID, priceCents, ok := billableContract(w, r, c)
		if !ok {
			return
		}
		var req PaymentScheduleRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if n := len(req.Parts); n < MinScheduleParts || n > MaxScheduleParts {
			message := fmt.Sprintf("A payment schedule has from %d to %d Invoices.", MinScheduleParts, MaxScheduleParts)
			badField(message, fieldParts, message).write(w)
			return
		}
		if refusal := unknownReminder(req.Reminders); refusal != nil {
			refusal.write(w)
			return
		}
		_, billing, ok := raiseBilling(w, r, c, contractID, priceCents, CreateInvoiceRequest{})
		if !ok {
			return
		}
		if refusal := scheduleAmounts(req.Parts, billing); refusal != nil {
			refusal.write(w)
			return
		}
		rs, ok := startRaising(w, r, c, contractID, req.BillingMode)
		if !ok {
			return
		}

		rs.choose(req.Reminders)
		invoices := make([]newInvoice, 0, len(req.Parts))
		for i, part := range req.Parts {
			// A microsecond apart, the column's own resolution, so the
			// Invoices list in the order the schedule names them.
			raisedAt := rs.raisedAt.Add(time.Duration(i) * time.Microsecond)
			if part.DueOn == nil && part.GestationalWeek == nil {
				inPart(i, badField(msgPartNeedsDueDay, fieldDueOn, detailPartNeedsDueDay)).write(w)
				return
			}
			dueAt, refusal, err := rs.dueAt(r.Context(), c, part.invoice(), raisedAt)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			if refusal != nil {
				inPart(i, refusal).write(w)
				return
			}
			invoices = append(invoices, newInvoice{
				amountCents: part.AmountCents,
				raisedAt:    raisedAt,
				dueAt:       dueAt,
				scheduled:   map[string]any{diffKeyPart: i + 1, diffKeyParts: len(req.Parts)},
			})
		}

		views := make([]InvoiceView, 0, len(invoices))
		invoiceIDs := make([]string, 0, len(invoices))
		for _, inv := range invoices {
			view, ok := rs.raise(w, r, c, inv)
			if !ok {
				// coverage:ignore reason: the helper already wrote the failure response; a failed statement aborts the transaction, so nothing is kept, not exercised by unit tests
				return
			}
			views = append(views, view)
			invoiceIDs = append(invoiceIDs, view.ID)
		}
		if err := invoicenotice.QueueScheduleRaised(r.Context(), c.Tx, c.PracticeID, invoiceIDs, c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !rs.finish(w, r, c, enq) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		w.JSON(http.StatusCreated, PaymentScheduleResponse{Invoices: views})
	}, staffauth.Engagement())
}

// scheduleAmounts checks each part's amount as a single Invoice's is, then
// the parts together against what is left to bill. No part passes what is
// left before they are added, so the sum cannot overflow.
func scheduleAmounts(parts []PaymentSchedulePart, billing ContractBilling) *invoiceRefusal {
	var total int64
	for i, part := range parts {
		amountCents, refusal := invoiceAmount(part.invoice(), billing)
		if refusal != nil {
			return inPart(i, refusal)
		}
		total += amountCents
	}
	if total > billing.UnbilledCents {
		message := fmt.Sprintf("These Invoices add up to %s, more than the %s left to bill on this Contract.",
			money.Dollars(total), money.Dollars(billing.UnbilledCents))
		return badField(message, fieldParts, message)
	}
	return nil
}

// inPart names the part a refusal is about: details key
// "parts[1].amountCents" for the second.
func inPart(i int, refusal *invoiceRefusal) *invoiceRefusal {
	if refusal.field != "" {
		refusal.field = fmt.Sprintf("%s[%d].%s", fieldParts, i, refusal.field)
	}
	return refusal
}
