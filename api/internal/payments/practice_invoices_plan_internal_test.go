package payments

import (
	"database/sql"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/overdue"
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
	tx := db.BeginAs(t, testdb.Practice(practiceID))

	for _, narrowing := range []invoiceNarrowing{narrowOwed, narrowOverdue, narrowPaid, narrowClosed, narrowAll} {
		sort, _ := resolveInvoiceOrder("", narrowing)
		query, args := listPracticeInvoicesQuery(practiceID, invoiceListQuery{narrowing: narrowing, sort: sort}, days, invoicePageSize+1)
		requireSmallPlan(t, tx, "the "+narrowing.name()+" list", query, args)
	}
	requireSmallPlan(t, tx, "the totals", practiceInvoiceTotalsQuery,
		[]any{practiceID, overdue.From(days.now, days.zone), sql.NullTime{}, sql.NullTime{}})
}

func requireSmallPlan(t *testing.T, tx *sql.Tx, what, query string, args []any) {
	t.Helper()
	rows, err := tx.QueryContext(t.Context(), `EXPLAIN (SUMMARY) `+query, args...)
	if err != nil {
		t.Fatalf("explain %s: %v", what, err)
	}
	defer func() { _ = rows.Close() }()
	subplans, planning := 0, ""
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			t.Fatalf("scan plan of %s: %v", what, err)
		}
		if strings.Contains(line, "SubPlan") {
			subplans++
		}
		if strings.Contains(line, "Planning Time") {
			planning = line
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("plan rows of %s: %v", what, err)
	}
	t.Logf("%s: %d subplans, %s", what, subplans, planning)
	if subplans > maxInvoiceListSubplans {
		t.Errorf("%s plans %d subplans, ceiling %d: a policy is being inlined into it", what, subplans, maxInvoiceListSubplans)
	}
}
