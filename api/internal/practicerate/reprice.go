package practicerate

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"fmt"

	"doula-cloud/api/internal/activity"
)

// repriceUnsignedContracts is PutRateHandler's side effect (#968): every
// Contract at practiceID for kind that has not yet been signed --
// status 'draft' or 'sent', never 'signed' or 'voided' (a voided
// Contract was signed before it was voided, so its content is just as
// frozen) -- and whose amount was never overridden by an Owner or Admin
// (amount_overridden) re-derives to newAmountCents. One sold by the hour is
// repriceHourlyContracts' (#4282). Runs in the same tx
// PutRateHandler already holds, so the rate change and every reprice it
// causes land together or not at all.
//
// The UPDATE...FROM...RETURNING shape reads the before-amount and the
// Engagement id each affected row needs for its own activity entry in
// the same statement that writes the new amount, rather than a SELECT
// first and a second UPDATE -- there is no window in which a concurrent
// override could slip in between reading "before" and writing "after".
// The UPDATE repeats the status and override filters because, after a lock
// wait, Postgres rechecks only its own WHERE, never the CTE's (#4229).
// != $3 in the CTE's WHERE also makes this idempotent the same way
// PutRateHandler's own caller-facing write is: a rate "changed" to the
// value it already held never reaches here at all (PutRateHandler only
// calls this once before/after have already been proven to differ), and
// a Contract already sitting at newAmountCents (e.g. a second kind's
// rate change coincidentally matching an unrelated Contract) is left
// alone and gets no activity entry.
func repriceUnsignedContracts(ctx context.Context, tx *sql.Tx, practiceID, kind string, newAmountCents int64) error {
	rows, err := tx.QueryContext(ctx,
		`WITH repriced AS (
			SELECT c.id, c.engagement_id, c.amount_cents AS before_amount
			FROM contracts c
			JOIN engagements e ON e.id = c.engagement_id
			WHERE e.practice_id = $1
			  AND e.kind = $2::engagement_kind
			  AND c.status IN ('draft', 'sent')
			  AND c.amount_overridden = false
			  AND c.hourly_cents IS NULL
			  AND c.amount_cents != $3
		)
		UPDATE contracts c SET amount_cents = $3, amount_changed_at = now()
		FROM repriced
		WHERE c.id = repriced.id
		  AND c.status IN ('draft', 'sent')
		  AND c.amount_overridden = false
		  AND c.hourly_cents IS NULL
		RETURNING repriced.id, repriced.engagement_id, repriced.before_amount`,
		practiceID, kind, newAmountCents,
	)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return fmt.Errorf("practicerate: reprice unsigned contracts: %w", err)
	}
	defer func() { _ = rows.Close() }()

	type repriced struct {
		contractID   string
		engagementID string
		before       int64
	}
	var affected []repriced
	for rows.Next() {
		var r repriced
		if err := rows.Scan(&r.contractID, &r.engagementID, &r.before); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return fmt.Errorf("practicerate: scan repriced contract: %w", err)
		}
		affected = append(affected, r)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return fmt.Errorf("practicerate: iterate repriced contracts: %w", err)
	}

	// Record must run after rows is fully drained and closed -- both
	// query the same tx, and a *sql.Rows left open blocks a second
	// query on the same connection.
	for _, r := range affected {
		diffJSON, err := json.Marshal(activity.AmountDiff{AmountCentsBefore: r.before, AmountCentsAfter: newAmountCents})
		if err != nil {
			// coverage:ignore reason: marshal of a fixed, always-serializable struct never fails
			return fmt.Errorf("practicerate: marshal reprice diff: %w", err)
		}
		if err := activity.RecordOnEngagement(ctx, tx, practiceID, r.engagementID, activity.SystemActor(), activity.ActionContractAmountRepriced, diffJSON, activity.About(activity.DiffKeyContractID, r.contractID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("practicerate: record reprice: %w", err)
		}
	}
	return nil
}
