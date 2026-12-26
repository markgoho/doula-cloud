package payments

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/money"
	"doula-cloud/api/internal/moneydoc"
	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/ratelimit"
)

const (
	msgClientInvoiceNotPaid = "This invoice has no payment receipt, because it isn't paid."

	receiptStatement = "This is a receipt for a payment. It is not a record of care given."
)

var clientReceiptRules = []ratelimit.Rule{
	ratelimit.SessionCookieRule(30, time.Hour),
	ratelimit.PathValueRule("invoiceId", 30, time.Hour),
	ratelimit.IPRule(100, time.Hour),
}

type invoiceDocument struct {
	practiceID  string
	status      invoicestatus.Status
	reference   string
	kind        engagementkind.Kind
	clientName  string
	billingName string
	address     []string
	phone       *string
}

const invoiceDocumentQuery = `SELECT p.id, i.status, i.reference, e.kind, cl.given_name, COALESCE(cl.family_name, ''),
	       COALESCE(NULLIF(p.billing_name, ''), p.name), p.billing_address_line1, p.billing_address_line2,
	       p.billing_address_locality, p.billing_address_region, p.billing_address_postal_code, p.billing_phone
	  FROM invoices i
	  JOIN contracts c ON c.id = i.contract_id
	  JOIN engagements e ON e.id = c.engagement_id
	  JOIN clients cl ON cl.id = e.client_id
	  JOIN practices p ON p.id = e.practice_id
	 WHERE c.engagement_id = $1 AND i.id = $2`

func readInvoiceDocument(ctx context.Context, tx *sql.Tx, engagementID, invoiceID string) (invoiceDocument, error) {
	var d invoiceDocument
	var given, family string
	var line1, line2, locality, region, postal *string
	if err := tx.QueryRowContext(ctx, invoiceDocumentQuery, engagementID, invoiceID).Scan(
		&d.practiceID, &d.status, &d.reference, &d.kind, &given, &family,
		&d.billingName, &line1, &line2, &locality, &region, &postal, &d.phone); err != nil {
		return d, fmt.Errorf("payments: read invoice document: %w", err)
	}
	d.clientName = personname.Legal(given, family)
	d.address = moneydoc.AddressLines(line1, line2, locality, region, postal)
	if len(d.address) == 0 {
		d.address = []string{"Address: " + moneydoc.NotProvided}
	}
	return d, nil
}

func (d invoiceDocument) opening(title string) []moneydoc.Line {
	lines := []moneydoc.Line{
		{Text: title, Style: moneydoc.Title},
		{Text: "Invoice number: " + d.reference},
		{Style: moneydoc.Gap},
		{Text: "Practice", Style: moneydoc.Heading},
		{Text: d.billingName},
	}
	for _, line := range d.address {
		lines = append(lines, moneydoc.Line{Text: line})
	}
	return append(lines,
		moneydoc.Line{Text: "Phone: " + moneydoc.OrNotProvided(d.phone)},
		moneydoc.Line{Style: moneydoc.Gap},
		moneydoc.Line{Text: "Client", Style: moneydoc.Heading},
		moneydoc.Line{Text: d.clientName},
		moneydoc.Line{Style: moneydoc.Gap},
	)
}

func (d invoiceDocument) forLine() moneydoc.Line {
	return moneydoc.Line{Text: "For: " + d.kind.Title() + " care"}
}

var errNoReceipt = errors.New("payments: invoice is not paid")

type receipt struct {
	invoiceDocument
	paidWith
}

// paidWith is the Payment that covers an Invoice and the Refunds against it,
// earliest first. The Payment has no Method where none stands.
type paidWith struct {
	payment paymentstanding.Line
	refunds []paymentstanding.Line
}

func readPaidWith(ctx context.Context, tx *sql.Tx, invoiceID string, zone *time.Location) (paidWith, error) {
	var p paidWith
	rows, err := paymentstanding.OnInvoice(ctx, tx, invoiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return p, fmt.Errorf("payments: read invoice document payments: %w", err)
	}
	for _, row := range rows {
		if row.Kind == paymentstanding.KindRefund {
			p.refunds = append(p.refunds, row.Line(zone))
		} else {
			p.payment = row.Line(zone)
		}
	}
	slices.SortStableFunc(p.refunds, func(a, b paymentstanding.Line) int { return cmp.Compare(a.PaidOn, b.PaidOn) })
	return p, nil
}

