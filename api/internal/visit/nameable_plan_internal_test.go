package visit

import (
	"strings"
	"testing"

	"doula-cloud/api/internal/testdb"
)

// maxStandingsSubplans is about twice the plan this read has.
const maxStandingsSubplans = 40

// TestStandingsQuery_ReadsTheAttachmentIndex holds the read behind every
// Visit picker and every named write to the index on the Engagement, and
// to a small plan. Sequential scans are off because an empty table would
// always be read by one.
func TestStandingsQuery_ReadsTheAttachmentIndex(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Standings Plan Practice")
	tx := db.BeginAs(t, testdb.Practice(practiceID))
	if _, err := tx.ExecContext(t.Context(), `SET LOCAL enable_seqscan = off`); err != nil {
		t.Fatalf("disable sequential scans: %v", err)
	}
	var plan string
	if err := tx.QueryRowContext(t.Context(), "EXPLAIN (FORMAT JSON) "+standingsQuery, practiceID).Scan(&plan); err != nil {
		t.Fatalf("explain: %v", err)
	}
	if !strings.Contains(plan, "engagement_attachments_engagement_staff_idx") {
		t.Errorf("the standings read does not use the index:\n%s", plan)
	}
	if p := testdb.ExplainPlan(t, tx, "the standings read", standingsQuery, []any{practiceID}); p.Subplans > maxStandingsSubplans {
		t.Errorf("the standings read plans %d subplans, ceiling %d: a policy is being inlined into it", p.Subplans, maxStandingsSubplans)
	}
}
