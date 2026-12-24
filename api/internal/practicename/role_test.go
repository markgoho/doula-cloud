package practicename_test

import (
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

const rename = `UPDATE practices SET name = 'Renamed' WHERE id = $1`

// The database refuses a rename the PUT mount refuses (#4435).
func TestDatabase_TheNameTakesAWriteFromAnOwnerOrAnAdmin(t *testing.T) {
	allowed := map[string]bool{fixture.OwnerCase.Name: true, fixture.AdminCase.Name: true}
	for _, role := range []fixture.RoleCase{
		fixture.OwnerCase, fixture.AdminCase, fixture.EmployeeDoulaCase, fixture.ContractorDoulaCase, fixture.NoRoleCase,
	} {
		t.Run(role.Name, func(t *testing.T) {
			db := testdb.New(t)
			practice := fixture.Practice(t, db)
			staff := fixture.Staff(t, db, practice, role.Opts...)

			requireRename(t, db, practice.ID, allowed[role.Name], testdb.Practice(practice.ID), testdb.Staff(staff.ID))
		})
	}
}

// An Admin of one Practice renames no other, whichever Practice the session
// names, and a session with nobody in it renames none.
func TestDatabase_AnAdminRenamesNoOtherPractice(t *testing.T) {
	db := testdb.New(t)
	own, other := fixture.Practice(t, db), fixture.Practice(t, db)
	admin := testdb.Staff(fixture.Staff(t, db, own, fixture.Admin()).ID)

	requireRename(t, db, other.ID, false, testdb.Practice(own.ID), admin)
	requireRename(t, db, other.ID, false, testdb.Practice(other.ID), admin)
	requireRename(t, db, own.ID, false, testdb.Practice(own.ID))
}

// Any other fact on the Practice's row is not this rule's.
func TestDatabase_AWriteThatKeepsTheNameIsNotRefused(t *testing.T) {
	db := testdb.New(t)
	practice := fixture.Practice(t, db)
	tx := db.BeginAs(t, testdb.Practice(practice.ID))

	if got := testdb.RowsAffected(t, tx, `UPDATE practices SET name = name, timezone = 'America/Chicago' WHERE id = $1`, practice.ID); got != 1 {
		t.Fatalf("rows = %d, want 1", got)
	}
}

func requireRename(t *testing.T, db *testdb.DB, practiceID string, allowed bool, who ...testdb.SessionVar) {
	t.Helper()
	tx := db.BeginAs(t, who...)
	_, err := tx.ExecContext(t.Context(), rename, practiceID)
	if rollbackErr := tx.Rollback(); rollbackErr != nil {
		t.Fatalf("rollback: %v", rollbackErr)
	}
	if allowed && err != nil {
		t.Fatalf("rename: %v, want it taken", err)
	}
	if !allowed && (err == nil || !strings.Contains(err.Error(), "only an Owner or an Admin")) {
		t.Fatalf("rename error = %v, want the name's refusal", err)
	}
}
