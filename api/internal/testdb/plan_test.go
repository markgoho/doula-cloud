package testdb_test

import (
	"testing"

	"doula-cloud/api/internal/testdb"
)

func TestExplainPlan_CountsSubplansAndReadsTheCost(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Explain Plan Practice")
	tx := db.BeginAs(t, testdb.Practice(practiceID))
	defer func() { _ = tx.Rollback() }()

	p := testdb.ExplainPlan(t, tx, "a correlated read", `SELECT (SELECT count(*) FROM generate_series(1, g)) FROM generate_series(1, $1::int) g`, []any{3})
	if p.Subplans != 1 || p.Cost <= 0 || p.Planning == "" {
		t.Errorf("plan = %+v, want one subplan, a cost and a planning time", p)
	}
}
