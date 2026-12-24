package export_test

import (
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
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
	        place_of_service, diagnosis_code, charge_cents, staff_id, staff_name, staff_npi, visit_minutes, visit_overnight)
	 VALUES ($1, $2, 0, '2027-03-01', 'postpartum', 'T1032', 4, '12', 'Z39.2', 5000, $3, 'Maya Okonkwo', '1234567893', 480, true)`,
		e.Practice.ID, superbillID, e.Staff.ID)
	paymentID := testdb.Scalar[string](t, e.DB.Admin,
		`WITH c AS (INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at) VALUES ($2, 'signed', 'Prose', 10000, now(), now()) RETURNING id),
		      i AS (INSERT INTO invoices (practice_id, contract_id, status, amount_cents, currency, reference, due_at, paid_at, billing_mode)
		            SELECT $1, id, 'paid', 10000, 'usd', 'INV-TEST', now(), now(), 'stripe' FROM c RETURNING id)
		 INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, stripe_payment_reference, stripe_method)
		 SELECT id, 10000, now(), 'stripe', 'pi_export', 'card' FROM i RETURNING id`, e.Practice.ID, e.Engagement.ID)
	e.Exec(`INSERT INTO superbill_payments (practice_id, superbill_id, position, payment_id, kind, paid_on, method, amount_cents)
	 VALUES ($1, $2, 0, $3, 'payment', '2027-03-02', 'card', 10000)`, e.Practice.ID, superbillID, paymentID)
	e.Exec(`UPDATE superbills SET status = 'issued', reference = 'SB-0001', issued_at = now(), issued_on = '2027-03-20', issued_by = $2,
	        amount_paid_cents = 10000, include_contract_price = true, contract_price_cents = 20000, include_hours = true, contract_hourly_cents = 4500,
	        contract_overnight_hourly_cents = 5500, include_birth_date = true, birth_date = '2027-02-20', client_given_name = 'Nadia', client_family_name = 'Haddad',
	        provider_billing_name = 'Okonkwo Birth Support LLC', provider_ein = '123456789' WHERE id = $1`, superbillID, e.Staff.ID)

	superbill := onlyRow(t, "superbill.csv", e.csvFile("superbill.csv"))
	line := onlyRow(t, "superbill_line.csv", e.csvFile("superbill_line.csv"))

	for column, want := range map[string]string{
		"reference": "SB-0001", statusColumn: "issued", "issued_on": "2027-03-20", "amount_paid_cents": "10000",
		"include_contract_price": yes, "contract_price_cents": "20000", "include_hours": yes, "contract_hourly_cents": "4500",
		"contract_overnight_hourly_cents": "5500", "include_birth_date": yes, "birth_date": "2027-02-20",
		"client_given_name": "Nadia", "provider_billing_name": "Okonkwo Birth Support LLC", "provider_ein": "123456789",
	} {
		if got := superbill.get(column); got != want {
			t.Errorf("superbill %s = %q, want %q", column, got, want)
		}
	}
	for column, want := range map[string]string{
		"superbill_id": superbillID, "procedure_code": "T1032", "charge_cents": "5000", "staff_name": "Maya Okonkwo", "staff_npi": "1234567893",
		"visit_minutes": "480", "visit_overnight": yes,
	} {
		if got := line.get(column); got != want {
			t.Errorf("superbill line %s = %q, want %q", column, got, want)
		}
	}

	printed := onlyRow(t, "superbill_payment.csv", e.csvFile("superbill_payment.csv"))
	for column, want := range map[string]string{
		"superbill_id": superbillID, "payment_id": paymentID, "kind": "payment", "paid_on": "2027-03-02", "method": "card", amountCentsColumn: "10000",
	} {
		if got := printed.get(column); got != want {
			t.Errorf("superbill payment %s = %q, want %q", column, got, want)
		}
	}
	if got := onlyRow(t, "payment.csv", e.csvFile("payment.csv")).get("stripe_method"); got != "card" {
		t.Errorf("payment stripe_method = %q, want card", got)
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
