// Package welcomecredits is #1381: one email to a Practice that signed
// up and started no Engagement, fourteen days after signup, and nothing
// after. Decided on #1372 (Q3, Q10, P3) and recorded in ADR-0043's third
// section: her signup is the act and the date is its consequence, so the
// row is enqueued in the signup transaction with its fire time set there
// -- the day-23 deletion reminder's shape (ADR-0031) -- and nothing scans
// for quiet Practices (ADR-0038).
//
// The worker rechecks the Practice live when the row comes due and skips,
// marking the row skipped with nothing mailed and the reason on the row,
// when the Practice has an Engagement, holds a founding grant, is
// deleting or deleted, has no Owner, or every Owner's address is
// suppressed (ADR-0029). Recipients are every Owner at the first attempt,
// each with a row of their own (outbox.SendToRoster). The first of those
// sends records one Activity row with DoulaCloud as the actor; a skip
// records none.
package welcomecredits

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/outbox"
)

// Delay is how long after signup the message fires.
const Delay = 14 * 24 * time.Hour

const table = "welcome_credits_outbox"

// Enqueue writes the Practice's one row, due Delay after now, on the
// signup transaction.
func Enqueue(ctx context.Context, tx *sql.Tx, practiceID string, now time.Time) error {
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO welcome_credits_outbox (practice_id, next_attempt_at, created_at) VALUES ($1, $2, $3)`,
		practiceID, now.Add(Delay), now,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("welcomecredits: enqueue: %w", err)
	}
	return nil
}

//nolint:gosec // email copy, not a credential
const subject = "DoulaCloud: your first three are still free, birth or postpartum"

func text(link string) string {
	return "Hello,\n\n" +
		"Your Practice on DoulaCloud is two weeks old, and your first three are still free, birth or postpartum.\n\n" +
		"Adding a Client is free too. When you add care for that Client, it uses one of your 3 Welcome credits.\n\n" +
		"Start with a Client you have now:\n" +
		link + "\n\n" +
		"This is the only email about it. If you have questions, reply to this email.\n"
}

// skipReason is the shared outbox.SkipReason, under the names this
// package's checks read best by. The reasons are declared once, in
// outbox's lifecycle, because the column (outbox_skip_reason, 00169) is
// shared by every outbox.
type skipReason = outbox.SkipReason

const (
	skipEngagementStarted = outbox.SkipEngagementStarted
	skipFoundingGrant     = outbox.SkipFoundingGrant
	skipPracticeDeleting  = outbox.SkipPracticeDeleting
	skipOwnersSuppressed  = outbox.SkipOwnersSuppressed
)

// Worker sends due welcome_credits_outbox rows. Hand-written rather than
// outbox.MailWorker[R] because it mails every current Owner through
// outbox.SendToRoster, as practicedeletion.Worker's reminder does.
type Worker struct {
	outbox.Mailer
}

func (w Worker) inner() outbox.Worker {
	return w.Worker(table)
}

const claimQuery = `SELECT id, attempt_count, practice_id, recipient_staff_id
	 FROM welcome_credits_outbox
	 WHERE ` + outbox.ClaimDue + `
	 ORDER BY next_attempt_at
	 LIMIT $1
	 FOR UPDATE SKIP LOCKED`

func scanRow(rows *sql.Rows) (outbox.RosterRow, error) {
	r, err := outbox.ScanRoster(rows)
	return r, wrap(err)
}

// ProcessPending sends every due row within tx.
func (w Worker) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	if err := w.inner().HandlePending(ctx, tx, claimQuery, scanRow, w.send); err != nil {
		// coverage:ignore reason: only reached by a DB failure, not exercised by unit tests
		return fmt.Errorf("welcomecredits: %w", err)
	}
	return nil
}

func (w Worker) send(ctx context.Context, tx *sql.Tx, inner outbox.Worker, r outbox.RosterRow, now time.Time) error {
	// engagements and credit_ledger are practice-scoped under RLS, and the
	// worker's transaction carries no Practice otherwise.
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', $1, true)`, r.PracticeID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("welcomecredits: set current practice id: %w", err)
	}

	reason, err := practiceSkip(ctx, tx, r.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}

	if reason == "" && r.RecipientID == "" {
		reason, err = suppressedSkip(ctx, tx, r.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
	}
	if reason != "" {
		return wrap(inner.MarkSkipped(ctx, tx, r.ID, reason, now))
	}
	return wrap(inner.SendToRoster(ctx, tx, r, now, outbox.RosterMail{
		Roster:    outbox.OwnerRecipients,
		Subject:   subject,
		Text:      text(w.AppBaseURL + "/practices/" + r.PracticeID),
		Alongside: func() error { return recordFirstSend(ctx, tx, r, now) },
	}))
}

// recordFirstSend writes the Practice's one Activity entry, unless another
// Owner's row already has. The lock holds back another worker's send of a
// second row until this one commits.
func recordFirstSend(ctx context.Context, tx *sql.Tx, r outbox.RosterRow, now time.Time) error {
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, table+r.PracticeID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("welcomecredits: lock the send: %w", err)
	}
	var recorded bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM welcome_credits_outbox WHERE practice_id = $1 AND id <> $2 AND sent_at IS NOT NULL)`,
		r.PracticeID, r.ID,
	).Scan(&recorded); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("welcomecredits: read earlier sends: %w", err)
	}
	if recorded {
		return nil
	}
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID:  r.PracticeID,
		SubjectKind: activity.SubjectPractice,
		SubjectID:   r.PracticeID,
		Action:      string(activity.ActionWelcomeCreditsEmailSent),
		Actor:       activity.SystemActor(),
		CreatedAt:   now,
	}); err != nil {
		return fmt.Errorf("welcomecredits: record send: %w", err)
	}
	return nil
}

func wrap(err error) error {
	if err == nil {
		return nil
	}
	return fmt.Errorf("welcomecredits: %w", err)
}

// practiceSkip answers the three skip conditions the Practice's own
// records decide, or "" when none holds.
func practiceSkip(ctx context.Context, tx *sql.Tx, practiceID string) (skipReason, error) {
	var deleting, engaged, founding bool
	if err := tx.QueryRowContext(ctx,
		`SELECT
			p.standing <> 'active',
			EXISTS (SELECT 1 FROM engagements e WHERE e.practice_id = p.id),
			EXISTS (SELECT 1 FROM credit_ledger c WHERE c.practice_id = p.id AND c.origin = 'founding_grant')
		 FROM practices p WHERE p.id = $1`,
		practiceID,
	).Scan(&deleting, &engaged, &founding); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("welcomecredits: recheck practice: %w", err)
	}
	switch {
	case deleting:
		return skipPracticeDeleting, nil
	case founding:
		return skipFoundingGrant, nil
	case engaged:
		return skipEngagementStarted, nil
	}
	return "", nil
}

// suppressedSkip is the skip when the Practice has Owners and none of their
// addresses may be written to, or "".
func suppressedSkip(ctx context.Context, tx *sql.Tx, practiceID string) (skipReason, error) {
	_, emails, err := outbox.OwnerRecipients(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", wrap(err)
	}
	var allSuppressed bool
	if err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(bool_and(EXISTS (
			SELECT 1 FROM email_suppressions es
			WHERE es.address = lower(btrim(a)) AND es.cleared_at IS NULL
		 )), false) FROM unnest($1::text[]) AS a`,
		emails,
	).Scan(&allSuppressed); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("welcomecredits: read suppressions: %w", err)
	}
	if allSuppressed {
		return skipOwnersSuppressed, nil
	}
	return "", nil
}
