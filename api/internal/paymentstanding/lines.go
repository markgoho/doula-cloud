package paymentstanding

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

// Method is how a Payment was made, as a document prints it.
type Method string

// The methods the pay page takes, and Online for a Payment made there whose
// type Stripe did not name. A Payment recorded by hand keeps its own.
const (
	Card      Method = "card"
	BankDebit Method = "bank_debit"
	Online    Method = "online"
)

var methodLabels = map[Method]string{
	"check":         "Check",
	"bank_transfer": "Bank transfer",
	"cash":          "Cash",
	"other":         "Other",
	Card:            "Card",
	BankDebit:       "Bank debit",
	Online:          "Online payment",
}

// Label is the method in the words a document prints.
func (m Method) Label() string { return methodLabels[m] }

var stripeMethods = map[string]Method{"card": Card, "us_bank_account": BankDebit}

// Row is a Payment that stands, or a Refund that returned money, as payments holds
// it. Cents is negative for a Refund.
type Row struct {
	ID           string
	Kind         string
	method       *Method
	stripeMethod *string
	Cents        int64
	paidAt       time.Time
}

// Line is one Payment or Refund as a document prints it. PaidOn is
// YYYY-MM-DD. Method is nil for a Refund, whose AmountCents is negative.
type Line struct {
	PaidOn      string
	Method      *Method
	AmountCents int64
}

const rowsQuery = `SELECT p.id, p.kind::text, p.method::text, p.stripe_method::text, p.amount_cents, p.paid_at
	  FROM contracts c
	  JOIN invoices i ON i.contract_id = c.id
	  JOIN payments p ON p.invoice_id = i.id ` + Lateral + `
	 WHERE ((` + ArrivedExpr + ` AND ps.standing <> 'reversed') OR (p.kind = 'refund' AND NOT ` + refundFailed + `p.id)))`

const (
	engagementRowsQuery = rowsQuery + ` AND c.engagement_id = $1 ORDER BY p.created_at, p.id`
	invoiceRowsQuery    = rowsQuery + ` AND i.id = $1 ORDER BY p.created_at, p.id`
)

// OnEngagement reads every Payment that stands on an Engagement's Invoices
// and every Refund against one, oldest record first. A reversed Payment and
// its reversal are both left out: that money never arrived. So are a Refund
// that failed and its failure: that money never left.
func OnEngagement(ctx context.Context, tx *sql.Tx, engagementID string) ([]Row, error) {
	return readRows(ctx, tx, engagementRowsQuery, engagementID)
}

// OnInvoice is OnEngagement for one Invoice.
func OnInvoice(ctx context.Context, tx *sql.Tx, invoiceID string) ([]Row, error) {
	return readRows(ctx, tx, invoiceRowsQuery, invoiceID)
}

func readRows(ctx context.Context, tx *sql.Tx, query, id string) ([]Row, error) {
	rows, err := tx.QueryContext(ctx, query, id)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("paymentstanding: read rows: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []Row
	for rows.Next() {
		var p Row
		if err := rows.Scan(&p.ID, &p.Kind, &p.method, &p.stripeMethod, &p.Cents, &p.paidAt); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("paymentstanding: scan row: %w", err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("paymentstanding: iterate rows: %w", err)
	}
	return out, nil
}

// Line is the row as a document prints it at a Practice in zone.
func (p Row) Line(zone *time.Location) Line {
	out := Line{PaidOn: PaidOn(p.paidAt, p.Kind == KindManual, zone), AmountCents: p.Cents}
	if p.Kind != KindRefund {
		method := MethodOf(p.Kind, p.method, p.stripeMethod)
		out.Method = &method
	}
	return out
}

// MethodOf is how a Payment (never a Refund) was made, from its kind, its
// method and its stripe_method. The database gives every Payment recorded by
// hand a method.
func MethodOf(kind string, method *Method, stripeMethod *string) Method {
	switch {
	case kind == KindManual:
		return *method
	case stripeMethod != nil:
		return stripeMethods[*stripeMethod]
	default:
		return Online
	}
}
