package staffnotice

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/clock"
)

// KindOnCall is someone else putting a Doula on call for an Engagement,
// naming them as cover on it, or changing their on-call days (#4357). Its
// subject is the engagements row.
const KindOnCall Kind = "on_call"

// onCallHold is how long a KindOnCall notice waits before it is due, so the
// writes one press makes, each its own request, are mailed once.
const onCallHold = time.Minute

// OnCall is one change to tell a Doula about.
type OnCall struct {
	PracticeID       string
	RecipientStaffID string
	EngagementID     string
	TriggeredBy      string
	// Added says the Doula was put on the Engagement to be on call.
	Added bool
	// GapIDs are the coverage gaps the Doula was named to cover.
	GapIDs []string
	// DaysChange says the Doula's on-call days are about to change. Queue
	// before the write, so the days before it are still there to keep.
	DaysChange bool
}

// daysSQL is one Doula's on-call stretches on one Engagement as jsonb. The
// queue keeps it and the send compares it, so both read it one way.
func daysSQL(engagement, staff string) string {
	return `(SELECT COALESCE(jsonb_agg(jsonb_build_object('from', st.first_day, 'to', st.last_day)
	                 ORDER BY st.first_day NULLS FIRST), '[]')
	    FROM engagement_attachments ea
	    JOIN on_call_stretches st ON st.attachment_id = ea.id
	   WHERE ea.engagement_id = ` + engagement + ` AND ea.staff_id = ` + staff + ` AND ea.state = 'granted')`
}

// QueueOnCall writes the pending notice for c in tx, or adds c to the one
// already pending for that Doula and Engagement. Nobody is told of their own
// act.
func QueueOnCall(ctx context.Context, tx *sql.Tx, c OnCall) error {
	if c.RecipientStaffID == c.TriggeredBy {
		return nil
	}
	now := clock.Now(ctx)
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO staff_notice_outbox AS o
		     (practice_id, recipient_staff_id, kind, subject_id, triggered_by_staff_id, next_attempt_at, created_at,
		      on_call_added, on_call_gap_ids, on_call_days_before)
		 VALUES ($1, $2, $3::staff_notice_kind, $4, $5, $6, $7, $8, COALESCE($9::uuid[], '{}'),
		         CASE WHEN $10 THEN `+daysSQL("$4", "$2")+` END)
		 ON CONFLICT (kind, subject_id, recipient_staff_id) WHERE status = 'pending' DO UPDATE
		    SET on_call_added = o.on_call_added OR EXCLUDED.on_call_added,
		        on_call_gap_ids = o.on_call_gap_ids || EXCLUDED.on_call_gap_ids,
		        on_call_days_before = COALESCE(o.on_call_days_before, EXCLUDED.on_call_days_before)`,
		c.PracticeID, c.RecipientStaffID, string(KindOnCall), c.EngagementID, c.TriggeredBy,
		now.Add(onCallHold), now, c.Added, c.GapIDs, c.DaysChange,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffnotice: queue on call: %w", err)
	}
	return nil
}

// onCallNews is what is still true of a KindOnCall notice at now: the
// Engagement to link to, and whether the Doula was put on call or only had
// their days changed. No Engagement means every change was undone.
//
// Read through the notification-worker policies on
// engagement_coverage_gaps, engagement_attachments and on_call_stretches.
func onCallNews(ctx context.Context, tx *sql.Tx, noticeID string, now time.Time) (engagementID string, isPutOn bool, err error) {
	var covering sql.NullString
	var subject string
	var isAdded, isChanged bool
	if err := tx.QueryRowContext(ctx,
		`SELECT (SELECT g.engagement_id FROM engagement_coverage_gaps g
		          WHERE g.id = ANY(o.on_call_gap_ids) AND g.covering_staff_id = o.recipient_staff_id
		            AND g.cleared_at IS NULL AND g.ends_at > $2
		            AND EXISTS (SELECT 1 FROM engagement_attachments ea
		                         WHERE ea.engagement_id = g.engagement_id AND ea.staff_id = o.recipient_staff_id
		                           AND ea.state = 'granted')
		          ORDER BY g.starts_at, g.id LIMIT 1),
		        o.subject_id,
		        o.on_call_added AND held.is_on,
		        held.is_on AND o.on_call_days_before IS NOT NULL
		          AND o.on_call_days_before <> `+daysSQL("o.subject_id", "o.recipient_staff_id")+`
		   FROM staff_notice_outbox o
		  CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM engagement_attachments ea
		                       WHERE ea.engagement_id = o.subject_id AND ea.staff_id = o.recipient_staff_id
		                         AND ea.state = 'granted') AS is_on) held
		  WHERE o.id = $1`, noticeID, now,
	).Scan(&covering, &subject, &isAdded, &isChanged); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", false, fmt.Errorf("staffnotice: read on-call change: %w", err)
	}
	switch {
	case covering.Valid:
		return covering.String, true, nil
	case isAdded:
		return subject, true, nil
	case isChanged:
		return subject, false, nil
	}
	return "", false, nil
}
