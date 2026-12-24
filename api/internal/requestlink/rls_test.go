package requestlink_test

import (
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

func seedLink(t *testing.T, db *testdb.DB, practiceID string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_request_links (practice_id, enabled, page_state) VALUES ($1, true, 'pending')`,
		practiceID); err != nil {
		t.Fatalf("seed practice_request_links: %v", err)
	}
}

// With no Practice in the session, no row is visible.
func TestRLS_FailsClosedWithNoSessionVarSet(t *testing.T) {
	db := testdb.New(t)
	seedLink(t, db, fixture.Practice(t, db).ID)

	testdb.RequireFailsClosed(t, db, "practice_request_links")
}

// One Practice's session sees its own row and never another's.
func TestRLS_VisibilityIsScopedToCurrentPractice(t *testing.T) {
	db := testdb.New(t)
	practiceA := fixture.Practice(t, db)
	practiceB := fixture.Practice(t, db)
	seedLink(t, db, practiceA.ID)
	seedLink(t, db, practiceB.ID)

	tx := db.BeginAs(t, testdb.Practice(practiceA.ID))

	seen := testdb.Column[string](t, tx, `SELECT practice_id::text FROM practice_request_links`)
	if len(seen) != 1 || seen[0] != practiceA.ID {
		t.Fatalf("visible rows = %v, want only Practice A's %s", seen, practiceA.ID)
	}
}

// A session acting as Practice A cannot write a row naming Practice B, nor
// change B's.
func TestRLS_RefusesAWriteForAnotherPractice(t *testing.T) {
	db := testdb.New(t)
	practiceA := fixture.Practice(t, db)
	practiceB := fixture.Practice(t, db)
	seedLink(t, db, practiceB.ID)
	tx := db.BeginAs(t, testdb.Practice(practiceA.ID), testdb.Staff(fixture.Staff(t, db, practiceA, fixture.Admin()).ID))

	if got := testdb.RowsAffected(t, tx, `UPDATE practice_request_links SET page_state = 'live' WHERE practice_id = $1`, practiceB.ID); got != 0 {
		t.Fatalf("update touched %d of another Practice's rows, want none", got)
	}
	if _, err := tx.ExecContext(t.Context(),
		`INSERT INTO practice_request_links (practice_id, enabled, page_state) VALUES ($1, true, 'pending')`,
		practiceID(t, db)); err == nil {
		t.Fatal("insert for another Practice succeeded, want it refused")
	}
}

// practiceID seeds one more Practice with no link and returns its id.
func practiceID(t *testing.T, db *testdb.DB) string {
	t.Helper()
	return fixture.Practice(t, db).ID
}

// The schema holds the line the handler holds: a page state exists only
// while the link is on.
func TestSchema_ARowIsOnExactlyWhenItHasAPageState(t *testing.T) {
	db := testdb.New(t)
	practice := fixture.Practice(t, db)

	for name, statement := range map[string]string{
		"on with no state": `INSERT INTO practice_request_links (practice_id, enabled) VALUES ($1, true)`,
		"off with a state": `INSERT INTO practice_request_links (practice_id, enabled, page_state) VALUES ($1, false, 'live')`,
		"off with a probe": `INSERT INTO practice_request_links (practice_id, enabled, page_checked_at) VALUES ($1, false, now())`,
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := db.Admin.ExecContext(t.Context(), statement, practice.ID); err == nil {
				t.Fatal("insert succeeded, want the CHECK to refuse it")
			}
		})
	}
}
