package outbox_test

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/testdb"
)

const (
	rowBefore = "a-before"
	rowBad    = "b-bad"
	rowAfter  = "c-after"
	secretKey = "correct-secret"
)

// failingRowWorker mails every row of the scratch table and then fails on
// rowBad, as bad does.
type failingRowWorker struct {
	inner outbox.Worker
	bad   func(ctx context.Context, tx *sql.Tx) error
}

func (w failingRowWorker) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	if err := w.inner.HandlePending(ctx, tx, testClaimQuery, scanTestRow, func(ctx context.Context, tx *sql.Tx, inner outbox.Worker, r testRow, now time.Time) error {
		if r.id == rowBad {
			return w.bad(ctx, tx)
		}
		if err := inner.Sender.Send(ctx, mail.Message{To: r.id}); err != nil {
			return fmt.Errorf("send: %w", err)
		}
		return inner.MarkSent(ctx, tx, r.id, now)
	}); err != nil {
		return fmt.Errorf("failing row worker: %w", err)
	}
	return nil
}

const grantTestTable = `GRANT SELECT, UPDATE ON outbox_test_rows TO PUBLIC`

func adminExec(ctx context.Context, t *testing.T, db *testdb.DB, query string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(ctx, query); err != nil {
		t.Fatalf("%s: %v", query, err)
	}
}

func sentTo(sender *mail.FakeSender) []string {
	var to []string
	for _, m := range sender.Sent() {
		to = append(to, m.To)
	}
	slices.Sort(to)
	return to
}

func TestDrain_OneFailingRowLeavesTheOthersSentOnce(t *testing.T) {
	cases := map[string]func(ctx context.Context, tx *sql.Tx) error{
		"a Go error": func(context.Context, *sql.Tx) error { return errors.New("clearinghouse said no") },
		"a SQL error, which aborts the transaction": func(ctx context.Context, tx *sql.Tx) error {
			_, err := tx.ExecContext(ctx, `SELECT 1/0`)
			return fmt.Errorf("read: %w", err)
		},
		"a panic": func(context.Context, *sql.Tx) error { panic("no such act") },
		"a lost transaction": func(_ context.Context, tx *sql.Tx) error {
			_ = tx.Rollback()
			return errors.New("connection reset")
		},
	}
	for name, bad := range cases {
		t.Run(name, func(t *testing.T) {
			db := testdb.New(t)
			createTestTable(t, db)
			adminExec(t.Context(), t, db, grantTestTable)
			insertTestRow(t, db, rowBefore, 0, -3*time.Minute)
			insertTestRow(t, db, rowBad, 0, -2*time.Minute)
			insertTestRow(t, db, rowAfter, 0, -time.Minute)
			sender := &mail.FakeSender{}
			srv := newDrainServer(db, secretKey, []outbox.Registration{
				{Path: onlyPath, Worker: failingRowWorker{inner: newTestWorker(sender), bad: bad}},
			})
			defer srv.Close()

			for range 2 {
				resp := postTo(t, srv, outbox.DrainPath, secretKey)
				_ = resp.Body.Close()
				if resp.StatusCode != http.StatusOK {
					t.Errorf("status = %d, want %d: a recorded failure is not a failed drain", resp.StatusCode, http.StatusOK)
				}
			}

			for _, id := range []string{rowBefore, rowAfter} {
				if got := readTestRow(t, db, id); got.status != testStatusSent {
					t.Errorf("%s status = %q, want %q", id, got.status, testStatusSent)
				}
			}
			if got, want := sentTo(sender), []string{rowBefore, rowAfter}; !slices.Equal(got, want) {
				t.Errorf("mailed %v, want each row once: %v", got, want)
			}
			got := readTestRow(t, db, rowBad)
			if got.status != testStatusPending || got.attemptCount != 1 || !got.lastError.Valid {
				t.Errorf("%s = %+v, want pending with one attempt and its reason", rowBad, got)
			}
		})
	}
}

// drainRow drains an outbox holding rowID alone, already attempted attempts
// times, through the committing path, and returns the drain's status.
func drainRow(t *testing.T, env *rowEnv, w outbox.Worker, handle func(ctx context.Context, tx *sql.Tx, w outbox.Worker, r testRow) error) int {
	t.Helper()
	adminExec(t.Context(), t, env.DB, grantTestTable)
	srv := newDrainServer(env.DB, secretKey, []outbox.Registration{{Path: onlyPath, Worker: handlingWorker{inner: w, handle: handle}}})
	defer srv.Close()
	resp := postTo(t, srv, outbox.DrainPath, secretKey)
	_ = resp.Body.Close()
	return resp.StatusCode
}

type handlingWorker struct {
	inner  outbox.Worker
	handle func(ctx context.Context, tx *sql.Tx, w outbox.Worker, r testRow) error
}

func (h handlingWorker) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	if err := h.inner.HandlePending(ctx, tx, testClaimQuery, scanTestRow, func(ctx context.Context, tx *sql.Tx, w outbox.Worker, r testRow, _ time.Time) error {
		return h.handle(ctx, tx, w, r)
	}); err != nil {
		return fmt.Errorf("handling worker: %w", err)
	}
	return nil
}

func TestDrain_ARowThatKeepsFailingIsDeadLetteredAfterFiveAttempts(t *testing.T) {
	env := newRowEnv(t, 0)
	calls := 0
	for range outbox.MaxAttempts + 2 {
		adminExec(t.Context(), t, env.DB, `UPDATE outbox_test_rows SET next_attempt_at = now() - interval '1 minute'`)
		drainRow(t, env, newTestWorker(&mail.FakeSender{}), func(context.Context, *sql.Tx, outbox.Worker, testRow) error {
			calls++
			return errTransient
		})
	}

	if calls != 5 {
		t.Errorf("attempted %d times, want 5", calls)
	}
	env.expect(rowWant{status: testStatusDead, attempts: 5, reason: outbox.RetriesExhausted, lastError: errTransient.Error()})
	if at := testdb.Scalar[*time.Time](t, env.DB.Admin, `SELECT dead_lettered_at FROM outbox_test_rows`); at == nil {
		t.Error("dead_lettered_at is not set")
	}
}

