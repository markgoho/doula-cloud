package client

import (
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/overdue"
	"doula-cloud/api/internal/testdb"
)

type plannedRead struct {
	query   string
	args    []any
	ceiling int
}

// The ceilings are about twice the plans these reads have (15; the count 25,
// the lists 41 and the rollup 61; Needs you 106 and the card 97, which hold
// the five attention flags).
const (
	maxOwedSumSubplans    = 30
	maxOwedListSubplans   = 80
	maxOwedRollupSubplans = 120
	maxAttentionSubplans  = 210
)

// owedReads is every statement that reads owedInvoicesFrom or an Engagement's
// owed Invoice, for one page of Clients, beside the list's own.
func owedReads(practiceID string, cutoff time.Time, page []any) map[string]plannedRead {
	marks := make([]string, len(page))
	for i := range page {
		marks[i] = fmt.Sprintf("$%d", i+1)
	}
	in := strings.Join(marks, ", ")
	owes := listFilters{scope: scopeCurrent, now: time.Now(), owes: true}
	from, countArgs := clientsFromWhere(practiceID, owes, orderDue)
	return map[string]plannedRead{
		"count of Clients who owe": {`SELECT count(*) ` + from, countArgs, maxOwedListSubplans},
		"card facts":               {cardFactsQuery(len(page)), slices.Concat([]any{time.Now(), cutoff, nil, nil}, page), maxAttentionSubplans},
		"owed totals":              {fmt.Sprintf(owedTotalsQueryTemplate, in), page, maxOwedSumSubplans},
		"the record's owed rows":   {owedRowsQuery, page[:1], maxOwedSumSubplans},
		"rollup": {
			fmt.Sprintf(openEngagementRollupQueryTemplate, len(page)+1, in, len(page)+2),
			slices.Concat(page, []any{practiceID, false}), maxOwedRollupSubplans,
		},
	}
}

// TestOwedReads_PlanStaysSmall guards every read of what a Client owes: no
// policy inlined into it, and each Engagement's Contracts, voided ones
// included, found by the index that holds them all (#2891, #4323). Sequential
// scans are off because an empty table would always be read by one.
func TestOwedReads_PlanStaysSmall(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Owed Plan Practice")
	tx := db.BeginAs(t, testdb.Practice(practiceID))
	if _, err := tx.ExecContext(t.Context(), `SET LOCAL enable_seqscan = off`); err != nil {
		t.Fatalf("disable sequential scans: %v", err)
	}
	cutoff := overdue.From(time.Now(), time.UTC)
	reads := owedReads(practiceID, cutoff, []any{practiceID})
	for name, f := range map[string]struct {
		filters listFilters
		order   string
		ceiling int
	}{
		"list, owes":      {listFilters{scope: scopeCurrent, now: time.Now(), owes: true}, orderDue, maxOwedListSubplans},
		"list, needs you": {listFilters{scope: scopeCurrent, now: time.Now(), needs: true, overdueFrom: cutoff}, orderDue, maxAttentionSubplans},
		"list, most owed": {listFilters{scope: scopeCurrent, now: time.Now()}, orderOwed, maxOwedListSubplans},
		"list, most late": {listFilters{scope: scopeCurrent, now: time.Now(), overdueFrom: cutoff}, orderOverdue, maxOwedListSubplans},
	} {
		query, args := listClientsQuery(practiceID, f.filters, f.order, nil)
		reads[name] = plannedRead{query, args, f.ceiling}
	}
	for name, read := range reads {
		if p := testdb.ExplainPlan(t, tx, name, read.query, read.args); p.Subplans > read.ceiling {
			t.Errorf("%s plans %d subplans, ceiling %d: a policy is being inlined into it", name, p.Subplans, read.ceiling)
		}
		var plan string
		if err := tx.QueryRowContext(t.Context(), "EXPLAIN (FORMAT JSON) "+read.query, read.args...).Scan(&plan); err != nil {
			t.Fatalf("explain %s: %v", name, err)
		}
		want := 1
		if name == "rollup" {
			want = 2 // the current Contract, then every Contract for its Invoices
		}
		if got := strings.Count(plan, "contracts_engagement_created_idx"); got < want {
			t.Errorf("%s finds an Engagement's Contracts by index %d times, want %d:\n%s", name, got, want, plan)
		}
	}
}
