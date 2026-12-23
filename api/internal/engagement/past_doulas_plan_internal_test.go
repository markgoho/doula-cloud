package engagement

import (
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/testdb"
)

// TestPastDoulas_PlanStaysSmall guards the cost of planning the read of who
// held completed care, whose ceiling is about twice its plan.
func TestPastDoulas_PlanStaysSmall(t *testing.T) {
	const maxSubplans = 50
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Past Doulas Plan Practice")
	tx := db.BeginAs(t, testdb.Practice(practiceID))

	if p := testdb.ExplainPlan(t, tx, "past Doulas", pastDoulasQuery, []any{practiceID, activity.DepartedStaffName}); p.Subplans > maxSubplans {
		t.Errorf("past Doulas plan %d subplans, ceiling %d: a policy is being inlined into it", p.Subplans, maxSubplans)
	}
}
