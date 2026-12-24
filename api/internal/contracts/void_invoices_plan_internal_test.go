package contracts

import (
	"strings"
	"testing"

	"doula-cloud/api/internal/testdb"
)

// maxContractInvoicesSubplans leaves a little room: the read has none.
const maxContractInvoicesSubplans = 2

// TestContractInvoicesQuery_PlanStaysSmall guards what each Owner's and
// Admin's read of a Signed Contract adds: its Invoices, found by index.
// Sequential scans are off because an empty table would always be read by one.
func TestContractInvoicesQuery_PlanStaysSmall(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Contract Invoices Plan Practice")
	tx := db.BeginAs(t, testdb.Practice(practiceID))
	if _, err := tx.ExecContext(t.Context(), `SET LOCAL enable_seqscan = off`); err != nil {
		t.Fatalf("disable sequential scans: %v", err)
	}
	args := []any{practiceID}
	if p := testdb.ExplainPlan(t, tx, "a Contract's Invoices", contractInvoicesQuery, args); p.Subplans > maxContractInvoicesSubplans {
		t.Errorf("%d subplans, ceiling %d: a policy is being inlined into it", p.Subplans, maxContractInvoicesSubplans)
	}
	var plan string
	if err := tx.QueryRowContext(t.Context(), "EXPLAIN (FORMAT JSON) "+contractInvoicesQuery, args...).Scan(&plan); err != nil {
		t.Fatalf("explain: %v", err)
	}
	if !strings.Contains(plan, "invoices_contract_created_idx") {
		t.Errorf("the Contract's Invoices are not found by index:\n%s", plan)
	}
}
