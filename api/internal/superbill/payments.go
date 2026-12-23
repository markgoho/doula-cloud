package superbill

import (
	"cmp"
	"context"
	"database/sql"
	"slices"

	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/practicetimezone"
)

// FrozenPayment is one Payment or Refund on an issued Superbill, as the PDF
// prints it.
type FrozenPayment = paymentstanding.Line

func sumPayments(payments []paymentstanding.Row) int64 {
	var total int64
	for _, p := range payments {
		total += p.Cents
	}
	return total
}

// freezePayments copies the rows the issue rule summed onto a Superbill that
// is still a draft, in the order of the days they print. Nothing is read
// again: a Payment recorded after that sum is in neither.
func freezePayments(ctx context.Context, tx *sql.Tx, practiceID, superbillID string, payments []paymentstanding.Row) error {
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
		rows[i] = row{p.ID, p.Line(zone)}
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
