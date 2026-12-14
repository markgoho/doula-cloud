package superbill

import (
	"context"
	"database/sql"
	"net/http"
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

// DetailOutOfDate is the key a refused download's details carry.
const DetailOutOfDate = "reason"

// MsgOutOfDate is the refusal of a download while the Engagement's issued
// charges exceed what the Client has paid.
const MsgOutOfDate = "This receipt is out of date. Ask your doula for a new one."

// Standing is an Engagement's issued charges and amount paid. A Superbill is
// out of date when a Refund or a reversed Payment has taken the second below
// the first. It is derived on every read and never stored, as Overdue is
// (ADR-0038).
type Standing struct {
	IssuedChargesCents int64
	AmountPaidCents    int64
}

// OutOfDate is true when the amount paid is below the issued charges.
func (s Standing) OutOfDate() bool { return s.AmountPaidCents < s.IssuedChargesCents }

// standingOrFail loads the Standing, answering a 500 itself when it cannot.
func standingOrFail(ctx context.Context, w http.ResponseWriter, tx *sql.Tx, engagementID string) (Standing, bool) {
	s, err := EngagementStanding(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return s, false
	}
	return s, true
}

// EngagementStanding loads the two figures the out-of-date flag compares.
func EngagementStanding(ctx context.Context, tx *sql.Tx, engagementID string) (Standing, error) {
	issued, err := IssuedChargesCents(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Standing{}, err
	}
	paid, err := AmountPaidCents(ctx, tx, engagementID)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	return Standing{IssuedChargesCents: issued, AmountPaidCents: paid}, err
}
