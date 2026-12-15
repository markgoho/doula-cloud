package export_test

import (
	"testing"

	"doula-cloud/api/internal/fixture"
)

// TestHandler_ExportCarriesSuperbillsWithTheirFrozenColumns proves an issued
// Superbill (#3378) and each of its lines are part of the Practice's archive,
// and that a Client's erased name reads as an empty cell.
func TestHandler_ExportCarriesSuperbillsWithTheirFrozenColumns(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	var superbillID string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`INSERT INTO superbills (practice_id, engagement_id) VALUES ($1, $2) RETURNING id`, e.Practice.ID, e.Engagement.ID,
	).Scan(&superbillID); err != nil {
		t.Fatalf("seed superbill: %v", err)
	}
	e.Exec(`INSERT INTO superbill_lines (practice_id, superbill_id, position, service_date, service_type, procedure_code, units,
	        place_of_service, diagnosis_code, charge_cents, staff_id, staff_name, staff_npi)
	 VALUES ($1, $2, 0, '2027-03-01', 'prenatal', 'T1032', 4, '12', 'Z32.2', 5000, $3, 'Maya Okonkwo', '1234567893')`,
		e.Practice.ID, superbillID, e.Staff.ID)
	e.Exec(`UPDATE superbills SET status = 'issued', reference = 'SB-0001', issued_at = now(), issued_on = '2027-03-20', issued_by = $2,
	        amount_paid_cents = 10000, client_given_name = 'Nadia', client_family_name = 'Haddad',
	        provider_billing_name = 'Okonkwo Birth Support LLC', provider_ein = '123456789' WHERE id = $1`, superbillID, e.Staff.ID)

	superbill := onlyRow(t, "superbill.csv", e.csvFile("superbill.csv"))
	line := onlyRow(t, "superbill_line.csv", e.csvFile("superbill_line.csv"))

	for column, want := range map[string]string{
		"reference": "SB-0001", statusColumn: "issued", "issued_on": "2027-03-20", "amount_paid_cents": "10000",
		"client_given_name": "Nadia", "provider_billing_name": "Okonkwo Birth Support LLC", "provider_ein": "123456789",
	} {
		if got := superbill.get(column); got != want {
			t.Errorf("superbill %s = %q, want %q", column, got, want)
		}
	}
	for column, want := range map[string]string{
		"superbill_id": superbillID, "procedure_code": "T1032", "charge_cents": "5000", "staff_name": "Maya Okonkwo", "staff_npi": "1234567893",
	} {
		if got := line.get(column); got != want {
			t.Errorf("superbill line %s = %q, want %q", column, got, want)
		}
	}

	e.Exec(`UPDATE superbills SET client_given_name = NULL, client_family_name = NULL WHERE id = $1`, superbillID)
	erased := onlyRow(t, "superbill.csv", e.csvFile("superbill.csv"))
	if erased.get("client_given_name") != "" || erased.get("client_family_name") != "" {
		t.Errorf("erased Client's frozen name = %q %q, want empty", erased.get("client_given_name"), erased.get("client_family_name"))
	}
}

func TestHandler_ExportCarriesADraftSuperbillWithNothingFrozen(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	e.Exec(`INSERT INTO superbills (practice_id, engagement_id) VALUES ($1, $2)`, e.Practice.ID, e.Engagement.ID)

	draft := onlyRow(t, "superbill.csv", e.csvFile("superbill.csv"))

	if draft.get(statusColumn) != "draft" || draft.get("reference") != "" || draft.get("issued_on") != "" {
		t.Fatalf("draft row = status %q reference %q issued_on %q, want a draft with nothing frozen", draft.get(statusColumn), draft.get("reference"), draft.get("issued_on"))
	}
}
