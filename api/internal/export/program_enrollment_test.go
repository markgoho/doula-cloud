package export_test

import (
	"testing"

	"doula-cloud/api/internal/fixture"
)

func TestHandler_ExportCarriesProgramEnrollmentsAndTheCertificationDate(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE practice_memberships SET certification_statement_signed_on = '2027-01-15' WHERE practice_id = $1 AND staff_id = $2`, e.Practice.ID, e.Staff.ID)
	e.Exec(`INSERT INTO program_enrollments (practice_id, membership_id, payer_id, provider_id, status, effective_from, revalidation_due, group_npi)
	        SELECT practice_id, id, 'medicaid-ny', 'NY-12345', 'active', '2027-01-02', '2031-12-31', '1234567893'
	          FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`, e.Practice.ID, e.Staff.ID)

	enrollment := onlyRow(t, "program_enrollment.csv", e.csvFile("program_enrollment.csv"))
	staff := onlyRow(t, "staff.csv", e.csvFile("staff.csv"))

	for column, want := range map[string]string{
		"staff_id": e.Staff.ID, "payer_id": "medicaid-ny", "provider_id": "NY-12345", statusColumn: "active",
		"effective_from": "2027-01-02", "revalidation_due": "2031-12-31", "group_npi": "1234567893",
	} {
		if got := enrollment.get(column); got != want {
			t.Errorf("program enrollment %s = %q, want %q", column, got, want)
		}
	}
	if got := staff.get("certification_statement_signed_on"); got != "2027-01-15" {
		t.Errorf("staff certification_statement_signed_on = %q, want 2027-01-15", got)
	}
}

func TestHandler_ExportKeepsADepartedDoulasEnrollmentWithoutTheProviderID(t *testing.T) {
	e := newEnv(t)
	doula := e.Colleague(fixture.Doula())
	e.Exec(`INSERT INTO program_enrollments (practice_id, membership_id, payer_id, provider_id, status, effective_from, group_npi)
	        SELECT practice_id, id, 'medicaid-ny', 'NY-12345', 'active', '2027-01-02', '1234567893'
	          FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`, e.Practice.ID, doula.ID)
	e.EndMembership(doula)

	row := onlyRow(t, "program_enrollment.csv", e.csvFile("program_enrollment.csv"))

	if row.get("staff_id") != doula.ID || row.get("effective_from") != "2027-01-02" || row.get("provider_id") != "" || row.get("membership_ended_at") == "" {
		t.Fatalf("row = %+v", row)
	}
}