func TestDrain_AFailingDeadLetterHookStillLeavesTheRowDeadLettered(t *testing.T) {
	env := newRowEnv(t, outbox.MaxAttempts-1)
	w := newTestWorker(&mail.FakeSender{})
	w.OnDeadLettered = func(context.Context, *sql.Tx, string) error { return errors.New("activity write failed") }

	drainRow(t, env, w, func(context.Context, *sql.Tx, outbox.Worker, testRow) error { return errTransient })

	env.expect(rowWant{status: testStatusDead, attempts: 5, reason: outbox.RetriesExhausted, lastError: "activity write failed"})
}

func TestDrain_ALostTransactionOnTheLastAttemptStillRunsTheDeadLetterHook(t *testing.T) {
	env := newRowEnv(t, outbox.MaxAttempts-1)
	adminExec(t.Context(), t, env.DB, `GRANT INSERT ON outbox_test_rows TO PUBLIC`)
	w := newTestWorker(&mail.FakeSender{})
	w.OnDeadLettered = func(ctx context.Context, tx *sql.Tx, id string) error {
		if _, err := tx.ExecContext(ctx, `INSERT INTO outbox_test_rows (id, status, sent_at) VALUES ($1 || '-entry', 'sent', now())`, id); err != nil {
			return fmt.Errorf("write the entry: %w", err)
		}
		return nil
	}

	drainRow(t, env, w, func(_ context.Context, tx *sql.Tx, _ outbox.Worker, _ testRow) error {
		_ = tx.Rollback()
		return errTransient
	})

	env.expect(rowWant{status: testStatusDead, attempts: 5, reason: outbox.RetriesExhausted, lastError: errTransient.Error()})
	if n := testdb.Scalar[int](t, env.DB.Admin, `SELECT count(*) FROM outbox_test_rows WHERE id = 'row-1-entry'`); n != 1 {
		t.Errorf("entries = %d, want the hook's one", n)
	}
}

func TestDrain_ALostTransactionWhoseRowHasSinceMovedIsNotAFailure(t *testing.T) {
	env := newRowEnv(t, outbox.MaxAttempts-1)

	status := drainRow(t, env, newTestWorker(&mail.FakeSender{}), func(ctx context.Context, tx *sql.Tx, _ outbox.Worker, _ testRow) error {
		_ = tx.Rollback()
		adminExec(ctx, t, env.DB, `UPDATE outbox_test_rows SET status = 'sent', sent_at = now()`)
		return errTransient
	})

	if status != http.StatusOK {
		t.Errorf("status = %d, want 200", status)
	}
	env.expect(rowWant{status: testStatusSent, attempts: 4})
}

func TestDrain_AFailureThatCannotBeRecordedFailsTheDrain(t *testing.T) {
	env := newRowEnv(t, 0)

	status := drainRow(t, env, newTestWorker(&mail.FakeSender{}), func(ctx context.Context, tx *sql.Tx, _ outbox.Worker, _ testRow) error {
		_ = tx.Rollback()
		adminExec(ctx, t, env.DB, `REVOKE UPDATE ON outbox_test_rows FROM PUBLIC`)
		return errTransient
	})

	if status != http.StatusInternalServerError {
		t.Errorf("status = %d, want 500", status)
	}
}

func TestDrain_StopsAtARowItsHandlerLeavesDue(t *testing.T) {
	env := newRowEnv(t, 0)
	calls := 0

	drainRow(t, env, newTestWorker(&mail.FakeSender{}), func(context.Context, *sql.Tx, outbox.Worker, testRow) error {
		calls++
		return nil
	})

	if calls != 2 {
		t.Errorf("handled the row %d times, want the run to stop at the second", calls)
	}
}

func TestDrain_HandlesAtMostMaxBatchRowsInOneTick(t *testing.T) {
	env := newRowEnv(t, 0)
	adminExec(t.Context(), t, env.DB, `INSERT INTO outbox_test_rows (id) SELECT 'more-' || n FROM generate_series(1, 100) n`)

	drainRow(t, env, newTestWorker(&mail.FakeSender{}), func(ctx context.Context, tx *sql.Tx, w outbox.Worker, r testRow) error {
		return w.MarkSent(ctx, tx, r.id, time.Now())
	})

	if left := testdb.Scalar[int](t, env.DB.Admin, `SELECT count(*) FROM outbox_test_rows WHERE status = 'pending'`); left != 1 {
		t.Errorf("%d rows left, want 1 of 101", left)
	}
}

func TestSendOne_ARowNoLongerPendingIsNotMailed(t *testing.T) {
	env := newRowEnv(t, 0)
	adminExec(t.Context(), t, env.DB, `UPDATE outbox_test_rows SET status = 'sent', sent_at = now()`)
	sender := &mail.FakeSender{}
	tx := env.DB.BeginAdmin(t)

	err := newTestWorker(sender).SendOne(t.Context(), tx, outbox.RowMeta{ID: rowID}, time.Now(), mail.Message{To: recipient}, nil)

	if !errors.Is(err, outbox.ErrNotInState) || len(sender.Sent()) != 0 {
		t.Errorf("err = %v with %d mailed, want ErrNotInState and none", err, len(sender.Sent()))
	}
}
