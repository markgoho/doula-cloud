package testdb

import (
	"database/sql"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

// Plan is what EXPLAIN (SUMMARY) says of a query: its subplans, which a
// row-secured table's policy multiplies when it is inlined (00266, 00267),
// its total cost, and the planning time line.
type Plan struct {
	Subplans int
	Cost     float64
	Planning string
}

var totalCost = regexp.MustCompile(`cost=[0-9.]+\.\.([0-9.]+)`)

// ExplainPlan plans query on tx with args, and logs what it found as what.
func ExplainPlan(t *testing.T, tx *sql.Tx, what, query string, args []any) Plan {
	t.Helper()
	rows, err := tx.QueryContext(t.Context(), `EXPLAIN (SUMMARY) `+query, args...)
	if err != nil {
		// coverage:ignore reason: an EXPLAIN that fails is a broken query in the calling test, not exercised by unit tests
		t.Fatalf("explain %s: %v", what, err)
	}
	defer func() { _ = rows.Close() }()
	var p Plan
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			// coverage:ignore reason: row scan failure of EXPLAIN text, not exercised by unit tests
			t.Fatalf("scan plan of %s: %v", what, err)
		}
		if m := totalCost.FindStringSubmatch(line); m != nil && p.Cost == 0 {
			p.Cost, _ = strconv.ParseFloat(m[1], 64)
		}
		if strings.Contains(line, "SubPlan") {
			p.Subplans++
		}
		if strings.Contains(line, "Planning Time") {
			p.Planning = line
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure of EXPLAIN text, not exercised by unit tests
		t.Fatalf("plan rows of %s: %v", what, err)
	}
	t.Logf("%s: %d subplans, cost %.0f, %s", what, p.Subplans, p.Cost, p.Planning)
	return p
}
