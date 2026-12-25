package activityfeed

import (
	"database/sql"
	"os"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/testdb"
)

// maxFeedSubplans is the plan's ceiling (#3623). The query on trunk
// before #3623 planned 42: the policies of staff, clients and engagements
// on its five joins, and the operator's name. The fold's two subqueries
// and activity's own policy on them add three. A policy written as a plain
// EXISTS inlines itself once per table it names (00266, 00267), which is
// what the ceiling is for.
const maxFeedSubplans = 45

const (
	planZone = "America/New_York"
	planRole = "owner"
)

// jitAboveCost is Postgres's default jit_above_cost: a plan costed past it
// is compiled first, which took 9.4 s of a 9.5 s read before 00269.
const jitAboveCost = 100000

// The Practice feed's every narrowing plans small: no policy inlined
// into it, with real rows in the tables it reads.
func TestPracticeFeed_PlanStaysSmall(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Feed Plan Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "feed-plan-owner", []string{planRole}, "employee")
	clientID, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Plan Client", "feed-plan@example.com", "active")
	seedMixedActivity(t, db, practiceID, engagementID, ownerID, 500)

	tx := db.BeginAs(t, testdb.Practice(practiceID))
	defer func() { _ = tx.Rollback() }()
	after := &pagecursor.Cursor{At: time.Now(), ID: engagementID} //nolint:forbidigo // #773: a cursor's instant in a plan test
	for name, n := range map[string]narrowing{
		"the first page":     {zone: planZone},
		"a later page":       {zone: planZone, after: after},
		"one kind":           {zone: planZone, actions: []string{string(activity.ActionInvoicePaid)}},
		"a kind with none":   {zone: planZone, actions: activity.ActionsWhere(func(k activity.Kind) bool { return k.Group == activity.GroupPractice })},
		"one person":         {zone: planZone, people: []string{ownerID}},
		"a Client's moments": {zone: planZone, subjects: []string{clientID, engagementID}, actions: clientPageActions},
	} {
		query, args := n.query(practiceID)
		requireSmallPlan(t, tx, name, query, args)
	}
}

func requireSmallPlan(t *testing.T, tx *sql.Tx, what, query string, args []any) {
	t.Helper()
	p := testdb.ExplainPlan(t, tx, what, query, args)
	if p.Cost == 0 || p.Cost >= jitAboveCost {
		t.Errorf("%s costs %.0f, want under jit_above_cost %d", what, p.Cost, jitAboveCost)
	}
	if p.Subplans > maxFeedSubplans {
		t.Errorf("%s plans %d subplans, ceiling %d: a policy is being inlined into it", what, p.Subplans, maxFeedSubplans)
	}
}

// seedMixedActivity writes n rows on one Engagement, a third of them small
// edits in runs, the rest Visits and payments, a minute apart.
func seedMixedActivity(t *testing.T, db *testdb.DB, practiceID, engagementID, staffID string, n int) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_staff_id, created_at)
		 SELECT $1, 'engagement', $2,
		        CASE n % 3 WHEN 0 THEN 'care_plan_edited' WHEN 1 THEN 'visit_logged' ELSE 'invoice_paid' END,
		        '{}'::jsonb, 'staff', $3, now() - (n || ' minutes')::interval
		   FROM generate_series(1, $4) AS n`,
		practiceID, engagementID, staffID, n,
	); err != nil {
		t.Fatalf("seed activity rows: %v", err)
	}
}

// TestPracticeFeedPlanAtScale measures the feed with folding at 5,000
// rows. Run it deliberately:
//
//	RUN_PERF_TEST=1 go test ./internal/activityfeed/... -run TestPracticeFeedPlanAtScale -v
func TestPracticeFeedPlanAtScale(t *testing.T) {
	if os.Getenv("RUN_PERF_TEST") == "" {
		t.Skip("set RUN_PERF_TEST=1 to run (seeds thousands of rows)")
	}
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Feed Scale Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "feed-scale-owner", []string{planRole}, "employee")
	_, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Scale Client", "feed-scale@example.com", "active")
	seedMixedActivity(t, db, practiceID, engagementID, ownerID, 5000)
	quietID := testdb.SeedStaffAtPractice(t, db, practiceID, "feed-scale-quiet", []string{planRole}, "employee")
	quietClient, quietEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Quiet Client", "feed-scale-quiet@example.com", "active")
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_staff_id, created_at)
		 SELECT $1, 'engagement', $2, 'visit_logged', '{}'::jsonb, 'staff', $3, now() - interval '30 days' - (n || ' minutes')::interval
		   FROM generate_series(1, 4) AS n`,
		practiceID, quietEngagement, quietID,
	); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Admin.ExecContext(t.Context(), `ANALYZE activity`); err != nil {
		t.Fatal(err)
	}

	tx := db.BeginAs(t, testdb.Practice(practiceID))
	defer func() { _ = tx.Rollback() }()
	for name, n := range map[string]narrowing{
		"every kind":                 {zone: planZone},
		"money":                      {zone: planZone, actions: []string{string(activity.ActionInvoicePaid)}},
		"kind=practice, none at all": {zone: planZone, actions: activity.ActionsWhere(func(k activity.Kind) bool { return k.Group == activity.GroupPractice })},
		"a quiet person's four":      {zone: planZone, people: []string{quietID}},
		"a quiet Client's moments":   {zone: planZone, subjects: []string{quietClient, quietEngagement}, actions: clientPageActions},
	} {
		t.Logf("%s:", name)
		logPlan(t, tx, n, practiceID)
	}
}

func logPlan(t *testing.T, tx *sql.Tx, n narrowing, practiceID string) {
	t.Helper()
	query, args := n.query(practiceID)
	rows, err := tx.QueryContext(t.Context(), "EXPLAIN (ANALYZE, BUFFERS) "+query, args...)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			t.Fatal(err)
		}
		t.Log(line)
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
}
