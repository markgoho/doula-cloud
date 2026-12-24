package export_test

import (
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

func TestHandler_ExportsTheVisitsAnInvoiceCovers(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement(fixture.Kind(fixture.KindPostpartum)))
	contractID := testdb.SeedSignedHours(t, e.DB, e.Engagement.ID, 600, nil, 4500, nil)
	visitID := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, duration_minutes) VALUES ($1, $2, 90) RETURNING id`, e.Engagement.ID, e.Staff.ID)
	invoiceID := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, hours_cents, reference, due_at, billing_mode)
		 VALUES ($1, $2, 'open', 5000, 6750, 'INV-0001', now(), 'by_hand') RETURNING id`, e.Practice.ID, contractID)
	e.Exec(`INSERT INTO invoice_visit_hours (invoice_id, visit_id, practice_id, kind, minutes) VALUES ($1, $2, $3, 'any', 90)`, invoiceID, visitID, e.Practice.ID)

	row := onlyRow(t, "invoice_visit_hours.csv", e.csvFile("invoice_visit_hours.csv"))
	for column, want := range map[string]string{"invoice_id": invoiceID, "visit_id": visitID, "kind": "any", "minutes": "90"} {
		if got := row.get(column); got != want {
			t.Errorf("%s = %q, want %q", column, got, want)
		}
	}
	if got := onlyRow(t, "invoice.csv", e.csvFile("invoice.csv")).get("hours_cents"); got != "6750" {
		t.Errorf("hours_cents = %q, want 6750", got)
	}
}
