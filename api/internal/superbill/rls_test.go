package superbill_test

import (
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

func seedSuperbill(t *testing.T, db *testdb.DB, practiceID, engagementID, status string) string {
	t.Helper()
	id := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO superbills (practice_id, engagement_id) VALUES ($1, $2) RETURNING id`, practiceID, engagementID)
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO superbill_lines (practice_id, superbill_id, position, service_date, service_type, procedure_code, units, place_of_service, diagnosis_code, charge_cents)
		 VALUES ($1, $2, 0, '2027-03-01', 'prenatal', 'T1032', 1, '12', 'Z32.2', 0)`, practiceID, id); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE superbills SET status = $2::superbill_status WHERE id = $1`, id, status); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestRLS_NothingIsVisibleWithNoSessionVariable(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	seedSuperbill(t, db, p.ID, fixture.Engagement(t, db, p).ID, "draft")

	for _, table := range []string{"superbills", "superbill_lines"} {
		if n := testdb.Scalar[int](t, db.App, `SELECT count(*) FROM `+table); n != 0 {
			t.Fatalf("%s rows with no session variable = %d, want 0", table, n)
		}
	}
}

func TestRLS_APracticeSeesOnlyItsOwn(t *testing.T) {
	db := testdb.New(t)
	a, b := fixture.Practice(t, db), fixture.Practice(t, db)
	mine := seedSuperbill(t, db, a.ID, fixture.Engagement(t, db, a).ID, "draft")
	seedSuperbill(t, db, b.ID, fixture.Engagement(t, db, b).ID, "draft")

	tx := db.BeginAs(t, testdb.Practice(a.ID))
	if got := testdb.Column[string](t, tx, `SELECT id FROM superbills`); len(got) != 1 || got[0] != mine {
		t.Fatalf("superbills = %v, want only %q", got, mine)
	}
	if n := testdb.Scalar[int](t, tx, `SELECT count(*) FROM superbill_lines`); n != 1 {
		t.Fatalf("superbill_lines = %d, want 1", n)
	}
}

func TestRLS_AClientSeesOnlyAnIssuedSuperbillOfHerOwnEngagement(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	hers, someoneElses := fixture.Engagement(t, db, p), fixture.Engagement(t, db, p)
	issued := seedSuperbill(t, db, p.ID, hers.ID, "issued")
	seedSuperbill(t, db, p.ID, hers.ID, "draft")
	seedSuperbill(t, db, p.ID, hers.ID, "voided")
	seedSuperbill(t, db, p.ID, someoneElses.ID, "issued")

	tx := db.BeginAs(t, testdb.Client(hers.Client.ID))
	if got := testdb.Column[string](t, tx, `SELECT id FROM superbills`); len(got) != 1 || got[0] != issued {
		t.Fatalf("a Client reads %v, want only her issued Superbill %q", got, issued)
	}
	if n := testdb.Scalar[int](t, tx, `SELECT count(*) FROM superbill_lines`); n != 1 {
		t.Fatalf("a Client reads %d lines, want the issued Superbill's 1", n)
	}
}

func TestRLS_APracticeCannotWriteForAnother(t *testing.T) {
	db := testdb.New(t)
	a, b := fixture.Practice(t, db), fixture.Practice(t, db)
	engagement := fixture.Engagement(t, db, a)

	tx := db.BeginAs(t, testdb.Practice(b.ID))
	if _, err := tx.ExecContext(t.Context(), `INSERT INTO superbills (practice_id, engagement_id) VALUES ($1, $2)`, a.ID, engagement.ID); err == nil {
		t.Fatal("expected another Practice's insert to be refused by RLS")
	}
}
