package engagement

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"
)

// ConfirmedPayerName is who pays for the Engagement's care today, in the
// words the Client reads after "Paid by": the plan's name, or Medicaid or
// TRICARE where no plan is known. It answers only for a Medicaid, Managed
// Care or TRICARE Payer in force today that an Eligibility check has
// confirmed (confirmed_by_check_id), and is "" otherwise, so a guess never
// reaches her. Today is the Practice's day at now (ADR-0036).
func ConfirmedPayerName(ctx context.Context, tx *sql.Tx, engagementID string, now time.Time) (string, error) {
	var kind string
	var plan sql.NullString
	err := tx.QueryRowContext(ctx,
		`SELECT p.kind, p.plan
		   FROM payer_periods p
		   JOIN practices pr ON pr.id = p.practice_id
		  WHERE p.engagement_id = $1
		    AND p.confirmed_by_check_id IS NOT NULL
		    AND p.kind IN ('medicaid_ffs', 'medicaid_managed_care', 'tricare')
		    AND p.effective_from <= ($2::timestamptz AT TIME ZONE pr.timezone)::date
		    AND (p.effective_to IS NULL OR p.effective_to >= ($2::timestamptz AT TIME ZONE pr.timezone)::date)`,
		engagementID, now).Scan(&kind, &plan)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("engagement: confirmed payer: %w", err)
	}
	return payerLabel(kind, plan.String), nil
}
