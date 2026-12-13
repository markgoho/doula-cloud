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
