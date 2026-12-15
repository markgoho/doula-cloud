package billingneeds

import (
	"context"
	"database/sql"
	"fmt"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffnotice"
)

// Lead days, in order of nearness: a date gets the nearest window it is
// inside, so one entered at ten days out earns the 14-day reminder and not
// a 60-day one for a moment already gone.
const (
	FirstReminderDays = 60
	FinalReminderDays = 14
)

// Reminders is the drain's scan for dates the law sets (ADR-0043): each
// tick it finds every Certification Statement renewal and Program
// enrollment revalidation inside 60 or 14 days, and queues one content-free
// staff notice per person per window. billing_date_reminders is what keeps
// a notice from going twice; a date someone changes is a new due_on and
// earns its own. Nothing is sent about a date nobody set, and nothing about
// time passing on a pending enrollment. It is an outbox.Processor, so the
// drain's one Cloud Scheduler tick runs it.
type Reminders struct{}

// reminderSelect finds the people still owed a reminder. $1 is now, $2 and
// $3 the two lead times. A date already past is not reminded: the Overview
// block carries it.
const reminderSelect = `WITH due AS (
	SELECT pm.practice_id, 'certification_statement' AS source, pm.id AS subject_id, pm.staff_id AS doula_id,
	       (pm.certification_statement_signed_on + INTERVAL '1 year')::date AS due_on,
	       timezone(p.timezone, $1::timestamptz)::date AS today
	  FROM practice_memberships pm
	  JOIN practices p ON p.id = pm.practice_id
	 WHERE pm.certification_statement_signed_on IS NOT NULL
	UNION ALL
	SELECT pe.practice_id, 'revalidation', pe.id, pm.staff_id, pe.revalidation_due,
	       timezone(p.timezone, $1::timestamptz)::date
	  FROM program_enrollments pe
	  JOIN practice_memberships pm ON pm.id = pe.membership_id
	  JOIN practices p ON p.id = pe.practice_id
	 WHERE pe.revalidation_due IS NOT NULL AND pe.status <> 'ended'
), windowed AS (
	SELECT *, CASE WHEN due_on - today <= $3::int THEN $3::int ELSE $2::int END AS lead_days
	  FROM due
	 WHERE due_on - today BETWEEN 0 AND $2::int
)
INSERT INTO billing_date_reminders (practice_id, source, subject_id, due_on, lead_days, recipient_staff_id, queued_at)
SELECT w.practice_id, w.source, w.subject_id, w.due_on, w.lead_days, r.staff_id, $1
  FROM windowed w
  CROSS JOIN LATERAL (
	SELECT w.doula_id AS staff_id
	UNION
	SELECT pm.staff_id FROM practice_memberships pm
	 WHERE pm.practice_id = w.practice_id AND pm.roles && ARRAY['owner', 'admin']::practice_role[]
  ) r
ON CONFLICT DO NOTHING
RETURNING practice_id, subject_id, recipient_staff_id`

type queued struct{ practiceID, subjectID, staffID string }

// ProcessPending queues what is owed as of clock.Now(ctx), behind the worker
// door 00033 and 00239 open on memberships and Program enrollments. The
// notice and its ledger row commit together or not at all.
func (Reminders) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	owed, err := findOwed(ctx, tx)
	if err != nil {
		// coverage:ignore reason: DB failure inside findOwed, not exercised by unit tests
		return err
	}
	for _, q := range owed {
		if err := staffnotice.Queue(ctx, tx, staffnotice.Notice{
			PracticeID:       q.practiceID,
			RecipientStaffID: q.staffID,
			Kind:             staffnotice.KindBillingDateDue,
			SubjectID:        q.subjectID,
		}); err != nil {
			// coverage:ignore reason: DB failure inside Queue, not exercised by unit tests
			return fmt.Errorf("billingneeds: queue reminder: %w", err)
		}
	}
	return nil
}

func findOwed(ctx context.Context, tx *sql.Tx) ([]queued, error) {
	rows, err := tx.QueryContext(ctx, reminderSelect, clock.Now(ctx), FirstReminderDays, FinalReminderDays)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("billingneeds: find reminders: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var owed []queued
	for rows.Next() {
		var q queued
		if err := rows.Scan(&q.practiceID, &q.subjectID, &q.staffID); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("billingneeds: scan reminder: %w", err)
		}
		owed = append(owed, q)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("billingneeds: iterate reminders: %w", err)
	}
	return owed, nil
}
