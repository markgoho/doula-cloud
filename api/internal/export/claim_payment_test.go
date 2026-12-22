package export_test

import (
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
)

func TestHandler_ExportCarriesClaimPaymentsByTraceNumberAndNamesThemInTheReadme(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	period := scalar(t, e, `INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from)
	        VALUES ($1, $2, 'medicaid_ffs', 'NY', 'medicaid-ny', 'AB12345C', 'F', '2027-01-01') RETURNING id`, e.Practice.ID, e.Engagement.ID)
	claimID := scalar(t, e, `INSERT INTO claims (practice_id, engagement_id) VALUES ($1, $2) RETURNING id`, e.Practice.ID, e.Engagement.ID)
	versionID := scalar(t, e, `INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, status, frozen_at)
	        VALUES ($1, $2, 1, '1', 'PCN1', 'frozen', now()) RETURNING id`, e.Practice.ID, claimID)
	visit := scalar(t, e, `INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, '2027-03-10T15:00:00Z') RETURNING id`, e.Engagement.ID, e.Staff.ID)
	lineID := scalar(t, e, `INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
	        procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region, expected_cents, charge_cents)
	        VALUES ($1, $2, 1, $3, '2027-03-10', 'medicaid-ny', 'medicaid-ny', $4, 'perinatal', 'T1032', 1, '12', 'Z32.2', $5, 'rest-of-state', 9375, 12000) RETURNING id`,
		e.Practice.ID, versionID, visit, period, e.Staff.ID)
	fileID := scalar(t, e, `INSERT INTO claim_files (practice_id, kind, transaction_id, received_at, contents)
	        VALUES ($1, 'remittance', '835-1', now(), '{}') RETURNING id`, e.Practice.ID)
	paymentID := scalar(t, e, `INSERT INTO claim_payments (practice_id, claim_id, version_id, file_id, trace_number, payer_name, paid_on, payer_claim_number,
	        status_code, paid_cents, adjustments, remark_codes, received_at)
	        VALUES ($1, $2, $3, $4, 'TRN-1', 'NEW YORK STATE MEDICAID', '2027-03-18', 'ICN-1', '1', 5000, '[{"code":"45"}]', '["N381"]', now()) RETURNING id`,
		e.Practice.ID, claimID, versionID, fileID)
	e.Exec(`INSERT INTO claim_payment_lines (practice_id, payment_id, line_id, control_number, paid_cents, adjustments, remark_codes)
	        VALUES ($1, $2, $3, '1', 5000, '[]', '[]')`, e.Practice.ID, paymentID, lineID)

	if got := onlyRow(t, "claim_line.csv", e.csvFile("claim_line.csv")).get("charge_cents"); got != "12000" {
		t.Errorf("claim line charge_cents = %q, want 12000", got)
	}
	payment := onlyRow(t, "claim_payment.csv", e.csvFile("claim_payment.csv"))
	line := onlyRow(t, "claim_payment_line.csv", e.csvFile("claim_payment_line.csv"))

	for column, want := range map[string]string{
		"claim_id": claimID, "version_id": versionID, "trace_number": "TRN-1", "payer_name": "NEW YORK STATE MEDICAID", "paid_on": "2027-03-18",
		"payer_claim_number": "ICN-1", "paid_cents": "5000", "remark_codes": `["N381"]`,
	} {
		if got := payment.get(column); got != want {
			t.Errorf("claim payment %s = %q, want %q", column, got, want)
		}
	}
	for column, want := range map[string]string{"payment_id": paymentID, "claim_line_id": lineID, "control_number": "1", "paid_cents": "5000"} {
		if got := line.get(column); got != want {
			t.Errorf("claim payment line %s = %q, want %q", column, got, want)
		}
	}
	for _, file := range []string{"claim_payment.csv", "claim_payment_line.csv"} {
		if !strings.Contains(e.archive()["README.txt"], file) {
			t.Errorf("README does not name %s", file)
		}
	}
}

func scalar(t *testing.T, e *env, query string, args ...any) string {
	t.Helper()
	var out string
	if err := e.DB.Admin.QueryRowContext(t.Context(), query, args...).Scan(&out); err != nil {
		t.Fatalf("seed: %v", err)
	}
	return out
}
