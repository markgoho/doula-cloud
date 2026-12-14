package client_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/testdb"
)

// seedMappedCustomer writes a client_stripe_customers row for a Client on
// one connected account, dated `age` ago -- the mapping #780 added, which
// is where a Client's Customer is recorded from now on.
func seedMappedCustomer(t *testing.T, db *testdb.DB, practiceID, clientID, accountID, customerID string, age time.Duration) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO client_stripe_customers (practice_id, client_id, stripe_account_id, stripe_customer_id, created_at)
		 VALUES ($1, $2, $3, $4, now() - $5::interval)`,
		practiceID, clientID, accountID, customerID, age.String(),
	); err != nil {
		t.Fatalf("seed client_stripe_customers: %v", err)
	}
}

// TestEraseHandler_MappedCustomerWithNoInvoiceAgesFromItsOwnCreation
// covers the date a Customer with no invoice behind it is judged by: when
// it was made. A run allocates a Client's Customer before it raises
// anything, and a Customer with no transactions must still become
// redactable on a schedule rather than never.
func TestEraseHandler_MappedCustomerWithNoInvoiceAgesFromItsOwnCreation(t *testing.T) {
	e := newEraseEnv(t)
	e.Exec(`UPDATE practices SET stripe_connect_account_id = $2 WHERE id = $1`, e.Practice.ID, testConnectAccount)
	seedMappedCustomer(t, e.DB, e.Practice.ID, e.ClientID, testConnectAccount, "cus_never_billed", 10*24*time.Hour)

	e.erase()

	acts := readOutbox(t, e.DB, e.ClientID)
	redact, ok := acts["stripe_redaction_job|cus_never_billed"]
	if !ok {
		t.Fatalf("no redaction row queued: %+v", acts)
	}
	// Made 10 days ago, so 80 days to wait -- the same 90-day floor an
	// invoice is judged by, measured from the Customer's own creation.
	if wait := time.Until(redact); wait < 79*24*time.Hour || wait > 81*24*time.Hour {
		t.Fatalf("redaction due in %v, want about 80 days", wait)
	}
}
