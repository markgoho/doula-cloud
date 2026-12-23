package outbox_test

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"testing"
	"time"

	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/outbox"
)

// mwRow is the scratch row shape every MailWorker test composes from --
// only what a Compose function needs to decide skip/dead-letter/send/error.
type mwRow struct {
	outcome string
	to      string
}

func scanMWRow(outcome, to string) func(*sql.Rows) (outbox.RowMeta, mwRow, error) {
	return func(rows *sql.Rows) (outbox.RowMeta, mwRow, error) {
		var meta outbox.RowMeta
		if err := rows.Scan(&meta.ID, &meta.AttemptCount); err != nil {
			return meta, mwRow{}, fmt.Errorf("scan mw row: %w", err)
		}
		return meta, mwRow{outcome: outcome, to: to}, nil
	}
}

const (
	composeSend       = "send"
	composeAlready    = "already"
	composeSkipped    = "skipped"
	composeDeadLetter = "deadletter"
	composeBoom       = "boom"
)

// newMailWorker builds a MailWorker[mwRow] whose Compose branches on
// outcome: composeSend returns a message to r.to, composeAlready returns
// ErrAlreadyDone, composeDeadLetter returns a *DeadLetterError, and
// anything else is returned as a plain retryable error.
func newMailWorker(sender mail.Sender, outcome, to string) outbox.MailWorker[mwRow] {
	return outbox.MailWorker[mwRow]{
		Mailer:     outbox.Mailer{Sender: sender, Now: time.Now, From: testFrom, ReplyTo: testReplyTo},
		Table:      testTable,
		ClaimQuery: testClaimQuery,
		Scan:       scanMWRow(outcome, to),
		Compose: func(_ context.Context, _ *sql.Tx, r mwRow, _ time.Time) (string, string, string, error) {
			switch r.outcome {
			case composeSend:
				return r.to, "subject", "text", nil
			case composeAlready:
				return "", "", "", outbox.ErrAlreadyDone
			case composeSkipped:
				return "", "", "", &outbox.SkippedError{Reason: outbox.SkipHourlyCap}
			case composeDeadLetter:
				return "", "", "", &outbox.DeadLetterError{Reason: testDeadReason}
			default:
				return "", "", "", errors.New("compose boom")
			}
		},
	}
}

func TestDeadLetterError_ErrorReturnsReason(t *testing.T) {
	err := &outbox.DeadLetterError{Reason: testDeadReason}
	if err.Error() != testDeadReason {
		t.Fatalf("Error() = %q, want %q", err.Error(), testDeadReason)
	}
}

func TestSkippedError_ErrorNamesTheReason(t *testing.T) {
	err := &outbox.SkippedError{Reason: outbox.SkipHourlyCap}
	if want := "outbox: skipped: hourly_cap"; err.Error() != want {
		t.Fatalf("Error() = %q, want %q", err.Error(), want)
	}
}

