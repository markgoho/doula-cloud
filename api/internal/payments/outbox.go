package payments

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/outbox"
)

// payoutSubject and payoutText are the payout-account-incomplete Platform
// Notification's fixed copy (ADR-0009's content rule: no Client name, no
// Engagement/payment detail, nothing identifying who or what tripped
// it). It deliberately does not name which Stripe fields are
// outstanding -- some are personal (date of birth, SSN last 4) and none
// of that belongs in an email body. payoutLink is the only variable.
const payoutSubject = "DoulaCloud: your Practice's payout account needs more information" //nolint:gosec // payout-account copy, not a credential

func payoutText(payoutLink string) string {
	return "Hello,\n\n" +
		"Stripe needs more information before your Practice's payout account can receive payments.\n\n" +
		"Finish setting it up here:\n" +
		payoutLink + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// payoutGraceWindow is how long a payout-account-incomplete Notification
// waits before it is first sent: 00034's grace window, which gives an
// Owner who is mid-form time to finish before being nagged.
const payoutGraceWindow = 48 * time.Hour

// QueuePayoutIncompleteNotification inserts a pending payout_outbox row
// for practiceID, unless one is already pending for this episode, or an
// Owner's own row is still waiting to be sent. Called on the same tx PostAccountWebhookHandler already holds
// for the capability-status update that caused it -- unlike
// billing.QueueOutOfCreditsNotification, there is no rollback this write
// needs to survive, so it does not need its own, separately committed
// write.
//
// next_attempt_at is payoutGraceWindow after clock.Now(ctx), written here
// rather than left to a column DEFAULT (#1992; 00131 drops 00034's
// DEFAULT now() + interval '48 hours'), so a moved clock moves the grace
// window. The claim still compares it against the database's now(), as
// every outbox claim does (outbox.Worker.HandlePending), the way a
// MarkFailed retry already does: a 48-hour margin is far larger than any
// skew between the two.
func QueuePayoutIncompleteNotification(ctx context.Context, tx *sql.Tx, practiceID string) error {
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO payout_outbox (practice_id, next_attempt_at)
		 SELECT $1::uuid, $2::timestamptz WHERE NOT EXISTS (SELECT 1 FROM payout_outbox WHERE practice_id = $1 AND status = 'pending')
		 ON CONFLICT (practice_id) WHERE status = 'pending' AND recipient_staff_id IS NULL DO NOTHING`,
		practiceID, clock.Now(ctx).Add(payoutGraceWindow),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: queue payout-incomplete notification: %w", err)
	}
	return nil
}

// Worker sends due payout_outbox rows -- the Cloud-Scheduler-driven half
// of ADR-0010's outbox (outbox.Worker.HandlePending owns the claim/retry/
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
	return w.Worker("payout_outbox")
}

const payoutClaimQuery = `SELECT id, attempt_count, practice_id, recipient_staff_id
	 FROM payout_outbox
	 WHERE ` + outbox.ClaimDue + `
	 ORDER BY next_attempt_at
	 LIMIT $1
	 FOR UPDATE SKIP LOCKED`

func scanPaymentsRow(rows *sql.Rows) (outbox.RosterRow, error) {
	r, err := outbox.ScanRoster(rows)
	return r, wrapOutboxErr(err)
}

// wrapOutboxErr gives an error from the outbox package (a sibling
// package, so wrapcheck treats its errors as external) this package's
// own prefix, without outbox's own already-descriptive message. Shared
// by both Worker (payout_outbox) and PaymentReceivedWorker
// (payment_outbox.go) -- one prefix for both, since it's a package-level
// concern, not a per-table one.
func wrapOutboxErr(err error) error {
	if err == nil {
		return nil
	}
	// coverage:ignore reason: only reached by a DB failure inside the outbox package, not exercised by unit tests
	return fmt.Errorf("payments: %w", err)
}

// ProcessPending sends every due payout_outbox row within tx. Each row's
// grace window (00034's 48-hour next_attempt_at default) may have
// already resolved itself by the time it comes due, so this rechecks the
// Practice's live stripe_connect_requirements_due before mailing anyone:
// a Practice with nothing outstanding any more is marked skipped with
// nothing to mail, as a Practice with zero Owners is. The Owners are the
// Practice's at the first attempt (outbox.SendToRoster), and each one's
// row makes the same recheck.
func (w Worker) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	return wrapOutboxErr(w.inner().HandlePending(ctx, tx, payoutClaimQuery, scanPaymentsRow, w.send))
}

func (w Worker) send(ctx context.Context, tx *sql.Tx, inner outbox.Worker, r outbox.RosterRow, now time.Time) error {
	stillOutstanding, err := requirementsStillOutstanding(ctx, tx, r.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if !stillOutstanding {
		return wrapOutboxErr(inner.MarkSkipped(ctx, tx, r.ID, outbox.SkipAlreadyResolved, now))
	}

	return wrapOutboxErr(inner.SendToRoster(ctx, tx, r, now, outbox.RosterMail{
		Roster:  outbox.OwnerRecipients,
		Subject: payoutSubject,
		Text:    payoutText(w.AppBaseURL + "/practices/" + r.PracticeID + "/settings/payments"),
	}))
}

// requirementsStillOutstanding reports whether practiceID's live
// stripe_connect_requirements_due is non-empty right now. cardinality(),
// not a Scan into []string: database/sql has no array type, and how a
// bare Scan decodes text[] depends on the driver -- avoided the same way
// the account-webhook tests avoid it (see connectState's comment).
func requirementsStillOutstanding(ctx context.Context, tx *sql.Tx, practiceID string) (bool, error) {
	var count int
	if err := tx.QueryRowContext(ctx,
		`SELECT cardinality(stripe_connect_requirements_due) FROM practices WHERE id = $1`,
		practiceID,
	).Scan(&count); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("payments: check outstanding requirements: %w", err)
	}
	return count > 0, nil
}