// lines is the Payment, then each Refund with its day and what is left.
func (p paidWith) lines(opening ...moneydoc.Line) []moneydoc.Line {
	lines := append([]moneydoc.Line{{Text: "Payment", Style: moneydoc.Heading}}, opening...)
	lines = append(lines,
		moneydoc.Line{Text: "Paid: " + moneydoc.Day(p.payment.PaidOn)},
		moneydoc.Line{Text: "Method: " + p.payment.Method.Label()},
		moneydoc.Line{Text: "Amount: " + money.Dollars(p.payment.AmountCents)},
		moneydoc.Line{Style: moneydoc.Gap},
	)
	if len(p.refunds) == 0 {
		return lines
	}
	left := p.payment.AmountCents
	lines = append(lines, moneydoc.Line{Text: "Refunds", Style: moneydoc.Heading})
	for _, refund := range p.refunds {
		left += refund.AmountCents
		lines = append(lines, moneydoc.Line{Text: moneydoc.PaymentLine(refund)})
	}
	lines[len(lines)-1].KeepNext = true
	return append(lines,
		moneydoc.Line{Style: moneydoc.Gap},
		moneydoc.Line{Text: "Paid after refunds: " + money.Dollars(left)},
		moneydoc.Line{Style: moneydoc.Gap},
	)
}

func readReceipt(ctx context.Context, tx *sql.Tx, engagementID, invoiceID string) (receipt, error) {
	doc, err := readInvoiceDocument(ctx, tx, engagementID, invoiceID)
	if err != nil {
		return receipt{}, err
	}
	rec := receipt{invoiceDocument: doc}
	if doc.status != invoicestatus.Paid {
		return rec, errNoReceipt
	}
	zone, err := practicetimezone.Load(ctx, tx, doc.practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return rec, fmt.Errorf("payments: load receipt zone: %w", err)
	}
	if rec.paidWith, err = readPaidWith(ctx, tx, invoiceID, zone); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return rec, err
	}
	if rec.payment.Method == nil {
		return rec, errNoReceipt
	}
	return rec, nil
}

func (rec receipt) filename() string { return "payment-receipt-" + rec.reference + ".pdf" }

func (rec receipt) lines() []moneydoc.Line {
	lines := append(rec.opening("Payment receipt"), rec.paidWith.lines(rec.forLine())...)
	return append(lines, moneydoc.Line{Text: receiptStatement})
}

// ClientGetReceiptHandler serves the payment receipt of one of the caller's
// own paid Invoices. Must be mounted behind clientauth.Middleware.
func ClientGetReceiptHandler() apierr.Endpoint[apierr.Blob] {
	return clientauth.HandlerOf(func(w apierr.Reply[apierr.Blob], r *http.Request, c clientauth.Call) {
		ctx := r.Context()
		invoiceID, ok := clientInvoiceID(w, r)
		if !ok {
			return
		}
		rec, err := readReceipt(ctx, c.Tx, c.EngagementID, invoiceID)
		switch {
		case errors.Is(err, sql.ErrNoRows):
			apierr.WriteError(w, msgClientInvoiceNotFound, http.StatusNotFound)
			return
		case errors.Is(err, errNoReceipt):
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, msgClientInvoiceNotPaid, nil)
			return
		case err != nil:
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		body, err := moneydoc.Render(rec.lines())
		if err == nil {
			err = recordReceiptDownload(ctx, c, rec, invoiceID)
		}
		if err != nil {
			// coverage:ignore reason: an internal fpdf encoding error or a DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		moneydoc.Serve(w, rec.filename(), body)
	})
}

func recordReceiptDownload(ctx context.Context, c clientauth.Call, rec receipt, invoiceID string) error {
	diff, err := json.Marshal(map[string]string{"reference": rec.reference})
	if err != nil {
		// coverage:ignore reason: marshaling a map of strings cannot fail
		return fmt.Errorf("payments: marshal receipt download: %w", err)
	}
	if err := activity.RecordOnEngagement(ctx, c.Tx, rec.practiceID, c.EngagementID, activity.ClientActor(c.ClientID),
		activity.ActionInvoiceReceiptDownloaded, diff, activity.ScopedTo(rec.practiceID), activity.About(activity.DiffKeyInvoiceID, invoiceID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: record receipt download: %w", err)
	}
	return nil
}
