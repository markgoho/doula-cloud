package superbill

import (
	"context"
	"database/sql"
)

// AmountPaidCents is what the Client has paid on an Engagement's Invoices,
// net of Refunds and reversed Payments. payments is append-only and signed
// (a Payment is positive, a reversal or Refund is negative and names the
// Payment it undoes), so one SUM over every row of every Invoice under the
// Engagement's Contracts is the net: a reversed Payment sums to zero, a
// partly refunded one to what is left.
func AmountPaidCents(ctx context.Context, tx *sql.Tx, engagementID string) (int64, error) {
	var cents int64
	err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(SUM(p.amount_cents), 0)::bigint
		   FROM payments p
		   JOIN invoices i ON i.id = p.invoice_id
		   JOIN contracts c ON c.id = i.contract_id
		  WHERE c.engagement_id = $1`, engagementID,
	).Scan(&cents)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, wrap(err)
	}
	return cents, nil
}

// IssuedChargesCents is what an Engagement's issued Superbills charge, every
// line of each. A draft claims nothing and a void Superbill has given its
// charges back, so neither counts. The issue rule, the prepare screen's Left
// and the out-of-date flag all read the same figure here.
func IssuedChargesCents(ctx context.Context, tx *sql.Tx, engagementID string) (int64, error) {
	var cents int64
	err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(SUM(l.charge_cents), 0)::bigint
		   FROM superbill_lines l JOIN superbills s ON s.id = l.superbill_id
		  WHERE s.engagement_id = $1 AND s.status = 'issued'`, engagementID,
	).Scan(&cents)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return cents, wrap(err)
}
