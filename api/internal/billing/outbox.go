package billing

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/tasknudge"
)

// lowCreditSubject and lowCreditText are the out-of-Credits Platform
// Notification's fixed copy (ADR-0009's content rule: no Client name, no
// Engagement detail, no Staff member -- nothing identifying who tripped
// the wall or which Client caused it). billingLink is the only variable.
const lowCreditSubject = "DoulaCloud: your Practice is out of Credits" //nolint:gosec // billing Credits copy, not a credential

func lowCreditText(billingLink string) string {
	return "Hello,\n\n" +
		"Your Practice has used all of its Credits. Starting work with a Client uses one Credit, " +
		"for a birth or for postpartum care on its own. You can't start new work until your Practice has more. " +
		"Work you've already started isn't affected.\n\n" +
		"Buy more Credits here:\n" +
		billingLink + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// ShouldQueueOutOfCreditsNotification reports whether QueueOutOfCreditsNotification
// should run for practiceID: true unless a low_credit_outbox row already
// exists for this Practice from the current "out of Credits" episode --
// one created after the Practice's most recent 'purchase' credit_ledger
// row (or, if it has never purchased, any row at all). It must run on
// the caller's own tx, before that tx is rolled back: credit_ledger is
// practice-tier RLS, and this is the last point in
// engagement.CreateHandler's request where app.current_practice_id is
// still set.
func ShouldQueueOutOfCreditsNotification(ctx context.Context, tx *sql.Tx, practiceID string) (bool, error) {
	var should bool
	err := tx.QueryRowContext(ctx,
		`SELECT NOT EXISTS (
			SELECT 1 FROM low_credit_outbox o
			WHERE o.practice_id = $1
			AND o.created_at > COALESCE(
				(SELECT MAX(created_at) FROM credit_ledger WHERE practice_id = $1 AND origin = 'purchase'),
				'-infinity'::timestamptz
			)
		)`,
		practiceID,
	).Scan(&should)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("billing: check out-of-credits notification dedupe: %w", err)
	}
	return should, nil
}

// QueueOutOfCreditsNotification inserts a pending low_credit_outbox row
// for practiceID. Unlike ConsumeCredit, it runs on db, not the caller's
// tx: the caller reaches this only after ErrNoCreditsRemaining, once
// that tx has already been rolled back (its Client/Engagement inserts
// must not survive), so the queued row needs its own, separately
// committed write to survive that rollback. ON CONFLICT DO NOTHING
// guards the race between two concurrent requests that both observed a
// zero balance before either's rollback ran, and nothing is queued while
// any Owner's own row is still waiting to be sent. enq is ADR-0013's Cloud
// Tasks nudge; unlike portalinvite.InviteHandler and
// staffauth.EndSessionsHandler, this write commits on its own (the
// ExecContext above, autocommitted), so the nudge fires immediately
// rather than through tasknudge.Register/Drain -- there is no later
// commit to wait for. Nudging even when ON CONFLICT no-oped (the row was
// already pending) is harmless: the worker just processes a row that was
// already due.
func QueueOutOfCreditsNotification(ctx context.Context, db *sql.DB, practiceID string, enq tasknudge.Enqueuer) error {
	if _, err := db.ExecContext(ctx,
		`INSERT INTO low_credit_outbox (practice_id)
		 SELECT $1::uuid WHERE NOT EXISTS (SELECT 1 FROM low_credit_outbox WHERE practice_id = $1 AND status = 'pending')
		 ON CONFLICT (practice_id) WHERE status = 'pending' AND recipient_staff_id IS NULL DO NOTHING`,
		practiceID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("billing: queue out-of-credits notification: %w", err)
	}
	tasknudge.Fire(enq, tasknudge.LowCredit)(ctx)
	return nil
}

// Worker sends due low_credit_outbox rows -- the Cloud-Scheduler-driven
// half of ADR-0010's outbox (outbox.Worker.HandlePending owns the claim/retry/
// dead-letter machinery every mail kind shares).
//
// Hand-written rather than built on outbox.MailWorker[R] (#839): it mails
// every Owner the Practice currently has, through outbox.SendToRoster,
// rather than one fixed address a Compose function could return. outbox.Mailer is still embedded, so no field
// here redeclares Sender, Now, AppBaseURL, From or ReplyTo.
type Worker struct {
	outbox.Mailer
}

func (w Worker) inner() outbox.Worker {
	return w.Worker("low_credit_outbox")
}

const claimQuery = `SELECT id, attempt_count, practice_id, recipient_staff_id
	 FROM low_credit_outbox
	 WHERE ` + outbox.ClaimDue + `
	 ORDER BY next_attempt_at
	 LIMIT $1
	 FOR UPDATE SKIP LOCKED`

func scanRow(rows *sql.Rows) (outbox.RosterRow, error) {
	r, err := outbox.ScanRoster(rows)
	return r, wrapOutboxErr(err)
}

// wrapOutboxErr gives an error from the outbox package (a sibling
// package, so wrapcheck treats its errors as external) this package's
// own prefix, without outbox's own already-descriptive message.
func wrapOutboxErr(err error) error {
	if err == nil {
		return nil
	}
	// coverage:ignore reason: only reached by a DB failure inside the outbox package, not exercised by unit tests
	return fmt.Errorf("billing: %w", err)
}

// ProcessPending sends every due low_credit_outbox row within tx, to the
// Practice's Owners at the first attempt (outbox.SendToRoster).
func (w Worker) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	return wrapOutboxErr(w.inner().HandlePending(ctx, tx, claimQuery, scanRow, w.send))
}

func (w Worker) send(ctx context.Context, tx *sql.Tx, inner outbox.Worker, r outbox.RosterRow, now time.Time) error {
	return wrapOutboxErr(inner.SendToRoster(ctx, tx, r, now, outbox.RosterMail{
		Roster:  outbox.OwnerRecipients,
		Subject: lowCreditSubject,
		Text:    lowCreditText(w.AppBaseURL + "/practices/" + r.PracticeID + "/billing"),
	}))
}
