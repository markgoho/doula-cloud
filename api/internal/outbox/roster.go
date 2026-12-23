package outbox

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"time"

	"doula-cloud/api/internal/mail"
)

// RosterRow is a claimed row of an outbox whose mail goes to several Staff
// members of one Practice (#4196). It is queued with no RecipientID, and
// SendToRoster gives it one on its first attempt.
type RosterRow struct {
	RowMeta
	PracticeID  string
	RecipientID string
}

// ScanRoster scans a claimed row whose first four columns are its id,
// attempt_count, practice_id and recipient_staff_id into a RosterRow, and the
// rest of its columns into dest.
func ScanRoster(rows *sql.Rows, dest ...any) (RosterRow, error) {
	var r RosterRow
	var recipient sql.NullString
	meta, err := ScanMeta(rows, append([]any{&r.PracticeID, &recipient}, dest...)...)
	r.RowMeta, r.RecipientID = meta, recipient.String
	return r, err
}

// RosterMail is one message to each Staff member a roster names. Carried is
// the outbox table's own columns, beyond practice_id and the lifecycle's, that
// each recipient's row keeps. Alongside is SendOne's.
type RosterMail struct {
	Roster        func(ctx context.Context, tx *sql.Tx, practiceID string) (staffIDs, emails []string, err error)
	Carried       string
	Subject, Text string
	Alongside     func() error
}

// SendToRoster mails m so that every recipient has a row of their own, with
// its own attempts and its own transaction: no failure can repeat a mail to
// somebody it has reached. On a row's first attempt it resolves the roster,
// keeps the row for the first person and adds one for each of the others,
// which the drain claims next. Somebody who joins after that is not mailed for
// this event, and somebody no longer on the roster when their own row is tried
// is skipped.
func (w Worker) SendToRoster(ctx context.Context, tx *sql.Tx, row RosterRow, now time.Time, m RosterMail) error {
	staffIDs, emails, err := m.Roster(ctx, tx, row.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	at := slices.Index(staffIDs, row.RecipientID)
	if row.RecipientID == "" && len(staffIDs) > 0 {
		if err := w.addressEach(ctx, tx, row.ID, m.Carried, staffIDs); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			return err
		}
		at = 0
	}
	if at < 0 {
		return w.MarkSkipped(ctx, tx, row.ID, SkipNoRecipients, now)
	}
	return w.SendOne(ctx, tx, row.RowMeta, now, mail.Message{
		To: emails[at], From: w.From, ReplyTo: w.ReplyTo, Subject: m.Subject, Text: m.Text,
	}, m.Alongside)
}

func (w Worker) addressEach(ctx context.Context, tx *sql.Tx, id, carried string, staffIDs []string) error {
	columns := "practice_id, next_attempt_at, created_at"
	if carried != "" {
		columns += ", " + carried
	}
	//nolint:gosec // built from w.Table and Carried, compile-time constants each package supplies
	address := fmt.Sprintf(`UPDATE %s SET recipient_staff_id = $2 WHERE id = $1`, w.Table)
	if _, err := tx.ExecContext(ctx, address, id, staffIDs[0]); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("outbox: address %s row: %w", w.Table, err)
	}
	//nolint:gosec // as above
	others := fmt.Sprintf(`INSERT INTO %s (%s, recipient_staff_id) SELECT %s, other FROM %s, unnest($2::uuid[]) AS other WHERE id = $1`,
		w.Table, columns, columns, w.Table)
	if _, err := tx.ExecContext(ctx, others, id, staffIDs[1:]); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("outbox: add %s rows for the other recipients: %w", w.Table, err)
	}
	return nil
}
