package practicedeletion

import (
	"context"
	"database/sql"
	"doula-cloud/api/internal/practicetimezone"
	"encoding/json/v2"
	"fmt"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/claimsagreement"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/medicaidbilling"
	"doula-cloud/api/internal/outbox"
)

// act names one row practice_deletion_outbox carries -- the Go side of
// the practice_deletion_act enum.
type act string

const (
	actReminder act = "reminder"
	actFinalize act = "finalize"
)

const table = "practice_deletion_outbox"

// enqueue writes one practice_deletion_outbox row, due at dueAt.
// InitiateHandler calls this twice, once per act, in the same
// transaction as the practices row it updates.
// enqueue upserts on the same (practice_id, act, status = 'pending')
// uniqueness the table already enforces, rather than inserting a fresh
// row: a restore-then-reinitiate must move the existing pending row's
// deadline forward, not collide with it or leave a stale one behind for
// the skip-at-send recheck to fire early against. A reminder the last
// deletion still owed one Owner is skipped: its date is no longer true.
func enqueue(ctx context.Context, tx *sql.Tx, practiceID string, a act, dueAt time.Time) error {
	if err := (outbox.Worker{Table: table}).SkipPending(ctx, tx,
		`SELECT id FROM practice_deletion_outbox
		 WHERE practice_id = $1 AND act = $2 AND status = 'pending' AND recipient_staff_id IS NOT NULL FOR UPDATE`,
		outbox.SkipPracticeRestored, clock.Now(ctx), practiceID, a,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return markErr(err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO practice_deletion_outbox (practice_id, act, next_attempt_at)
		 VALUES ($1, $2, $3)
		 ON CONFLICT (practice_id, act) WHERE status = 'pending' AND recipient_staff_id IS NULL
		 DO UPDATE SET next_attempt_at = EXCLUDED.next_attempt_at, attempt_count = 0, last_error = NULL`,
		practiceID, a, dueAt,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("practicedeletion: enqueue %s: %w", a, err)
	}
	return nil
}

// reminderSubject and reminderText are the day-23 reminder's fixed copy,
// mailed to every current Owner. link is the pending-deletion screen an
// Owner restores from.
//
// reminderLeadDays is RestoreWindow minus ReminderLeadTime, in days --
// derived rather than typed twice, so a change to either constant in
// deletion.go cannot leave this copy naming the wrong number.
//
//nolint:gosec // deletion-reminder copy, not a credential
var reminderSubject = fmt.Sprintf(
	"DoulaCloud: your Practice will be deleted in %d days",
	int((RestoreWindow-ReminderLeadTime)/(24*time.Hour)),
)

func reminderText(link string, finalizeOn practicetimezone.Day, billsMedicaid, covered bool) string {
	erased := "every Client's personal details will be erased"
	if billsMedicaid {
		erased += ", with everything kept for Medicaid Claims"
	}
	stays := "Your Practice's Visits and Visit notes, plans, Messages and files, Contracts, Invoices and " +
		"Payments will stay with DoulaCloud, and nobody at your Practice will be able to open them again."
	if covered {
		erased = "every Client's personal details will be erased, with your Practice's Visits and Visit notes, " +
			"plans, Messages and files, the words and signed copies of its Contracts, and everything kept for Medicaid Claims"
		stays = "The amounts and dates of your Practice's Contracts, Invoices and Payments will stay with " +
			"DoulaCloud, and nobody at your Practice will be able to open them again."
	}
	return "Hello,\n\n" +
		"Your Practice is scheduled to be deleted on " + finalizeOn.Time().Format("January 2, 2006") + ".\n\n" +
		"Once that happens, " + erased + ", and any unspent Credits will be lost. This can't be undone.\n\n" +
		stays + "\n\n" +
		"To keep your Practice, or to download its records first, restore it before then:\n" +
		link + "\n\n" +
		"If you have questions, reply to this email.\n"
}

// Worker performs both acts a practice_deletion_outbox row can carry:
// mailing the day-23 reminder to every current Owner, and running the
// day-30 finalization. Hand-written rather than outbox.MailWorker[R] for
// the same reason billing.Worker is: finalize sends no mail at all, and
// reminder goes to every Owner through outbox.SendToRoster.
type Worker struct {
	outbox.Mailer
}

func (w Worker) inner() outbox.Worker {
	return w.Worker(table)
}

type pendingRow struct {
	outbox.RosterRow
	act act
}

const claimQuery = `SELECT id, attempt_count, practice_id, recipient_staff_id, act::text
	 FROM practice_deletion_outbox
	 WHERE ` + outbox.ClaimDue + `
	 ORDER BY next_attempt_at
	 LIMIT $1
	 FOR UPDATE SKIP LOCKED`

func scanRow(rows *sql.Rows) (pendingRow, error) {
	var a string
	r, err := outbox.ScanRoster(rows, &a)
	return pendingRow{RosterRow: r, act: act(a)}, markErr(err)
}

// ProcessPending performs every due reminder or finalization within tx.
func (w Worker) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	if err := w.inner().HandlePending(ctx, tx, claimQuery, scanRow, w.perform); err != nil {
		// coverage:ignore reason: only reached by a DB failure inside the outbox package, not exercised by unit tests
		return fmt.Errorf("practicedeletion: %w", err)
	}
	return nil
}

func (w Worker) perform(ctx context.Context, tx *sql.Tx, inner outbox.Worker, r pendingRow, now time.Time) error {
	switch r.act {
	case actReminder:
		return w.performReminder(ctx, tx, inner, r, now)
	case actFinalize:
		return w.performFinalize(ctx, tx, inner, r, now)
	}
	// coverage:ignore reason: act is constrained by the practice_deletion_act enum, so no other value can be scanned
	return markErr(fmt.Errorf("practicedeletion: unknown act %q", r.act))
}

// performReminder mails every current Owner, unless the Practice's
// standing is no longer pending deletion (restored, or already
// finalized) by the time this row was claimed --
// the skip-at-send recheck the package doc describes. A skip marks the
// row skipped with nothing mailed, and says which of the two it was.
func (w Worker) performReminder(ctx context.Context, tx *sql.Tx, inner outbox.Worker, r pendingRow, now time.Time) error {
	state, err := readDeletionState(ctx, tx, r.PracticeID, false)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if reason, moot := state.skip(); moot {
		return markErr(inner.MarkSkipped(ctx, tx, r.ID, reason, now))
	}
	if state.forTesting {
		return markErr(inner.MarkSkipped(ctx, tx, r.ID, outbox.SkipPracticeForTesting, now))
	}

	// Activity, where the agreement is recorded, is read from inside a
	// Practice, and this worker is inside none.
	if err := enterPractice(ctx, tx, r.PracticeID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	covered, err := claimsagreement.Covered(ctx, tx, r.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return markErr(err)
	}
	finalizeOn, err := practicetimezone.On(ctx, tx, r.PracticeID, state.finalizeAt.Time)
	if err != nil {
		return markErr(err)
	}
	return markErr(inner.SendToRoster(ctx, tx, r.RosterRow, now, outbox.RosterMail{
		Roster:  outbox.OwnerRecipients,
		Carried: "act",
		Subject: reminderSubject,
		Text:    reminderText(w.AppBaseURL+"/practices/"+r.PracticeID+"/settings/delete", finalizeOn, medicaidbilling.On(ctx, tx, r.PracticeID), covered),
	}))
}

// skip is the recheck both acts make: a Practice restored since the row
// was queued, or one already finalized, leaves nothing to do. It asks
// TransitionFinalize, the one declaration of "still pending deletion",
// and names the reason from the standing the Practice is actually in.
func (s deletionState) skip() (outbox.SkipReason, bool) {
	if ok, _ := TransitionFinalize.Check(s.standing); ok {
		return "", false
	}
	if s.standing == StandingDeleted {
		return outbox.SkipAlreadyResolved, true
	}
	return outbox.SkipPracticeRestored, true
}

// performFinalize runs the act itself, unless the same recheck finds the
// Practice was restored or a duplicate claim raced an earlier
// finalization. It locks the practices row FOR UPDATE for the length of
// the cascade, the same reason client.EraseHandler locks a Client's own
// row -- nothing else may observe a half-finalized Practice.
func (w Worker) performFinalize(ctx context.Context, tx *sql.Tx, inner outbox.Worker, r pendingRow, now time.Time) error {
	state, err := readDeletionState(ctx, tx, r.PracticeID, true)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if reason, moot := state.skip(); moot {
		return markErr(inner.MarkSkipped(ctx, tx, r.ID, reason, now))
	}

	if err := finalize(ctx, tx, r.PracticeID, now); err != nil {
		// coverage:ignore reason: every step finalize takes fails only on a DB query failure, not exercised by unit tests
		return err
	}
	return markErr(inner.MarkSent(ctx, tx, r.ID, now))
}

// finalize is the act itself: every Client still on file is erased
// through the same client.Erase ADR-0027 already runs for a single
// Owner-run erasure, any unspent Credit balance is forfeited lot by lot
// (billing.Forfeit), and practices.deleted_at is stamped -- in that
// order, so the Activity row below can name real counts.
func finalize(ctx context.Context, tx *sql.Tx, practiceID string, now time.Time) error {
	// client.Erase writes through the same practice-scoped RLS policies
	// (clients_update and its neighbors) an Owner-initiated erasure
	// request runs behind via staffauth.Middleware -- this worker's own
	// transaction carries no such context otherwise, since its only door
	// so far is the notification-worker one ProcessHandler sets.
	if err := enterPractice(ctx, tx, practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}

	// The cascade skips a Client an Owner already erased, and what her hold
	// kept goes too.
	holds, heldFiles, err := client.FinishHoldsOfPractice(ctx, tx, practiceID, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("practicedeletion: finish holds: %w", err)
	}
	claimFiles, err := client.EraseClaimFilesOfPractice(ctx, tx, practiceID, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("practicedeletion: erase claim files: %w", err)
	}

	clientIDs, err := unerasedClientIDs(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	for _, clientID := range clientIDs {
		if _, err := client.Erase(ctx, tx, practiceID, clientID, activity.SystemActor(), now); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("practicedeletion: erase client %s: %w", clientID, err)
		}
	}

	// The Erasure cascade above reaches Clients only. A request that was
	// never added is a person's name and contact details who is not one,
	// and app_runtime may delete none, so the database's own door does it
	// (00188, #3177).
	var requestsDeleted int
	if err := tx.QueryRowContext(ctx, `SELECT consultation_requests_delete_unconverted()`).Scan(&requestsDeleted); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("practicedeletion: delete consultation requests: %w", err)
	}

	// A covered Practice's records of care go too: the Practice has its
	// export, and HIPAA asks DoulaCloud to destroy what it can (#4696).
	covered, err := claimsagreement.Covered(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return markErr(err)
	}
	if covered {
		if _, err := tx.ExecContext(ctx, `SELECT erase_records_of_care()`); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("practicedeletion: erase records of care: %w", err)
		}
	}

	forfeited, err := billing.Forfeit(ctx, tx, practiceID, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("practicedeletion: forfeit balance: %w", err)
	}

	ok, err := moved(tx.ExecContext(ctx,
		`UPDATE practices SET deleted_at = $1 WHERE id = $2 AND standing = $3`,
		now, practiceID, TransitionFinalize.Requires,
	))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if !ok {
		// coverage:ignore reason: the row cannot leave TransitionFinalize.Requires under performFinalize's own FOR UPDATE lock, which nothing else can write through
		return fmt.Errorf("practicedeletion: practice %s is no longer %s", practiceID, TransitionFinalize.Requires)
	}

	diff, err := json.Marshal(finalizedScope{ClientsErased: len(clientIDs), CreditsForfeited: forfeited, ConsultationRequestsDeleted: requestsDeleted, ClaimFilesErased: heldFiles + claimFiles, HeldRecordsErased: holds, RecordsOfCareErased: covered})
	if err != nil {
		// coverage:ignore reason: a struct of ints always marshals cleanly, not exercised by unit tests
		return fmt.Errorf("practicedeletion: marshal finalized scope: %w", err)
	}
	if err := recordPracticeAct(ctx, tx, practiceID, actionFinalized, diff, activity.SystemActor()); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("practicedeletion: record finalization: %w", err)
	}
	return nil
}

// enterPractice puts tx inside practiceID, as staffauth.Middleware does for a
// request.
func enterPractice(ctx context.Context, tx *sql.Tx, practiceID string) error {
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', $1, true)`, practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("practicedeletion: set current practice id: %w", err)
	}
	return nil
}

// unerasedClientIDs lists every Client under practiceID not already
// erased -- an Owner may have erased one by hand before initiating
// deletion (the only time a live request can reach client.EraseHandler
// at all; the lockout refuses it for the whole window after), and
// finalize must not double-erase her.
func unerasedClientIDs(ctx context.Context, tx *sql.Tx, practiceID string) ([]string, error) {
	rows, err := tx.QueryContext(ctx,
		// merged_into IS NULL excludes the tombstone a merge leaves behind
		// (#813). client.Erase reaches an absorbed record through the
		// survivor's own erasure and through the one SECURITY DEFINER door
		// that can write to a tombstone at all -- calling Erase on the
		// tombstone directly would run redactRecord's plain UPDATE, which
		// clients_update's own USING clause (merged_into IS NULL, 00080)
		// matches zero rows for, and the key would then be destroyed with
		// her name still standing in the row.
		`SELECT id FROM clients WHERE practice_id = $1 AND standing = 'live' FOR UPDATE`,
		practiceID,
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("practicedeletion: list unerased clients: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("practicedeletion: scan client id: %w", err)
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("practicedeletion: iterate clients: %w", err)
	}
	return ids, nil
}

// markErr gives an error from the outbox package -- a sibling package,
// so wrapcheck treats its errors as external -- this package's prefix.
func markErr(err error) error {
	if err == nil {
		return nil
	}
	// coverage:ignore reason: only reached by a DB failure inside the outbox package, not exercised by unit tests
	return fmt.Errorf("practicedeletion: %w", err)
}
