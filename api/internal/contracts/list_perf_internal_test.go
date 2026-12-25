package contracts

import (
	"database/sql"
	"fmt"
	"os"
	"regexp"
	"strconv"
	"strings"
	"testing"

	"doula-cloud/api/internal/testdb"
)

const maxListExecutionMillis = 500

var executionTime = regexp.MustCompile(`Execution Time: ([0-9.]+) ms`)

// TestListQueryPlanAtScale prices the Contracts list's page query for the
// first page in each view and order at a Practice of 5,000 Contracts spread
// over the four states, well past a fourteen-doula agency's book. As the app
// role, under row security, every view in every order has to run under a
// generous ceiling after JIT is off, as the handler's transaction leaves it.
// Row security keeps the planner off any index on status, so the plan sorts
// the Practice's Contracts and the ceiling is the whole assertion. The page,
// the count and the export are priced again narrowed to one Doula, with half
// the care completed (#4119), and so are the void requests (#4231), one open on
// each tenth Contract. It seeds thousands of rows, so it runs only when asked:
//
//	RUN_PERF_TEST=1 go test ./internal/contracts/ -run TestListQueryPlanAtScale -v
//
// It lives in package contracts so it EXPLAINs the query the handler builds,
// not a copy of it.
func TestListQueryPlanAtScale(t *testing.T) {
	if os.Getenv("RUN_PERF_TEST") == "" {
		t.Skip("set RUN_PERF_TEST=1 to run (seeds thousands of rows)")
	}

	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Contracts Perf Practice")
	const rowCount = 5000
	if _, err := db.Admin.ExecContext(t.Context(),
		`WITH c AS (
		     INSERT INTO clients (practice_id, given_name, family_name)
		     SELECT $1, 'Perf', 'Client ' || n FROM generate_series(1, $2) AS n
		     RETURNING id
		 ), e AS (
		     INSERT INTO engagements (client_id, practice_id, status, kind)
		     SELECT id, $1, 'active', 'birth' FROM c
		     RETURNING id
		 ), numbered AS (
		     SELECT id, row_number() OVER () AS n FROM e
		 )
		 INSERT INTO contracts (engagement_id, status, prose, amount_cents, created_at, sent_at, signed_at, voided_at)
		 SELECT id, s.status::contract_status, '', 150000,
		        now() - (n % 400 + 4) * interval '1 hour',
		        CASE WHEN s.status <> 'draft' THEN now() - (n % 400 + 3) * interval '1 hour' END,
		        CASE WHEN s.status IN ('signed', 'voided') THEN now() - (n % 400 + 2) * interval '1 hour' END,
		        CASE WHEN s.status = 'voided' THEN now() - (n % 400 + 1) * interval '1 hour' END
		   FROM numbered
		   JOIN (VALUES (0, 'draft'), (1, 'sent'), (2, 'signed'), (3, 'voided')) AS s(slot, status) ON s.slot = n % 4`,
		practiceID, rowCount); err != nil {
		t.Fatalf("seed: %v", err)
	}
	doula := seedCareAtScale(t, db, practiceID, rowCount)
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO contract_void_requests (contract_id, engagement_id, practice_id, requested_by, reason)
		 SELECT id, engagement_id, $1, $2, 'Wrong fee' FROM (SELECT id, engagement_id, row_number() OVER (ORDER BY id) AS n FROM contracts) c WHERE n % 10 = 0`,
		practiceID, doula); err != nil {
		t.Fatalf("seed void requests: %v", err)
	}
	if _, err := db.Admin.ExecContext(t.Context(), `ANALYZE contract_void_requests, clients, engagements, contracts, staff, practice_memberships, engagement_attachments`); err != nil {
		t.Fatalf("analyze: %v", err)
	}

	tx := db.BeginAs(t, testdb.Practice(practiceID))
	if _, err := tx.ExecContext(t.Context(), `SET LOCAL jit = off`); err != nil {
		t.Fatalf("disable jit: %v", err)
	}

	for _, viewName := range []string{viewNotSigned, viewDraft, viewSent, viewSigned, viewVoided, viewAll} {
		for _, order := range []string{orderViewOwn, orderOldest, orderNewest, orderClient} {
			view, _ := resolveView(viewName)
			sort, _ := resolveSort(order, view)
			q := listQuery{statuses: view.statuses, sort: sort}
			query, args := q.pageQuery(practiceID, nil, listPageSize+1)
			requireQuick(t, tx, fmt.Sprintf("view %q order %q", viewName, order), query, args)
		}
	}

	all, _ := resolveView(viewAll)
	newest, _ := resolveSort(orderNewest, all)
	for name, q := range map[string]listQuery{
		"the whole book": {},
		"one Doula":      {doulas: []string{doula}},
		"You":            {mine: true, staffID: doula},
		"a contractor":   {ambient: true, staffID: doula},
	} {
		q.statuses, q.sort = all.statuses, newest
		page, pageArgs := q.pageQuery(practiceID, nil, listPageSize+1)
		requireQuick(t, tx, "the page, "+name, page, pageArgs)
		count, countArgs := q.countQuery(practiceID)
		requireQuick(t, tx, "the count, "+name, count, countArgs)
		export, exportArgs := q.pageQuery(practiceID, nil, 0)
		requireQuick(t, tx, "the export, "+name, export, exportArgs)
	}
	for name, q := range voidRequestQueries(practiceID, doula) {
		page, pageArgs := q.pageQuery(nil)
		requireQuick(t, tx, "the void requests' page, "+name, page, pageArgs)
		count, countArgs := q.countQuery()
		requireQuick(t, tx, "the void requests' count, "+name, count, countArgs)
	}
}

// seedCareAtScale puts one of fourteen Doulas on each of the Practice's
// Engagements, completes half of them, and adds another Practice's 20,000
// ended Attachments, which the same table holds. It returns one Doula.
func seedCareAtScale(t *testing.T, db *testdb.DB, practiceID string, engagements int) string {
	t.Helper()
	doulas := make([]string, 14)
	for i := range doulas {
		doulas[i] = testdb.SeedStaffAtPractice(t, db, practiceID, fmt.Sprintf("contracts-perf-doula-%d", i), []string{"doula"}, "employee")
	}
	elsewhere, stranger := testdb.SeedStaffAtNewPractice(t, db, "contracts-perf-stranger", []string{"doula"}, "employee")
	for _, step := range []struct {
		query string
		args  []any
	}{
		{`WITH c AS (INSERT INTO clients (practice_id, given_name) SELECT $1, 'Perf' FROM generate_series(1, $2::int) RETURNING id)
		  INSERT INTO engagements (client_id, practice_id, status, kind) SELECT id, $1, 'active', 'birth' FROM c`, []any{elsewhere, engagements * 4}},
		{`UPDATE engagements SET status = 'completed', ending_reason = 'care_complete', birth_outcome = 'unknown'
		   WHERE practice_id = $1 OR id IN (SELECT id FROM engagements WHERE practice_id = $2 ORDER BY id LIMIT $3)`, []any{elsewhere, practiceID, engagements / 2}},
		{`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason)
		  SELECT e.id, d.id, 'granted', d.id,
		         CASE WHEN e.status = 'completed' THEN now() END, CASE WHEN e.status = 'completed' THEN d.id END,
		         CASE WHEN e.status = 'completed' THEN 'engagement_completed'::attachment_ending END
		    FROM (SELECT id, status, practice_id, row_number() OVER (ORDER BY created_at, id) AS n FROM engagements) e
		    CROSS JOIN LATERAL (SELECT CASE WHEN e.practice_id = $1 THEN $2::uuid ELSE ($3::uuid[])[e.n % 14 + 1] END AS id) d`, []any{elsewhere, stranger, doulas}},
	} {
		if _, err := db.Admin.ExecContext(t.Context(), step.query, step.args...); err != nil {
			t.Fatalf("seed care: %v", err)
		}
	}
	return doulas[0]
}

func requireQuick(t *testing.T, tx *sql.Tx, what, query string, args []any) {
	t.Helper()
	plan := explain(t, tx, query, args)
	m := executionTime.FindStringSubmatch(plan)
	if m == nil {
		t.Fatalf("no execution time in plan:\n%s", plan)
	}
	millis, _ := strconv.ParseFloat(m[1], 64)
	t.Logf("%s: %.1f ms", what, millis)
	if millis > maxListExecutionMillis {
		t.Errorf("%s ran %.1f ms, ceiling %d ms:\n%s", what, millis, maxListExecutionMillis, plan)
	}
}

func explain(t *testing.T, tx *sql.Tx, query string, args []any) string {
	t.Helper()
	rows, err := tx.QueryContext(t.Context(), `EXPLAIN (ANALYZE, BUFFERS) `+query, args...)
	if err != nil {
		t.Fatalf("explain: %v", err)
	}
	defer func() { _ = rows.Close() }()
	var plan strings.Builder
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			t.Fatalf("scan plan: %v", err)
		}
		plan.WriteString(line + "\n")
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("plan rows: %v", err)
	}
	return plan.String()
}
