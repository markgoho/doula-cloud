package superbill

import (
	"cmp"
	"context"
	"database/sql"
	"slices"
	"time"

	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/practicetimezone"
)

// PaymentMethod is how a Payment on a Superbill was made, as frozen at issue.
type PaymentMethod string

// The methods the pay page takes, and OnlinePayment for one made there whose
// type Stripe did not name. A Payment recorded by hand keeps its own.
const (
	CardPayment   PaymentMethod = "card"
	BankDebit     PaymentMethod = "bank_debit"
	OnlinePayment PaymentMethod = "online"
)

var paymentMethodNames = map[PaymentMethod]string{
	"check":         "Check",
	"bank_transfer": "Bank transfer",
	"cash":          "Cash",
	"other":         "Other",
	CardPayment:     "Card",
	BankDebit:       "Bank debit",
	OnlinePayment:   "Online payment",
}

var stripeMethods = map[string]PaymentMethod{"card": CardPayment, "us_bank_account": BankDebit}

// standingPayment is a Payment that stands, or a Refund against one, as
// payments holds it. cents is negative for a Refund.
type standingPayment struct {
	id           string
	kind         string
	method       *PaymentMethod
	stripeMethod *string
	cents        int64
	paidAt       time.Time
}

// FrozenPayment is one Payment or Refund on an issued Superbill, as the PDF
// prints it. Method is nil for a Refund, whose AmountCents is negative.
type FrozenPayment struct {
	PaidOn      string
	Method      *PaymentMethod
	AmountCents int64
}

const standingPaymentsQuery = `SELECT p.id, p.kind::text, p.method::text, p.stripe_method::text, p.amount_cents, p.paid_at
	  FROM contracts c
	  JOIN invoices i ON i.contract_id = c.id
	  JOIN payments p ON p.invoice_id = i.id ` + paymentstanding.Lateral + `
	 WHERE c.engagement_id = $1 AND p.kind <> 'reversal' AND ps.standing <> 'reversed'
	 ORDER BY p.created_at, p.id`

// readStandingPayments reads every Payment that stands on an Engagement's
// Invoices and every Refund against one, oldest record first. A reversed
// Payment and its reversal are both left out: that money never arrived.
func readStandingPayments(ctx context.Context, tx *sql.Tx, engagementID string) ([]standingPayment, error) {
	rows, err := tx.QueryContext(ctx, standingPaymentsQuery, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	var out []standingPayment
	for rows.Next() {
		var p standingPayment
		if err := rows.Scan(&p.id, &p.kind, &p.method, &p.stripeMethod, &p.cents, &p.paidAt); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		out = append(out, p)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return out, wrap(rows.Err())
}

func sumPayments(payments []standingPayment) int64 {
	var total int64
	for _, p := range payments {
		total += p.cents
	}
	return total
}

func (p standingPayment) printed(zone *time.Location) FrozenPayment {
	out := FrozenPayment{PaidOn: paymentstanding.PaidOn(p.paidAt, p.kind == paymentstanding.KindManual, zone), AmountCents: p.cents}
	switch p.kind {
	case paymentstanding.KindManual:
		out.Method = p.method
	case paymentstanding.KindStripe:
		method := OnlinePayment
		if p.stripeMethod != nil {
			method = stripeMethods[*p.stripeMethod]
		}
		out.Method = &method
	}
	return out
}

// freezePayments copies the rows the issue rule summed onto a Superbill that
// is still a draft, in the order of the days they print. Nothing is read
// again: a Payment recorded after that sum is in neither.
func freezePayments(ctx context.Context, tx *sql.Tx, practiceID, superbillID string, payments []standingPayment) error {
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	type row struct {
		id string
		FrozenPayment
	}
	rows := make([]row, len(payments))
	for i, p := range payments {
		rows[i] = row{p.id, p.printed(zone)}
	}
	slices.SortStableFunc(rows, func(a, b row) int { return cmp.Compare(a.PaidOn, b.PaidOn) })
	for i, r := range rows {
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO superbill_payments (practice_id, superbill_id, position, payment_id, kind, paid_on, method, amount_cents)
			 VALUES ($1, $2, $3, $4, CASE WHEN $6::text IS NULL THEN 'refund' ELSE 'payment' END::superbill_payment_kind, $5,
			         $6::text::superbill_payment_method, $7)`,
			practiceID, superbillID, i, r.id, r.PaidOn, r.Method, r.AmountCents); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return wrap(err)
		}
	}
	return nil
}

func readFrozenPayments(ctx context.Context, tx *sql.Tx, superbillID string) ([]FrozenPayment, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT paid_on::text, method::text, amount_cents FROM superbill_payments WHERE superbill_id = $1 ORDER BY position`, superbillID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	var out []FrozenPayment
	for rows.Next() {
		var p FrozenPayment
		if err := rows.Scan(&p.PaidOn, &p.Method, &p.AmountCents); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		out = append(out, p)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return out, wrap(rows.Err())
}
