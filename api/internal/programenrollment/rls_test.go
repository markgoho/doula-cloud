package programenrollment_test

import (
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

func seedEnrollment(t *testing.T, db *testdb.DB, p fixture.PracticeRecord) string {
	t.Helper()
	s := fixture.Staff(t, db, p, fixture.Doula())
	return testdb.Scalar[string](t, db.Admin,
		`INSERT INTO program_enrollments (practice_id, membership_id, payer_id, status)
		 SELECT practice_id, id, 'medicaid-ny', 'applied' FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2
		 RETURNING id::text`, p.ID, s.ID)
}

func TestRLS_NothingIsVisibleWithNoSessionVariable(t *testing.T) {
	db := testdb.New(t)
	seedEnrollment(t, db, fixture.Practice(t, db))

	if n := testdb.Scalar[int](t, db.App, `SELECT count(*) FROM program_enrollments`); n != 0 {
		t.Fatalf("rows with no session variable = %d, want 0", n)
	}
}

func TestRLS_APracticeSeesOnlyItsOwn(t *testing.T) {
	db := testdb.New(t)
	a, b := fixture.Practice(t, db), fixture.Practice(t, db)
	mine := seedEnrollment(t, db, a)
	seedEnrollment(t, db, b)

	tx := db.BeginAs(t, testdb.Practice(a.ID))

	if got := testdb.Column[string](t, tx, `SELECT id::text FROM program_enrollments`); len(got) != 1 || got[0] != mine {
		t.Fatalf("enrollments = %v, want only %q", got, mine)
	}
}

func TestRLS_APracticeCannotWriteForAnother(t *testing.T) {
	db := testdb.New(t)
	a, b := fixture.Practice(t, db), fixture.Practice(t, db)
	s := fixture.Staff(t, db, a, fixture.Doula())
	membership := testdb.Scalar[string](t, db.Admin, `SELECT id::text FROM practice_memberships WHERE staff_id = $1`, s.ID)

	tx := db.BeginAs(t, testdb.Practice(b.ID))
	if _, err := tx.ExecContext(t.Context(),
		`INSERT INTO program_enrollments (practice_id, membership_id, payer_id, status) VALUES ($1, $2, 'medicaid-ny', 'applied')`, a.ID, membership); err == nil {
		t.Fatal("expected another Practice's insert to be refused by RLS")
	}
}
