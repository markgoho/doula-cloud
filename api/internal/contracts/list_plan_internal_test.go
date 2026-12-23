package contracts

import (
	"strings"
	"testing"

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
		"one Doula":                       {doula: practiceID},
		"You":                             {mine: true, staffID: practiceID},
		"a contractor":                    {ambient: true, staffID: practiceID},
		"a contractor, You and one Doula": {ambient: true, mine: true, staffID: practiceID, doula: practiceID},
		"one Doula and a search":          {doula: practiceID, search: "bishop"},
		"You, one Doula and a search":     {mine: true, staffID: practiceID, doula: practiceID, search: "bishop"},
	} {
		for _, viewName := range []string{viewNotSigned, viewDraft, viewSent, viewSigned, viewVoided, viewAll} {
			view, _ := resolveView(viewName)
			q.statuses = view.statuses
			q.sort, _ = resolveSort(orderViewOwn, view)
			page, pageArgs := q.pageQuery(practiceID, nil, listPageSize+1)
			export, exportArgs := q.pageQuery(practiceID, nil, 0)
			count, countArgs := q.countQuery(practiceID)
			for _, read := range []struct {
				what, query string
				args        []any
				ceiling     int
			}{
				{"page", page, pageArgs, maxListRowSubplans},
				{"export", export, exportArgs, maxListRowSubplans},
				{"count", count, countArgs, maxListCountSubplans},
			} {
				what := "the " + viewName + " " + read.what + ", " + name
				if p := testdb.ExplainPlan(t, tx, what, read.query, read.args); p.Subplans > read.ceiling {
					t.Errorf("%s plans %d subplans, ceiling %d: a policy is being inlined into it", what, p.Subplans, read.ceiling)
				}
			}
		}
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
	filter, filterArgs := listQuery{doula: practiceID}.countQuery(practiceID)
	for what, plan := range map[string]string{
		"the names":  explain(t, tx, names, namesArgs),
		"the filter": explain(t, tx, filter, filterArgs),
	} {
		if !strings.Contains(plan, index) || strings.Contains(plan, "Seq Scan on engagement_attachments") {
			t.Errorf("%s do not read %s:\n%s", what, index, plan)
		}
	}
}
