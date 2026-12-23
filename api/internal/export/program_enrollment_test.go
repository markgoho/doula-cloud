package export_test

import (
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

func TestHandler_ExportCarriesProgramEnrollmentsAndTheCertificationStatements(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE practices SET billing_npi = '1234567893' WHERE id = $1`, e.Practice.ID)
	testdb.SignStatements(t, e.DB, e.Practice.ID, e.Staff.ID, "2026-01-10", "2027-01-15")
	testdb.SignStatements(t, e.DB, e.Practice.ID, "", "2027-01-20")
	e.Exec(`INSERT INTO program_enrollments (practice_id, membership_id, payer_id, provider_id, status, effective_from, revalidation_due, group_npi)
	        SELECT practice_id, id, 'medicaid-ny', 'NY-12345', 'active', '2027-01-02', '2031-12-31', '1234567893'
	          FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`, e.Practice.ID, e.Staff.ID)

	enrollment := onlyRow(t, "program_enrollment.csv", e.csvFile("program_enrollment.csv"))
	statements := e.csvFile("certification_statement.csv")

	for column, want := range map[string]string{
		"staff_id": e.Staff.ID, "payer_id": "medicaid-ny", "provider_id": "NY-12345", statusColumn: "active",
		"effective_from": "2027-01-02", "revalidation_due": "2031-12-31", "group_npi": "1234567893",
	} {
		if got := enrollment.get(column); got != want {
			t.Errorf("program enrollment %s = %q, want %q", column, got, want)
		}
	}
	var got []string
	for _, row := range statements[1:] {
		got = append(got, strings.Join(row[1:4], " "))
	}
	if want := []string{e.Staff.ID + "  2026-01-10", e.Staff.ID + "  2027-01-15", " 1234567893 2027-01-20"}; !slices.Equal(got, want) {
		t.Errorf("certification statements = %q, want %q", got, want)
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
