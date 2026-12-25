package offer

import (
	"os"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/testdb"
)

// maxNoDoulaSubplans is about twice what the read plans (51).
const maxNoDoulaSubplans = 100

const maxNoDoulaMillis float64 = 500

// seedWaitingCare gives a Practice clients Engagements in five equal parts: a
// Doula on it, an Offer declined, a Doula gone, an Offer still open, and
// nobody ever asked.
func seedWaitingCare(t *testing.T, db *testdb.DB, clients int) (practiceID string) {
	t.Helper()
	practiceID = testdb.SeedPractice(t, db, "No Doula Plan Practice")
	doulaID := testdb.SeedStaffAtPractice(t, db, practiceID, "no-doula-plan", []string{"doula"}, "employee")
	if _, err := db.Admin.ExecContext(t.Context(),
		`WITH c AS (
		     INSERT INTO clients (practice_id, given_name, family_name)
		     SELECT $1, 'Plan', 'Client ' || n FROM generate_series(1, $2::int) n RETURNING id
		 ), e AS (
		     INSERT INTO engagements (client_id, practice_id, status, kind)
		     SELECT id, $1, 'active', 'birth' FROM c RETURNING id
		 ), n AS (SELECT id, row_number() OVER () % 5 AS part, row_number() OVER () AS at FROM e
		 ), a AS (
		     INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason)
		     SELECT id, $3, 'granted', $3, CASE part WHEN 2 THEN now() END,
		            CASE part WHEN 2 THEN $3::uuid END, CASE part WHEN 2 THEN 'taken_off'::attachment_ending END
		       FROM n WHERE part IN (0, 2)
		 )
		 INSERT INTO engagement_offers (engagement_id, staff_id, employment_type, client_first_initial, client_area, due_date, offered_by, expires_at, state, decided_at, decided_by, decided_by_kind)
		 SELECT id, $3, 'employee', 'P', 'Rochester', current_date, $3, now() + interval '7 days', (CASE part WHEN 1 THEN 'declined' ELSE 'offered' END)::offer_state,
		        CASE part WHEN 1 THEN now() + at * interval '1 ms' END, CASE part WHEN 1 THEN $3::uuid END, CASE part WHEN 1 THEN 'staff'::offer_decider_kind END
		   FROM n WHERE part IN (1, 3)`, practiceID, clients, doulaID); err != nil {
		t.Fatalf("seed: %v", err)
	}
	if _, err := db.Admin.ExecContext(t.Context(), `ANALYZE clients, engagements, engagement_attachments, engagement_offers, staff`); err != nil {
		t.Fatalf("analyze: %v", err)
	}
	return practiceID
}

func explainNoDoula(t *testing.T, practiceID string, db *testdb.DB, how string, offeredOnly bool) string {
	t.Helper()
	tx := db.BeginAs(t, testdb.Practice(practiceID))
	if err := client.DisableJIT(t.Context(), tx); err != nil {
		t.Fatalf("disable jit: %v", err)
	}
	args := []any{practiceID, time.Now(), nil, nil, nil, noDoulaPageSize + 1, offeredOnly}
	if p := testdb.ExplainPlan(t, tx, "no doula", noDoulaSelect, args); p.Subplans > maxNoDoulaSubplans {
		t.Errorf("%d subplans, ceiling %d: a policy is being inlined into it", p.Subplans, maxNoDoulaSubplans)
	}
	plan := strings.Join(testdb.Column[string](t, tx, how+noDoulaSelect, args...), "\n")
	for _, index := range []string{"engagement_offers_engagement_idx", "engagement_attachments_engagement_staff_idx"} {
		if !strings.Contains(plan, index) {
			t.Errorf("the plan does not read %s:\n%s", index, plan)
		}
	}
	return plan
}

// TestNoDoulaSelect_PlanStaysSmall guards the Overview's read of care with no
// Doula: no policy inlined into it, and each Engagement's Offers and
// Attachments found by index.
func TestNoDoulaSelect_PlanStaysSmall(t *testing.T) {
	db := testdb.New(t)
	practiceID := seedWaitingCare(t, db, 500)
	for name, offeredOnly := range map[string]bool{"all": false, "offered": true} {
		// A subtest ends its transaction before the next one asks for the connection.
		t.Run(name, func(t *testing.T) { explainNoDoula(t, practiceID, db, "EXPLAIN ", offeredOnly) })
	}
}

// TestWaitingSelect_PlanStaysSmall guards the Offers page's read of Offers not
// yet answered the same way.
func TestWaitingSelect_PlanStaysSmall(t *testing.T) {
	db := testdb.New(t)
	practiceID := seedWaitingCare(t, db, 500)
	tx := db.BeginAs(t, testdb.Practice(practiceID))
	args := []any{practiceID, time.Now(), nil, nil, waitingPageSize + 1}
	if p := testdb.ExplainPlan(t, tx, "waiting offers", waitingSelect, args); p.Subplans > maxNoDoulaSubplans {
		t.Errorf("%d subplans, ceiling %d: a policy is being inlined into it", p.Subplans, maxNoDoulaSubplans)
	}
}

// TestNoDoulaSelectAtScale prices the read at 5,000 Clients, three in five of
// them waiting. It runs only when asked:
//
//	RUN_PERF_TEST=1 go test ./internal/offer/ -run TestNoDoulaSelectAtScale -v
func TestNoDoulaSelectAtScale(t *testing.T) {
	if os.Getenv("RUN_PERF_TEST") == "" {
		t.Skip("set RUN_PERF_TEST=1 to run (seeds thousands of rows)")
	}
	db := testdb.New(t)
	plan := explainNoDoula(t, seedWaitingCare(t, db, 5000), db, "EXPLAIN (ANALYZE, BUFFERS) ", false)
	t.Log(plan)
	m := regexp.MustCompile(`Execution Time: ([0-9.]+) ms`).FindStringSubmatch(plan)
	if m == nil {
		t.Fatal("no execution time")
	}
	if ms, err := strconv.ParseFloat(m[1], 64); err != nil || ms > maxNoDoulaMillis {
		t.Fatalf("execution took %s ms, want at most %.0f", m[1], maxNoDoulaMillis)
	}
}
