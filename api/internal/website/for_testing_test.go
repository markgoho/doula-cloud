package website_test

import (
	"database/sql"
	"os"
	"regexp"
	"testing"

	"doula-cloud/api/internal/testdb"
)

// syncQuery reads one of the queries scripts/sync-practice-pages.ts runs,
// so the test below holds the query the build actually sends, not a copy.
func syncQuery(t *testing.T, name string) string {
	t.Helper()
	source, err := os.ReadFile("../../../scripts/sync-practice-pages.ts")
	if err != nil {
		t.Fatalf("read the sync script: %v", err)
	}
	match := regexp.MustCompile("(?s)const " + name + " = `(.*?)`").FindSubmatch(source)
	if match == nil {
		t.Fatalf("scripts/sync-practice-pages.ts has no query %s", name)
	}
	return string(match[1])
}

// TestSync_LeavesAPracticeForTestingOffTheSite holds #3351: a Practice
// marked for_testing has neither a Practice page nor a request page in the
// bundle the site builds from, whatever it has turned on.
func TestSync_LeavesAPracticeForTestingOffTheSite(t *testing.T) {
	db := testdb.New(t)
	business := testdb.SeedPractice(t, db, "Rochester Doulas")
	proof := testdb.SeedPractice(t, db, "Bounce loop proof")
	for _, practiceID := range []string{business, proof} {
		seedWebsite(t, db, practiceID, "hosted", "")
		if _, err := db.Admin.ExecContext(t.Context(),
			`INSERT INTO practice_request_links (practice_id, enabled, page_state) VALUES ($1, true, 'pending')`,
			practiceID,
		); err != nil {
			t.Fatalf("seed practice_request_links: %v", err)
		}
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practices SET for_testing = true WHERE id = $1`, proof,
	); err != nil {
		t.Fatalf("mark the Practice for testing: %v", err)
	}

	conn := siteBuilderConn(t, db)
	for _, name := range []string{"PUBLISHED_PAGES", "REQUEST_LINKS"} {
		if slugs := firstColumn(t, conn, name); len(slugs) != 1 || slugs[0] != business {
			t.Fatalf("%s returned %v, want only the business Practice %s", name, slugs, business)
		}
	}
}

// firstColumn runs the sync script's query name and returns its first
// column, the slug, from every row.
func firstColumn(t *testing.T, conn *sql.Conn, name string) []string {
	t.Helper()
	rows, err := conn.QueryContext(t.Context(), syncQuery(t, name))
	if err != nil {
		t.Fatalf("run %s as site_builder: %v", name, err)
	}
	defer func() { _ = rows.Close() }()
	columns, err := rows.Columns()
	if err != nil {
		t.Fatalf("%s columns: %v", name, err)
	}
	var slugs []string
	for rows.Next() {
		values := make([]any, len(columns))
		pointers := make([]any, len(columns))
		for i := range values {
			pointers[i] = &values[i]
		}
		if err := rows.Scan(pointers...); err != nil {
			t.Fatalf("%s scan: %v", name, err)
		}
		slug, _ := values[0].(string)
		slugs = append(slugs, slug)
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("%s rows: %v", name, err)
	}
	return slugs
}
