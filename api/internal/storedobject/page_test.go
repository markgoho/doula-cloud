package storedobject_test

import (
	"context"
	"database/sql"
	"fmt"
	"testing"
	"time"

	"doula-cloud/api/internal/storedobject"
	"doula-cloud/api/internal/testdb"
)

const messages = storedobject.MessageAttachments

// fills stores n files that no sweep may delete, because their Engagement is
// not in the database. digit is the first of their Engagement's id, so it
// says where in the order they fall.
func (e *env) fills(digit byte, n int) {
	e.T.Helper()
	for i := range n {
		e.keep(fmt.Sprintf("messages/%c%s/%06d", digit, noSuchID[1:], i))
	}
}

// unnamedAt gives the Client a second Engagement whose id starts with
// digit, and stores a file under it that no Message names.
func (e *env) unnamedAt(digit byte) string {
	e.T.Helper()
	id := testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO engagements (id, client_id, practice_id, kind) SELECT $1, client_id, practice_id, 'postpartum' FROM engagements LIMIT 1 RETURNING id`,
		string(digit)+"0000000-0000-4000-8000-0000000000ff")
	return e.keep("messages/" + id + "/" + unnamedFile)
}

func (e *env) has(paths ...string) int {
	n := 0
	for _, path := range paths {
		if e.store.Has(path) {
			n++
		}
	}
	return n
}

func TestSweep_ReadsOnePageARunAndStillFindsAFileAnywhere(t *testing.T) {
	const files = 50_000
	e := newEnv(t)
	for _, digit := range []byte("1357b") {
		e.fills(digit, files/5)
	}
	first, middle, last := e.unnamedAt('0'), e.unnamedAt('6'), e.unnamedAt('f')

	e.sweeps(messages)
	if e.store.listed > storedobject.PageSize {
		t.Fatalf("one run read %d files, want at most %d", e.store.listed, storedobject.PageSize)
	}
	if e.has(first) != 0 || e.has(middle, last) != 2 {
		t.Errorf("after one run: first stored = %t, others stored = %d, want the first deleted and 2", e.store.Has(first), e.has(middle, last))
	}

	// Each run but the last goes on by a page less the file it starts from,
	// and each deletion takes one more run.
	const cycle = files/(storedobject.PageSize-1) + 1 + 3
	var slowest time.Duration
	for range cycle {
		began := time.Now()
		e.sweeps(messages)
		slowest = max(slowest, time.Since(began))
	}
	t.Logf("%d files: %d runs, the slowest %s", files, cycle+1, slowest)

	if n := e.has(first, middle, last); n != 0 {
		t.Errorf("%d unnamed files are left after a whole cycle", n)
	}
	if n := len(e.stored()); n != files {
		t.Errorf("%d files are stored, want the %d that no sweep may delete", n, files)
	}

	again := e.keep(first)
	for range cycle {
		e.sweeps(messages)
	}
	if e.store.Has(again) {
		t.Error("the sweep did not start again after the last page")
	}
}

func TestSweep_StaysOnAPageUntilNothingOnItIsUnnamed(t *testing.T) {
	const unnamed = 450
	e := newEnv(t)
	for i := range unnamed {
		e.keep(fmt.Sprintf("messages/%s/%06d", e.Engagement.ID, i))
	}
	e.fills('g', storedobject.PageSize)

	for _, left := range []int{250, 50, 0} {
		e.sweeps(messages)
		if got := len(e.stored()) - storedobject.PageSize; got != left {
			t.Fatalf("%d unnamed files are left, want %d", got, left)
		}
	}
}

func TestSweep_LeavesAPageAnotherDrainIsOn(t *testing.T) {
	e := newEnv(t)
	e.DB.OptOutOfOneConnectionPool("two drains overlap on purpose, each on its own connection")
	beside := e.keep(e.messageBeside())
	e.sweeps(storedobject.StaffPictures)
	e.Exec(`INSERT INTO stored_object_sweeps (prefix) VALUES ($1)`, messages)
	other := e.DB.BeginAs(t, testdb.NotificationWorker())
	if err := lock(t.Context(), other); err != nil {
		t.Fatal(err)
	}

	e.sweeps(messages)
	e.requireStored(beside)

	if err := other.Rollback(); err != nil {
		t.Fatal(err)
	}
	e.sweeps(messages)
	e.requireStored()
}

func lock(ctx context.Context, tx *sql.Tx) error {
	_, err := tx.ExecContext(ctx, `SELECT 1 FROM stored_object_sweeps WHERE prefix = $1 FOR UPDATE`, messages)
	return err //nolint:wrapcheck // the test reads it as it is
}
