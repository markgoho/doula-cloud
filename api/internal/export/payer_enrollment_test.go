package export_test

import (
	"strings"
	"testing"
)

func TestHandler_ExportCarriesPayerEnrollmentsAndNamesThemInTheReadme(t *testing.T) {
	e := newEnv(t)
	e.Exec(`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, enrollment_id, status, note, status_since, live_from, requested_by, requested_at)
	        VALUES ($1, 'MCDNY', 'remittance', 'enr_123', 'live', 'Approved', '2027-01-10T12:00:00Z', '2027-01-12', $2, '2027-01-02T12:00:00Z')`,
		e.Practice.ID, e.Staff.ID)

	row := onlyRow(t, "payer_enrollment.csv", e.csvFile("payer_enrollment.csv"))

	for column, want := range map[string]string{
		"payer_id": "MCDNY", "transaction_type": "remittance", "clearinghouse_enrollment_id": "enr_123",
		statusColumn: "live", "note": "Approved", "live_from": "2027-01-12", "requested_by_staff_id": e.Staff.ID,
	} {
		if got := row.get(column); got != want {
			t.Errorf("payer enrollment %s = %q, want %q", column, got, want)
		}
	}
	for _, file := range []string{"payer_enrollment.csv", "program_enrollment.csv"} {
		if !strings.Contains(e.archive()["README.txt"], file) {
			t.Errorf("README does not name %s", file)
		}
	}
}

func TestHandler_ExportCarriesNPIChecks(t *testing.T) {
	e := newEnv(t)
	e.Exec(`INSERT INTO npi_registry_checks (practice_id, npi, billing_name, expected_kind, status, registry_name, registry_kind, name_differs, kind_differs, checked_by, checked_at, accepted_by, accepted_at)
	        VALUES ($1, '1234567893', 'Rooted Birth', 'NPI-2', 'active', 'ST. MARY HOSPITAL', 'NPI-2', true, false, $2, '2027-01-02T12:00:00Z', $2, '2027-01-02T12:01:00Z')`,
		e.Practice.ID, e.Staff.ID)

	row := onlyRow(t, "npi_registry_check.csv", e.csvFile("npi_registry_check.csv"))

	for column, want := range map[string]string{
		"npi": "1234567893", "billing_name": "Rooted Birth", statusColumn: "active", "registry_name": "ST. MARY HOSPITAL",
		"checked_by_staff_id": e.Staff.ID, "accepted_by_staff_id": e.Staff.ID,
	} {
		if got := row.get(column); got != want {
			t.Errorf("npi check %s = %q, want %q", column, got, want)
		}
	}
}

// statusColumn is the status header the export tests read rows by.
const statusColumn = "status"
