package client

import (
	"os"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/testdb"
)

// The ceilings are about twice the plans these reads have.
const (
	maxSearchDoulasSubplans = 60
	maxStandingSubplans     = 160
)

const perfDoulaRole = "doula"

func standingArgs(clientID string) []any {
	return []any{clientID, false, clientID, time.Now()}
}

// TestCareDoulaReads_PlanStaysSmall guards the cost of planning the reads that
// name the Doulas of completed care: one for search and the Engagement record,
// one for the Client record.
func TestCareDoulaReads_PlanStaysSmall(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Care Doulas Plan Practice")
	tx := db.BeginAs(t, testdb.Practice(practiceID))

	for _, read := range []struct {
		what, query string
		args        []any
		ceiling     int
	}{
		{"one Engagement's Doulas", careDoulasQuery, []any{practiceID}, maxSearchDoulasSubplans},
		{"the Client record's care", standingQuery, standingArgs(practiceID), maxStandingSubplans},
	} {
		if p := testdb.ExplainPlan(t, tx, read.what, read.query, read.args); p.Subplans > read.ceiling {
			t.Errorf("%s plans %d subplans, ceiling %d: a policy is being inlined into it", read.what, p.Subplans, read.ceiling)
		}
	}
}

// TestCareDoulaReadsAtScale prices the same reads for one Client among 5,000
// with completed care. It seeds thousands of rows, so it runs only when asked:
//
//	RUN_PERF_TEST=1 go test ./internal/client/ -run TestCareDoulaReadsAtScale -v
func TestCareDoulaReadsAtScale(t *testing.T) {
	if os.Getenv("RUN_PERF_TEST") == "" {
		t.Skip("set RUN_PERF_TEST=1 to run (seeds thousands of rows)")
	}
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Care Doulas Perf Practice")
	doulaID := testdb.SeedStaffAtPractice(t, db, practiceID, "care-perf-doula", []string{perfDoulaRole}, "employee")
	if _, err := db.Admin.ExecContext(t.Context(),
		`WITH c AS (
		     INSERT INTO clients (practice_id, given_name) SELECT $1, 'Perf' FROM generate_series(1, 5000) RETURNING id
		 ), e AS (
		     INSERT INTO engagements (client_id, practice_id, status, kind, ending_reason, birth_outcome)
		     SELECT id, $1, 'completed', 'birth', 'care_complete', 'unknown' FROM c RETURNING id
		 )
		 INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason)
		 SELECT e.id, $2, 'granted', $2, now(), $2, 'engagement_completed' FROM e CROSS JOIN generate_series(1, 4)`,
		practiceID, doulaID); err != nil {
		t.Fatalf("seed: %v", err)
	}
	if _, err := db.Admin.ExecContext(t.Context(), `ANALYZE clients, engagements, engagement_attachments`); err != nil {
		t.Fatalf("analyze: %v", err)
	}
	clientID := testdb.Scalar[string](t, db.Admin, `SELECT client_id FROM engagements ORDER BY id LIMIT 1`)
	engagementID := testdb.Scalar[string](t, db.Admin, `SELECT id FROM engagements ORDER BY id LIMIT 1`)
	tx := db.BeginAs(t, testdb.Practice(practiceID))
	explainWithinCeiling(t, tx, "one Engagement's Doulas", careDoulasQuery, []any{engagementID})
	explainWithinCeiling(t, tx, "the Client record's care", standingQuery, standingArgs(clientID))
}

// TestCareDoulaReads_ReadTheAttachmentIndex proves both reads find ended
// Attachments by index. Sequential scans are off because an empty table would
// always be read by one.
func TestCareDoulaReads_ReadTheAttachmentIndex(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Care Doulas Index Practice")
	tx := db.BeginAs(t, testdb.Practice(practiceID))
	if _, err := tx.ExecContext(t.Context(), `SET LOCAL enable_seqscan = off`); err != nil {
		t.Fatalf("disable sequential scans: %v", err)
	}
	for what, read := range map[string]struct {
		query string
		args  []any
	}{
		"one Engagement's Doulas":  {careDoulasQuery, []any{practiceID}},
		"the Client record's care": {standingQuery, standingArgs(practiceID)},
	} {
		var plan string
		if err := tx.QueryRowContext(t.Context(), "EXPLAIN (FORMAT JSON) "+read.query, read.args...).Scan(&plan); err != nil {
			t.Fatalf("explain %s: %v", what, err)
		}
		if !strings.Contains(plan, "engagement_attachments_engagement_staff_idx") {
			t.Errorf("%s does not read the index:\n%s", what, plan)
		}
	}
}
