package contracts_test

import (
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

// TestRLS_EachTemplateRefusesTheRolesItsMountRefuses proves both template
// tables refuse at the database what their PUT mounts refuse, and a delete
// from anyone.
func TestRLS_EachTemplateRefusesTheRolesItsMountRefuses(t *testing.T) {
	tables := []struct {
		name   string
		insert string
		update string
		admin  bool
	}{
		{
			"contract_templates",
			`INSERT INTO contract_templates (practice_id, prose) VALUES ($1, 'Terms')`,
			`UPDATE contract_templates SET prose = 'Changed' WHERE practice_id = $1`,
			false,
		},
		{
			"plan_templates",
			`INSERT INTO plan_templates (practice_id, plan_type, fields) VALUES ($1, 'care_plan', '[]')`,
			`UPDATE plan_templates SET fields = '[]' WHERE practice_id = $1`,
			true,
		},
	}
	roles := []fixture.RoleCase{fixture.OwnerCase, fixture.AdminCase, fixture.EmployeeDoulaCase, fixture.ContractorDoulaCase, fixture.NoRoleCase}

	for _, table := range tables {
		for _, role := range roles {
			t.Run(table.name+"/"+role.Name, func(t *testing.T) {
				db := testdb.New(t)
				practice := fixture.Practice(t, db)
				staff := fixture.Staff(t, db, practice, role.Opts...)
				allowed := role.Name == fixture.OwnerCase.Name || table.admin && role.Name == fixture.AdminCase.Name
				who := []testdb.SessionVar{testdb.Practice(practice.ID), testdb.Staff(staff.ID)}

				tx := db.BeginAs(t, who...)
				_, err := tx.ExecContext(t.Context(), table.insert, practice.ID)
				switch {
				case allowed && err != nil:
					t.Fatalf("an allowed insert: %v", err)
				case !allowed && (err == nil || !strings.Contains(err.Error(), "row-level security")):
					t.Fatalf("insert error = %v, want a row-level security refusal", err)
				}
				if err := tx.Rollback(); err != nil {
					t.Fatalf("rollback: %v", err)
				}

				if _, err := db.Admin.ExecContext(t.Context(), table.insert, practice.ID); err != nil {
					t.Fatalf("seed %s: %v", table.name, err)
				}
				tx = db.BeginAs(t, who...)
				want := int64(0)
				if allowed {
					want = 1
				}
				if rows := testdb.RowsAffected(t, tx, table.update, practice.ID); rows != want {
					t.Fatalf("update: %d rows affected, want %d", rows, want)
				}
				if rows := testdb.RowsAffected(t, tx, `DELETE FROM `+table.name+` WHERE practice_id = $1`, practice.ID); rows != 0 {
					t.Fatalf("delete: %d rows affected, want 0", rows)
				}
			})
		}
	}
}
