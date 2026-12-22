package export

import (
	"regexp"
	"testing"

	"doula-cloud/api/internal/testdb"
)

const retryState = "the send worker's own retry state"

// notExported names what the archive leaves out of the claim tables, and why.
var notExported = map[string]string{
	"visit_billing_claims":              "a mirror of claim_visit.csv and superbill_line.csv, kept for its unique index",
	"claim_submissions.attempt_count":   retryState,
	"claim_submissions.next_attempt_at": retryState,
	"claim_submissions.last_error":      retryState,
}

func TestEntities_CarryEveryColumnOfEveryClaimTable(t *testing.T) {
	db := testdb.New(t)
	rows, err := db.Admin.QueryContext(t.Context(),
		`SELECT c.table_name, c.column_name FROM information_schema.columns c
		   JOIN information_schema.tables t USING (table_schema, table_name)
		  WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE' AND c.table_name ~ '(^|_)claims?(_|$)'`)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	seen := map[string]bool{}
	for rows.Next() {
		var table, column string
		if err := rows.Scan(&table, &column); err != nil {
			t.Fatal(err)
		}
		seen[table] = true
		if notExported[table] != "" || notExported[table+"."+column] != "" {
			continue
		}
		if !exported(table, column) {
			t.Errorf("no file in the archive carries %s.%s: add it to entities(), or to notExported with the reason", table, column)
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	for _, table := range []string{"claims", "claim_versions", "claim_files", "practice_claim_charges", "visit_billing_claims"} {
		if !seen[table] {
			t.Errorf("the guard does not see %s, so it proves nothing about it", table)
		}
	}
}

func exported(table, column string) bool {
	from := regexp.MustCompile(`(?:FROM|JOIN)\s+` + table + `\b`)
	named := regexp.MustCompile(`\b` + column + `\b`)
	for _, e := range entities() {
		if from.MatchString(e.query) && named.MatchString(e.query) {
			return true
		}
	}
	return false
}
