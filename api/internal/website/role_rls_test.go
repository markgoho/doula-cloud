package website_test

import (
	"os"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

// TestRLS_TheWebsiteTakesAWriteFromAnOwnerOrAnAdmin proves the database
// refuses what the PUT mount refuses (#4435).
func TestRLS_TheWebsiteTakesAWriteFromAnOwnerOrAnAdmin(t *testing.T) {
	const (
		insertSite  = `INSERT INTO practice_websites (practice_id, mode, own_url) VALUES ($1, 'own', 'https://a.example.com')`
		insertEvent = `INSERT INTO practice_website_events (practice_id, mode, actor_staff_id) VALUES ($1, 'own', $2)`
	)
	// jscpd:ignore-start -- the role table every Practice settings package's test writes over its own table
	for _, tc := range []struct {
		fixture.RoleCase
		allowed bool
	}{
		{fixture.OwnerCase, true},
		{fixture.AdminCase, true},
		{fixture.EmployeeDoulaCase, false},
		{fixture.ContractorDoulaCase, false},
		{fixture.NoRoleCase, false},
	} {
		t.Run(tc.Name, func(t *testing.T) {
			db := testdb.New(t)
			// jscpd:ignore-end
			practice := fixture.Practice(t, db)
			staff := fixture.Staff(t, db, practice, tc.Opts...)
			who := []testdb.SessionVar{testdb.Practice(practice.ID), testdb.Staff(staff.ID)}

			for name, write := range map[string]testdb.Write{
				"website": {Query: insertSite, Args: []any{practice.ID}},
				"event":   {Query: insertEvent, Args: []any{practice.ID, staff.ID}},
			} {
				tx := db.BeginAs(t, who...)
				_, err := tx.ExecContext(t.Context(), write.Query, write.Args...)
				if tc.allowed && err != nil {
					t.Fatalf("%s insert: %v, want it taken", name, err)
				}
				if !tc.allowed && (err == nil || !strings.Contains(err.Error(), "row-level security")) {
					t.Fatalf("%s insert error = %v, want a row-level security refusal", name, err)
				}
				if err := tx.Rollback(); err != nil {
					t.Fatalf("rollback: %v", err)
				}
			}

			testdb.Exec(t, db, insertSite, practice.ID)
			want := int64(0)
			if tc.allowed {
				want = 1
			}
			tx := db.BeginAs(t, who...)
			if got := testdb.RowsAffected(t, tx, `UPDATE practice_websites SET own_url = 'https://b.example.com' WHERE practice_id = $1`, practice.ID); got != want {
				t.Fatalf("update: %d rows, want %d", got, want)
			}
		})
	}
}

// publishedPagesQuery is the query the site's build runs, read from the script
// so the test cannot drift from it.
func publishedPagesQuery(t *testing.T) string {
	t.Helper()
	script, err := os.ReadFile("../../../scripts/sync-practice-pages.ts")
	if err != nil {
		t.Fatalf("read the build's script: %v", err)
	}
	_, rest, found := strings.Cut(string(script), "const PUBLISHED_PAGES = `")
	query, _, closed := strings.Cut(rest, "`;")
	if !found || !closed {
		t.Fatal("PUBLISHED_PAGES is not in the build's script")
	}
	return query
}

// TestPublishedPage_AnAdminsChangeKeepsTheOwnerItNames: the page prints one
// Owner's name and email address, so an Admin who publishes a change must not
// move it to another Owner (#4435).
func TestPublishedPage_AnAdminsChangeKeepsTheOwnerItNames(t *testing.T) {
	db := testdb.New(t)
	practice := fixture.Practice(t, db)
	first := fixture.Staff(t, db, practice, fixture.Owner(), fixture.StaffName("Longest Owner"))
	publisher := fixture.Staff(t, db, practice, fixture.Owner(), fixture.StaffName("Publishing Owner"))
	admin := fixture.Staff(t, db, practice, fixture.Admin(), fixture.StaffName("Ana Reyes"))
	testdb.Exec(t, db, `UPDATE practice_memberships SET created_at = now() - interval '1 year' WHERE staff_id = $1`, first.ID)
	seedWebsite(t, db, practice.ID, "hosted", "")
	publish := func(staffID, ago string) {
		testdb.Exec(t, db, `INSERT INTO practice_website_events (practice_id, mode, actor_staff_id, created_at)
			VALUES ($1, 'hosted', $2, now() - $3::interval)`, practice.ID, staffID, ago)
	}
	contact := func() string {
		return testdb.Scalar[string](t, siteBuilderConn(t, db), `SELECT support_name FROM (`+publishedPagesQuery(t)+`) pages`)
	}

	publish(admin.ID, "3 days")
	if got := contact(); got != "Longest Owner" {
		t.Fatalf("contact = %q with no Owner's publish, want the longest-standing Owner", got)
	}
	publish(publisher.ID, "2 days")
	publish(admin.ID, "1 day")
	if got := contact(); got != "Publishing Owner" {
		t.Fatalf("contact = %q after an Admin's change, want the Owner who published", got)
	}
}
