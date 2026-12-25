package contracts

import (
	"database/sql"
	"strings"
	"testing"

	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/testdb"
)

// The ceilings are about twice the plans these reads have at most: the rows
// 121, which are mostly the staff policies on the four names a row reads, and
// the count 33.
const (
	maxListRowSubplans   = 240
	maxListCountSubplans = 66
)

// TestListContracts_PlanStaysSmall guards the cost of planning the Contracts
// screen's reads, which no row count shows, as
// TestPracticeInvoiceReads_PlanStaysSmall does for Invoices.
func TestListContracts_PlanStaysSmall(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Contract Plan Practice")
	tx := db.BeginAs(t, testdb.Practice(practiceID))

	for name, q := range map[string]listQuery{
		"the whole book":                  {},
		"one Doula":                       {doulas: []string{practiceID}},
		"You":                             {mine: true, staffID: practiceID},
		"a contractor":                    {ambient: true, staffID: practiceID},
		"a contractor, You and one Doula": {ambient: true, mine: true, staffID: practiceID, doulas: []string{practiceID}},
		"one Doula and a search":          {doulas: []string{practiceID}, search: "bishop"},
		"You, one Doula and a search":     {mine: true, staffID: practiceID, doulas: []string{practiceID}, search: "bishop"},
	} {
		for _, viewName := range []string{viewNotSigned, viewDraft, viewSent, viewSigned, viewVoided, viewAll} {
			view, _ := resolveView(viewName)
			q.statuses = view.statuses
			q.sort, _ = resolveSort(orderViewOwn, view)
			page, pageArgs := q.pageQuery(practiceID, nil, listPageSize+1)
			export, exportArgs := q.pageQuery(practiceID, nil, 0)
			count, countArgs := q.countQuery(practiceID)
			requireSmallPlans(t, tx, "the "+viewName, name, []plannedRead{
				{"page", page, pageArgs, maxListRowSubplans},
				{"export", export, exportArgs, maxListRowSubplans},
				{"count", count, countArgs, maxListCountSubplans},
			})
		}
	}
}

type plannedRead struct {
	what, query string
	args        []any
	ceiling     int
}

func requireSmallPlans(t *testing.T, tx *sql.Tx, of, name string, reads []plannedRead) {
	t.Helper()
	for _, read := range reads {
		what := of + " " + read.what + ", " + name
		if p := testdb.ExplainPlan(t, tx, what, read.query, read.args); p.Subplans > read.ceiling {
			t.Errorf("%s plans %d subplans, ceiling %d: a policy is being inlined into it", what, p.Subplans, read.ceiling)
		}
	}
}

// The void requests' own ceilings: about twice what the most narrowed read plans.
const (
	maxVoidRequestRowSubplans   = 70
	maxVoidRequestCountSubplans = 32
)

// TestVoidRequestsAwaiting_PlanStaysSmall is TestListContracts_PlanStaysSmall
// for the void requests waiting on a decision.
func TestVoidRequestsAwaiting_PlanStaysSmall(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Void Request Plan Practice")
	tx := db.BeginAs(t, testdb.Practice(practiceID))

	for name, q := range voidRequestQueries(practiceID, practiceID) {
		page, pageArgs := q.pageQuery(nil)
		later, laterArgs := q.pageQuery(&pagecursor.Cursor{ID: practiceID})
		count, countArgs := q.countQuery()
		requireSmallPlans(t, tx, "the void requests'", name, []plannedRead{
			{"page", page, pageArgs, maxVoidRequestRowSubplans},
			{"later page", later, laterArgs, maxVoidRequestRowSubplans},
			{"count", count, countArgs, maxVoidRequestCountSubplans},
		})
	}
}

func voidRequestQueries(practiceID, doula string) map[string]voidRequestQuery {
	return map[string]voidRequestQuery{
		"every request":     {practiceID: practiceID},
		"one Doula's":       {practiceID: practiceID, doulas: []string{doula}},
		"the reader's":      {practiceID: practiceID, mine: []string{doula}},
		"You and one Doula": {practiceID: practiceID, mine: []string{doula}, doulas: []string{doula}},
	}
}

// TestListContracts_CareIsReadThroughAnIndex proves the Doulas of completed
// care are found by index, for the names and for the filter: ended Attachments
// are outside engagement_attachments_one_open. Sequential scans are off
// because an empty table would always be read by one.
func TestListContracts_CareIsReadThroughAnIndex(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Contract Index Practice")
	tx := db.BeginAs(t, testdb.Practice(practiceID))
	if _, err := tx.ExecContext(t.Context(), `SET LOCAL enable_seqscan = off`); err != nil {
		t.Fatalf("disable sequential scans: %v", err)
	}
	const index = "engagement_attachments_engagement_staff_idx"
	view, _ := resolveView(viewAll)
	sort, _ := resolveSort(orderNewest, view)

	names, namesArgs := listQuery{sort: sort}.pageQuery(practiceID, nil, listPageSize+1)
	filter, filterArgs := listQuery{doulas: []string{practiceID}}.countQuery(practiceID)
	requests := voidRequestQuery{practiceID: practiceID, doulas: []string{practiceID}}
	page, pageArgs := requests.pageQuery(nil)
	count, countArgs := requests.countQuery()
	for what, plan := range map[string]string{
		"the names":                explain(t, tx, names, namesArgs),
		"the filter":               explain(t, tx, filter, filterArgs),
		"the void requests' page":  explain(t, tx, page, pageArgs),
		"the void requests' count": explain(t, tx, count, countArgs),
	} {
		if !strings.Contains(plan, index) || strings.Contains(plan, "Seq Scan on engagement_attachments") {
			t.Errorf("%s do not read %s:\n%s", what, index, plan)
		}
	}
}
