package consultationrequest

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/outbox"
)

// NotifyInterval is the shortest gap between two emails to one person
// about one Practice's Consultation Requests (ADR-0070).
const NotifyInterval = time.Hour

//nolint:gosec // email copy, not a credential
const notifySubject = "DoulaCloud: a new consultation request is waiting"

// notifyText carries a link and nothing the person typed (ADR-0009's
// content rule): no name, no address, no phone number, no message.
func notifyText(link string) string {
	return "Hello,\n\n" +
		"A consultation request is waiting for you. Open it here:\n\n" +
		link + "\n\n" +
		"This email doesn't say what the request says. You get at most one of these an hour for this Practice.\n"
}

// NotifyWorker sends due consultation_request_outbox rows through
// outbox.MailWorker: one Platform Notification to one Owner or Admin.
type NotifyWorker = outbox.MailWorker[notifyRow]

// NewNotifyWorker builds the notification worker around mailer.
func NewNotifyWorker(mailer outbox.Mailer) NotifyWorker {
	return NotifyWorker{
		Mailer:     mailer,
		Table:      "consultation_request_outbox",
		ClaimQuery: notifyClaimQuery,
		Scan:       scanNotifyRow,
		Compose:    composeNotify(mailer),
	}
}

type notifyRow struct {
	id         string
	practiceID string
	staffID    string
	address    string
	waiting    bool
	atPractice bool
	active     bool
}

const notifyClaimQuery = `SELECT o.id, o.attempt_count, o.id, r.practice_id, o.staff_id, s.email,
	        r.state = 'waiting',
	        EXISTS (SELECT 1 FROM practice_memberships pm
	                 WHERE pm.practice_id = r.practice_id AND pm.staff_id = o.staff_id
	                   AND pm.roles && ARRAY['owner', 'admin']::practice_role[]),
	        p.standing = 'active'
	   FROM consultation_request_outbox o
	   JOIN consultation_requests r ON r.id = o.request_id
	   JOIN staff s ON s.id = o.staff_id
	   JOIN practices p ON p.id = r.practice_id
	  WHERE ` + outbox.ClaimDueAliasO + `
	  ORDER BY o.next_attempt_at
	  LIMIT $1
	  FOR UPDATE OF o SKIP LOCKED`

func scanNotifyRow(rows *sql.Rows) (outbox.RowMeta, notifyRow, error) {
	var meta outbox.RowMeta
	var n notifyRow
	if err := rows.Scan(&meta.ID, &meta.AttemptCount, &n.id, &n.practiceID, &n.staffID, &n.address,
		&n.waiting, &n.atPractice, &n.active); err != nil {
		// coverage:ignore reason: DB scan failure, not exercised by unit tests
		return meta, n, fmt.Errorf("consultationrequest: scan outbox row: %w", err)
	}
	return meta, n, nil
}

// composeNotify rechecks the row at send time. The email goes only to the
// Owner or Admin the row names, at her own address, and never to the
// address in the request (ADR-0070). It is skipped, with nothing mailed,
// when the request is no longer waiting, when she is no longer an Owner or
// Admin of the Practice, when the Practice is in its deletion window, and
// when she was already mailed about this Practice inside NotifyInterval.
func composeNotify(mailer outbox.Mailer) func(context.Context, *sql.Tx, notifyRow, time.Time) (string, string, string, error) {
	return func(ctx context.Context, tx *sql.Tx, n notifyRow, now time.Time) (string, string, string, error) {
		switch {
		case !n.waiting, !n.atPractice:
			return "", "", "", outbox.ErrAlreadyDone
		case !n.active:
			return "", "", "", &outbox.SkippedError{Reason: outbox.SkipPracticeDeleting}
		}

		var mailedRecently bool
		if err := tx.QueryRowContext(ctx,
			`SELECT EXISTS (
			     SELECT 1 FROM consultation_request_outbox o
			       JOIN consultation_requests r ON r.id = o.request_id
			      WHERE o.staff_id = $1 AND r.practice_id = $2
			        AND o.status = 'sent' AND o.sent_at > $3)`,
			n.staffID, n.practiceID, now.Add(-NotifyInterval),
		).Scan(&mailedRecently); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return "", "", "", fmt.Errorf("consultationrequest: read recent sends: %w", err)
		}
		if mailedRecently {
			return "", "", "", &outbox.SkippedError{Reason: outbox.SkipHourlyCap}
		}

		if _, err := tx.ExecContext(ctx,
			`UPDATE consultation_request_outbox SET sent_to_address = $2 WHERE id = $1`, n.id, n.address,
		); err != nil {
			// coverage:ignore reason: DB update failure, not exercised by unit tests
			return "", "", "", fmt.Errorf("consultationrequest: record address: %w", err)
		}
		link := mailer.AppBaseURL + "/practices/" + n.practiceID + "/consultation-requests"
		return n.address, notifySubject, notifyText(link), nil
	}
}
