package export_test

import (
	"testing"

	"doula-cloud/api/internal/fixture"
)

// TestHandler_ExportCarriesAnInvoicesBillingMode proves an Invoice's
// billing mode (#3423) is part of the Practice's archive.
func TestHandler_ExportCarriesAnInvoicesBillingMode(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	var contractID string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at)
		 VALUES ($1, 'signed', 'Test prose', 15000, now(), now()) RETURNING id`, e.Engagement.ID,
	).Scan(&contractID); err != nil {
		t.Fatalf("seed contract: %v", err)
	}
	e.Exec(`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, currency, reference, due_at, billing_mode)
		 VALUES ($1, $2, 'open', 5000, 'usd', 'INV-EXPORT', now(), 'by_hand')`, e.Practice.ID, contractID)

	invoice := onlyRow(t, "invoice.csv", e.csvFile("invoice.csv"))

	if got := invoice.get("billing_mode"); got != "by_hand" {
		t.Fatalf("billing_mode = %q, want by_hand", got)
	}
}
