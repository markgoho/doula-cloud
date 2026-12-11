package consultationrequest

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clock"
)

// Retention is how long a Consultation Request may wait. A request still
// waiting this long after it was received has its details removed
// (ADR-0070).
const Retention = 90 * 24 * time.Hour

// BucketRetention is how long this endpoint's rate-limit counters and
// refusals, which hold a raw IP address, are kept.
const BucketRetention = 24 * time.Hour

// Expirer removes the details of every request that has waited Retention,
// at every Practice, and records each one as the system's act. It is an
// outbox.Processor, so the drain's one Cloud Scheduler tick runs it, as it
// runs the idempotency and webhook sweeps. Nothing is sent: expiry is
// silent, so ADR-0043 has nothing to refuse.
type Expirer struct{}

// ProcessPending expires every request received Retention or more before
// clock.Now(ctx), behind the worker door consultation_request_expire
// (00188) checks.
func (Expirer) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	now := clock.Now(ctx)
	done, err := expireDue(ctx, tx, now)
	if err != nil {
		// coverage:ignore reason: DB failure inside expireDue, not exercised by unit tests
		return err
	}
	for _, e := range done {
		if err := activity.Record(ctx, tx, activity.Entry{
			PracticeID:  e.practiceID,
			SubjectKind: activity.SubjectConsultationRequest,
			SubjectID:   e.id,
			Action:      string(activity.ActionConsultationRequestExpired),
			Actor:       activity.SystemActor(),
			CreatedAt:   now,
		}, activity.ScopedTo(e.practiceID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("consultationrequest: record expiry: %w", err)
		}
	}
	return nil
}

type expired struct{ id, practiceID string }

// expireDue runs the one UPDATE and reads back the rows it changed.
func expireDue(ctx context.Context, tx *sql.Tx, now time.Time) ([]expired, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT expired_id, expired_practice_id FROM consultation_request_expire($1, $2)`,
		now.Add(-Retention), now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("consultationrequest: expire: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var done []expired
	for rows.Next() {
		var e expired
		if err := rows.Scan(&e.id, &e.practiceID); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("consultationrequest: scan expired: %w", err)
		}
		done = append(done, e)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("consultationrequest: iterate expired: %w", err)
	}
	return done, nil
}

// BucketSweeper deletes this endpoint's rate-limit counters and refusals
// once they are BucketRetention old. Both hold the sender's raw IP
// address, and the Privacy Policy says how long it is kept. Other
// endpoints' rows are untouched.
type BucketSweeper struct{}

// ProcessPending deletes the rows older than clock.Now(ctx) less
// BucketRetention, behind the worker door
// sweep_consultation_request_rate_limits (00188) checks.
func (BucketSweeper) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	if _, err := tx.ExecContext(ctx,
		`SELECT sweep_consultation_request_rate_limits($1)`, clock.Now(ctx).Add(-BucketRetention),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("consultationrequest: sweep rate limits: %w", err)
	}
	return nil
}