func TestMailWorker_Outcomes(t *testing.T) {
	cases := []struct {
		name          string
		compose       string
		sender        *scriptSender
		clear         []string
		wantDelivered int
		want          rowWant
	}{
		{
			name:          "compose sends and marks sent",
			compose:       composeSend,
			sender:        &scriptSender{},
			wantDelivered: 1,
			want:          rowWant{status: testStatusSent},
		},
		{
			name:    "already done marks skipped without sending",
			compose: composeAlready,
			sender:  &scriptSender{},
			want:    rowWant{status: testStatusSkipped, skip: outbox.SkipAlreadyResolved},
		},
		{
			name:    "a SkippedError marks skipped with its own reason and sends nothing",
			compose: composeSkipped,
			sender:  &scriptSender{},
			want:    rowWant{status: testStatusSkipped, skip: outbox.SkipHourlyCap},
		},
		{
			name:    "a DeadLetterError dead-letters on the spot",
			compose: composeDeadLetter,
			sender:  &scriptSender{},
			want:    rowWant{status: testStatusDead, reason: outbox.OwnData, lastError: testDeadReason},
		},
		{
			// With the claim-scan-compose-send-mark loop inside this
			// package, a kind's own Compose returning a plain error crosses
			// no package boundary that needs a wrapOutboxErr of its own:
			// the retry is scheduled directly, storing Compose's own error
			// text on the row unwrapped.
			name:    "a plain Compose error schedules a retry with its own text",
			compose: composeBoom,
			sender:  &scriptSender{},
			want:    rowWant{status: testStatusPending, attempts: 1, lastError: "compose boom"},
		},
		{
			name:          "a send failure schedules a retry",
			compose:       composeSend,
			sender:        &scriptSender{failAll: true},
			wantDelivered: 1,
			want:          rowWant{status: testStatusPending, attempts: 1},
		},
		{
			// A suppressed address (ADR-0029) dead-letters on the spot, the
			// same as every other kind that sends through the wrapped
			// Sender main.go constructs: MailWorker never special-cases
			// mail.ErrSuppressed itself; it reaches the same MarkFailed.
			name:    "a suppressed address dead-letters through the wrapped sender",
			compose: composeSend,
			sender:  &scriptSender{refuse: refusing(recipient)},
			want:    rowWant{status: testStatusDead, reason: outbox.OwnData},
		},
		{
			name:          "marking sent clears the configured terminal columns",
			compose:       composeSend,
			sender:        &scriptSender{},
			clear:         []string{secretA, secretB},
			wantDelivered: 1,
			want:          rowWant{status: testStatusSent, cleared: []string{secretA, secretB}},
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			env := newRowEnv(t, 0)
			w := newMailWorker(c.sender, c.compose, recipient)
			w.ClearOnTerminal = c.clear

			env.inTx(func(tx *sql.Tx) error { return w.ProcessPending(t.Context(), tx) })

			if len(c.sender.sent) != c.wantDelivered {
				t.Errorf("sender saw %d messages, want %d", len(c.sender.sent), c.wantDelivered)
			}
			if c.wantDelivered > 0 && c.sender.sent[0].To != recipient {
				t.Errorf("first message to %q, want %q", c.sender.sent[0].To, recipient)
			}
			env.expect(c.want)
		})
	}
}

// jscpd:ignore-start -- the same worker drive as TestMailWorker_Outcomes, over the AfterSent hook instead of the row

// TestMailWorker_AfterSentStandsOnlyForAMailThatWentOut holds the hook a kind
// uses to record each send: what it writes is kept for a sent row, never for
// a skip, a dead letter or a failed send.
func TestMailWorker_AfterSentStandsOnlyForAMailThatWentOut(t *testing.T) {
	cases := []struct {
		name    string
		compose string
		sender  *scriptSender
		want    bool
	}{
		{"a mail that went out", composeSend, &scriptSender{}, true},
		{"a skip", composeAlready, &scriptSender{}, false},
		{"a dead letter", composeDeadLetter, &scriptSender{}, false},
		{"a send that failed", composeSend, &scriptSender{failAll: true}, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			env := newRowEnv(t, 0)
			w := newMailWorker(c.sender, c.compose, recipient)
			w.AfterSent = func(ctx context.Context, tx *sql.Tx, _ mwRow, _ time.Time) error {
				if _, err := tx.ExecContext(ctx, `UPDATE outbox_test_rows SET secret_a = 'recorded'`); err != nil {
					return fmt.Errorf("record: %w", err)
				}
				return nil
			}

			env.inTx(func(tx *sql.Tx) error { return w.ProcessPending(t.Context(), tx) })

			if got := readTestRow(t, env.DB, rowID).secretA.String == "recorded"; got != c.want {
				t.Fatalf("AfterSent's write kept = %t, want %t", got, c.want)
			}
		})
	}
}

func TestMailWorker_AFailedAfterSentMailsNothingAndIsRecorded(t *testing.T) {
	env := newRowEnv(t, 0)
	sender := &scriptSender{}
	w := newMailWorker(sender, composeSend, recipient)
	w.AfterSent = func(context.Context, *sql.Tx, mwRow, time.Time) error { return errors.New("activity write failed") }

	env.inTx(func(tx *sql.Tx) error { return w.ProcessPending(t.Context(), tx) })

	if len(sender.sent) != 0 {
		t.Errorf("mailed %d messages, want none before the record of it is written", len(sender.sent))
	}
	env.expect(rowWant{status: testStatusPending, attempts: 1, lastError: "activity write failed"})
}

// jscpd:ignore-end
