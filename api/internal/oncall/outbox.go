package oncall

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/outbox"
)

// gapNoticeSubject and gapNoticeText are the Notification's fixed copy.
// ADR-0009's content rule is unconditional and ADR-0011 removed its one
// exception: no Practice name, no Client, no Doula, no date -- nothing
// identifying, in From, subject or body. Who cannot be reached, on which
// birth and when, is behind the Practice's own sign-in, one link away.
const gapNoticeSubject = "DoulaCloud: a birth needs on-call cover"

func gapNoticeText(link string) string {
	return "Hello,\n\n" +
		"Someone at your Practice recorded a time when a doula on call cannot be reached, and nobody is covering it yet.\n\n" +
		"See who is on call:\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// GapNoticeWorker sends due coverage_gap_outbox rows -- the
// Cloud-Scheduler-driven half of ADR-0010's outbox for #1093.
//
// Hand-written rather than built on outbox.MailWorker for the reason
// payments.ConnectNudgeWorker is: it mails every Owner and Admin the
// Practice has, through outbox.SendToRoster, not one fixed address.
type GapNoticeWorker struct {
	outbox.Mailer
}

func (w GapNoticeWorker) inner() outbox.Worker {
	return w.Worker("coverage_gap_outbox")
}

type gapNoticeRow struct {
	outbox.RosterRow
	gapID string
}

const gapNoticeClaimQuery = `SELECT id, attempt_count, practice_id, recipient_staff_id, gap_id
	 FROM coverage_gap_outbox
	 WHERE ` + outbox.ClaimDue + `
	 ORDER BY next_attempt_at
	 LIMIT $1
	 FOR UPDATE SKIP LOCKED`

func scanGapNoticeRow(rows *sql.Rows) (gapNoticeRow, error) {
	var r gapNoticeRow
	var err error
	r.RosterRow, err = outbox.ScanRoster(rows, &r.gapID)
	return r, wrap(err)
}

// ProcessPending sends every due coverage_gap_outbox row within tx.
func (w GapNoticeWorker) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	if err := w.inner().HandlePending(ctx, tx, gapNoticeClaimQuery, scanGapNoticeRow, w.send); err != nil {
		// coverage:ignore reason: only reached by a DB failure inside the outbox package, not exercised by unit tests
		return fmt.Errorf("oncall: %w", err)
	}
	return nil
}

// send mails one claimed row, rechecking the gap first. A gap that has
// since been covered, cleared, or has ended -- a retry after a Mailgun
// failure can be most of a day later -- is marked skipped with nothing
// mailed, rather than asking every Owner to cover a hole that is gone.
//
// The recheck reads engagement_coverage_gaps with no Practice set, which
// is what 00114's engagement_coverage_gaps_notification_worker policy
// admits under the door this outbox is registered with.
func (w GapNoticeWorker) send(ctx context.Context, tx *sql.Tx, inner outbox.Worker, r gapNoticeRow, now time.Time) error {
	// "Has ended" is judged at now, the worker's injected clock that the
	// send itself stamps sent_at with, not SQL now() (#1992).
	var stillOpen bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (
		   SELECT 1 FROM engagement_coverage_gaps
		    WHERE id = $1 AND cleared_at IS NULL AND covering_staff_id IS NULL AND ends_at > $2)`,
		r.gapID, now,
	).Scan(&stillOpen); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("oncall: recheck coverage gap: %w", err)
	}
	if !stillOpen {
		return wrap(inner.MarkSkipped(ctx, tx, r.ID, outbox.SkipAlreadyResolved, now))
	}

	return wrap(inner.SendToRoster(ctx, tx, r.RosterRow, now, outbox.RosterMail{
		Roster:  outbox.OwnerAndAdminRecipients,
		Carried: "gap_id, requested_by_staff_id",
		Subject: gapNoticeSubject,
		Text:    gapNoticeText(w.AppBaseURL + "/practices/" + r.PracticeID + "/on-call"),
	}))
}

func wrap(err error) error {
	if err == nil {
		return nil
	}
	// coverage:ignore reason: only reached by a DB failure inside the outbox package, not exercised by unit tests
	return fmt.Errorf("oncall: %w", err)
}
