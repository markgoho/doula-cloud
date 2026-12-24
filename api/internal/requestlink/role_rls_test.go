package requestlink_test

import (
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

// The database refuses what the PUT mount refuses (#4435).
func TestRLS_TheLinkTakesAWriteFromAnOwnerOrAnAdmin(t *testing.T) {
	// jscpd:ignore-start -- the role table every Practice settings package's test writes over its own table
	allowed := map[string]bool{fixture.OwnerCase.Name: true, fixture.AdminCase.Name: true}
	for _, role := range []fixture.RoleCase{
		fixture.OwnerCase, fixture.AdminCase, fixture.EmployeeDoulaCase, fixture.ContractorDoulaCase, fixture.NoRoleCase,
	} {
		t.Run(role.Name, func(t *testing.T) {
			db := testdb.New(t)
			practice := fixture.Practice(t, db)
			staff := fixture.Staff(t, db, practice, role.Opts...)
			// jscpd:ignore-end

			tx := db.BeginAs(t, testdb.Practice(practice.ID), testdb.Staff(staff.ID))
			_, err := tx.ExecContext(t.Context(),
				`INSERT INTO practice_request_links (practice_id, enabled, page_state) VALUES ($1, true, 'pending')`, practice.ID)
			if allowed[role.Name] {
				if err != nil {
					t.Fatalf("insert: %v, want it taken", err)
				}
			} else if err == nil || !strings.Contains(err.Error(), "row-level security") {
				t.Fatalf("insert error = %v, want a row-level security refusal", err)
			}
			if err := tx.Rollback(); err != nil {
				t.Fatalf("rollback: %v", err)
			}

			seedLink(t, db, practice.ID)
			tx = db.BeginAs(t, testdb.Practice(practice.ID), testdb.Staff(staff.ID))
			rows := testdb.RowsAffected(t, tx,
				`UPDATE practice_request_links SET enabled = false, page_state = NULL WHERE practice_id = $1`, practice.ID)
			if (rows == 1) != allowed[role.Name] {
				t.Fatalf("update touched %d rows", rows)
			}
		})
	}
}
