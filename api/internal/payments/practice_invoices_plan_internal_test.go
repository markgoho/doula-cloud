package payments

import (
	"database/sql"
	"net/http/httptest"
	"testing"
	"time"

	"doula-cloud/api/internal/dayperiod"
	"doula-cloud/api/internal/testdb"
)

// maxInvoiceListSubplans is about twice the plans these reads have (the list
// 29, the totals 2) and well below the 296 the list had when a Client-tier
// policy was inlined into every read of payments (00266).
const maxInvoiceListSubplans = 60

// TestPracticeInvoiceReads_PlanStaysSmall guards the cost of planning the
// Invoices screen's reads, which no row count shows: a policy on payments,
// invoices or contracts that names another row-secured table multiplies the
// plan, and planning it took seconds on the production database.
func TestPracticeInvoiceReads_PlanStaysSmall(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Invoice Plan Practice")
	days := bookDays{zone: time.UTC, now: time.Now()}
	period, _ := dayperiod.Parse(httptest.NewRecorder(), dayperiod.Paid, "2026-01-01", "2026-12-31")
	tx := db.BeginAs(t, testdb.Practice(practiceID))

	for name, doulas := range map[string]invoiceDoulas{"the whole book": nil, "one Doula": {{practiceID}}} {
		for _, narrowing := range []invoiceNarrowing{narrowOwed, narrowOverdue, narrowPaid, narrowClosed, narrowAll} {
			sort, _ := resolveInvoiceOrder("", narrowing)
			query, args := listPracticeInvoicesQuery(practiceID, invoiceListQuery{narrowing: narrowing, sort: sort, doulas: doulas}, days, invoicePageSize+1)
			requireSmallPlan(t, tx, "the "+narrowing.name()+" list, "+name, query, args)
		}
		for narrowed, q := range map[string]invoiceListQuery{"unnarrowed": {doulas: doulas}, "a search in a period": {doulas: doulas, search: "750", period: period}} {
			query, args := practiceInvoiceTotalsQuery(practiceID, q, days)
			requireSmallPlan(t, tx, "the totals, "+name+", "+narrowed, query, args)
		}
	}
	requireSmallPlan(t, tx, "who acted on the page's Invoices", invoiceStampsQuery, invoiceStampsArgs(practiceID, []string{practiceID}, []string{practiceID}))
}

func requireSmallPlan(t *testing.T, tx *sql.Tx, what, query string, args []any) {
	t.Helper()
	if p := testdb.ExplainPlan(t, tx, what, query, args); p.Subplans > maxInvoiceListSubplans {
		t.Errorf("%s plans %d subplans, ceiling %d: a policy is being inlined into it", what, p.Subplans, maxInvoiceListSubplans)
	}
}
