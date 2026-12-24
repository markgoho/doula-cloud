package superbill_test

import (
	"bytes"
	"net/http"
	"os"
	"regexp"
	"testing"

	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// storedBefore4328 is what the renderer made of issuedBefore4328 on the last
// commit before #4328.
const storedBefore4328 = "testdata/issued-before-4328.pdf"

var renderedAt = regexp.MustCompile(`Date \(D:\d{14}\)`)

// withoutRenderedAt drops the two instants a PDF records of its own making,
// which have always differed from one download to the next.
func withoutRenderedAt(pdf []byte) []byte { return renderedAt.ReplaceAll(pdf, []byte("Date")) }

// issuedBefore4328 is a Superbill as issue left one before #4328: every column
// it wrote then, and no other. It carries a postpartum line for a Visit whose
// length is recorded, on an Engagement with a live birth and an hourly rate.
func (e *env) issuedBefore4328() string {
	e.T.Helper()
	e.endPregnancyOn(birthDay)
	testdb.SeedSignedHours(e.T, e.DB, e.Engagement.ID, 1200, nil, 4500, nil)
	visitID := e.visitAt(today.AddDate(0, 0, -5))
	e.Exec(`UPDATE visits SET duration_minutes = 240 WHERE id = $1`, visitID)
	paymentID := e.byHand("check", 40000, firstDay)
	id := testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO superbills (practice_id, engagement_id, created_by, include_contract_price) VALUES ($1, $2, $3, true) RETURNING id`,
		e.Practice.ID, e.Engagement.ID, e.Staff.ID)
	e.Exec(`INSERT INTO superbill_lines (practice_id, superbill_id, position, visit_id, service_date, service_type, procedure_code,
		        minutes, units, place_of_service, diagnosis_code, charge_cents, staff_id, staff_name, staff_npi, staff_certification)
		 VALUES ($1, $2, 0, $3, '2027-03-15', 'postpartum', 'T1032', 240, 16, '12', 'Z39.2', 18000, $4, 'Priya Raman', '1234567893', 'DONA certified')`,
		e.Practice.ID, id, visitID, e.Staff.ID)
	e.Exec(`INSERT INTO superbill_payments (practice_id, superbill_id, position, payment_id, kind, paid_on, method, amount_cents)
		 VALUES ($1, $2, 0, $3, 'payment', '2027-03-01', 'check', 40000)`, e.Practice.ID, id, paymentID)
	e.Exec(`UPDATE superbills SET status = 'issued', reference = 'SB-0001', issued_at = $2, issued_by = $3, issued_on = '2027-03-20',
		        amount_paid_cents = 40000, contract_price_cents = 90000,
		        client_given_name = 'Nadia', client_family_name = 'Haddad', client_date_of_birth = '1991-05-04',
		        client_address_line1 = '9 Elm St', client_address_locality = 'Rochester', client_address_region = 'NY', client_address_postal_code = '14607',
		        provider_billing_name = 'Okonkwo Birth Support LLC', provider_address_line1 = '12 Main St', provider_address_locality = 'Rochester',
		        provider_address_region = 'NY', provider_address_postal_code = '14604', provider_phone = '585-555-0100',
		        provider_ein = '123456789', provider_npi = '1111111112'
		  WHERE id = $1`, id, today, e.Staff.ID)
	return id
}

func TestPDF_ASuperbillIssuedBefore4328IsByteForByteTheFileItWas(t *testing.T) {
	e := newPortalEnv(t)
	id := e.issuedBefore4328()
	stored, err := os.ReadFile(storedBefore4328)
	if err != nil {
		t.Fatal(err)
	}
	stored = withoutRenderedAt(stored)

	staff := withoutRenderedAt(reqtest.ExpectPDF(t, http.MethodGet, e.pdfURL(id), e.SignedIn).Body)
	client := withoutRenderedAt(reqtest.ExpectPDF(t, http.MethodGet, e.portalPDFURL(id), e.AsClient).Body)

	if !bytes.Equal(staff, stored) || !bytes.Equal(client, stored) {
		t.Fatalf("a Superbill issued before #4328 renders %d bytes for Staff and %d for the Client, want the %d stored in %s",
			len(staff), len(client), len(stored), storedBefore4328)
	}
}
