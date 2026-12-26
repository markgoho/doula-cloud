package payments_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/pdftext"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const invoicePDFReference = "INV-0042"

type invoicePDFEnv struct {
	*env
	t                        *testing.T
	engagementID, contractID string
}

func newInvoicePDFEnv(t *testing.T, opts ...envOption) *invoicePDFEnv {
	t.Helper()
	e := newEnv(t, opts...)
	testdb.SetPracticeTimezone(t, e.DB, e.Practice.ID, "America/New_York")
	engagementID, contractID := e.signedContract()
	return &invoicePDFEnv{env: e, t: t, engagementID: engagementID, contractID: contractID}
}

// invoice is sent late on March 1 and due late on March 31, each already the
// next day in UTC.
func (e *invoicePDFEnv) invoice(status string) string {
	e.t.Helper()
	return seedInvoiceDue(e.t, e.DB, e.Practice.ID, e.contractID, invoicePDFReference, status, receiptPaidCents,
		time.Date(2027, 3, 2, 2, 30, 0, 0, time.UTC), time.Date(2027, 4, 1, 2, 30, 0, 0, time.UTC))
}

func (e *invoicePDFEnv) path(invoiceID string) string {
	return invoicesPath(e.engagementID) + "/" + invoiceID + "/pdf"
}

func (e *invoicePDFEnv) download(invoiceID string) (lines []string, disposition string) {
	e.t.Helper()
	pdf := reqtest.ExpectPDF(e.t, http.MethodGet, e.PracticeURL(e.path(invoiceID)), e.SignedIn)
	return strings.Split(pdftext.Text(pdf.Body), "\n"), pdf.Disposition
}

func (e *invoicePDFEnv) downloads() int {
	return testdb.Scalar[int](e.t, e.DB.Admin, `SELECT count(*) FROM activity WHERE action = 'invoice_pdf_downloaded'`)
}

func TestGetInvoicePDFHandler_PrintsAnOpenInvoiceAndRecordsWhoDownloadedIt(t *testing.T) {
	e := newInvoicePDFEnv(t)
	e.Exec(`UPDATE practices SET billing_name = 'Rivera Birth Services LLC', billing_address_line1 = '12 Main St',
	        billing_address_locality = 'Rochester', billing_address_region = 'NY', billing_address_postal_code = '14607',
	        billing_phone = '585-555-0100' WHERE id = $1`, e.Practice.ID)
	e.Exec(`UPDATE clients SET given_name = 'Nadia', family_name = 'Haddad'
	         WHERE id = (SELECT client_id FROM engagements WHERE id = $1)`, e.engagementID)
	invoiceID := e.invoice(invoiceStatusOpen)

	lines, disposition := e.download(invoiceID)

	const want = `Invoice
Invoice number: INV-0042
Practice
Rivera Birth Services LLC
12 Main St
Rochester, NY, 14607
Phone: 585-555-0100
Client
Nadia Haddad
Amount
For: Birth care
Sent: Mar 1, 2027
Payment due: Mar 31, 2027
Amount: $1,500.00
Not yet paid`
	if got := strings.Join(lines, "\n"); got != want {
		t.Fatalf("invoice =\n%s\nwant\n%s", got, want)
	}
	if !strings.Contains(disposition, `"invoice-INV-0042.pdf"`) {
		t.Errorf("disposition = %q", disposition)
	}
	if got := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT actor_kind::text || ' ' || actor_staff_id::text || ' ' || (diff->>'invoiceId') || ' ' || (diff->>'reference')
		   FROM activity WHERE action = 'invoice_pdf_downloaded'`); got != "staff "+e.Staff.ID+" "+invoiceID+" "+invoicePDFReference {
		t.Errorf("recorded %q", got)
	}
}

func TestGetInvoicePDFHandler_SaysWhereEachStatusStands(t *testing.T) {
	for status, want := range map[string]string{
		invoiceStatusVoid:          "Void. Nothing is owed on this invoice.",
		invoiceStatusUncollectible: "Closed. Nothing more is owed on this invoice.",
	} {
		t.Run(status, func(t *testing.T) {
			e := newInvoicePDFEnv(t)
			if lines, _ := e.download(e.invoice(status)); lines[len(lines)-1] != want {
				t.Fatalf("invoice ends %q, want %q", lines[len(lines)-1], want)
			}
		})
	}
	t.Run("a bank payment on its way", func(t *testing.T) {
		e := newInvoicePDFEnv(t)
		invoiceID := e.invoice(invoiceStatusOpen)
		e.Exec(`UPDATE invoices SET payment_processing_since = now() WHERE id = $1`, invoiceID)
		if lines, _ := e.download(invoiceID); lines[len(lines)-1] != "A payment is on its way" {
			t.Fatalf("invoice = %q", lines)
		}
	})
	t.Run("paid, with part refunded", func(t *testing.T) {
		e := newInvoicePDFEnv(t)
		invoiceID := e.invoice(invoiceStatusPaid)
		noon := time.Date(2027, 3, 20, 16, 0, 0, 0, time.UTC)
		paymentID := seedPayment(t, e.DB, invoiceID, "pi_pdf", receiptPaidCents, noon)
		e.Exec(`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id) VALUES ($1, -10000, $2, 'refund', $3)`,
			invoiceID, noon.AddDate(0, 0, 2), paymentID)

		lines, _ := e.download(invoiceID)

		got := lines[slices.Index(lines, "Payment"):]
		want := []string{"Payment", "Paid: Mar 20, 2027", "Method: " + onlinePayment, "Amount: $1,500.00",
			"Refunds", "Mar 22, 2027 | Refund | -$100.00", "Paid after refunds: $1,400.00"}
		if !slices.Equal(got, want) {
			t.Fatalf("payment = %q, want %q", got, want)
		}
	})
}

func TestGetInvoicePDFHandler_WhoMayDownloadIt(t *testing.T) {
	t.Run("an employed Doula", func(t *testing.T) {
		e := newInvoicePDFEnv(t, signedInAs(fixture.Doula()))
		e.download(e.invoice(invoiceStatusOpen))
	})
	t.Run("not a contractor, on their own Engagement", func(t *testing.T) {
		env, engagementID, contractID := attachedContractor(t)
		e := &invoicePDFEnv{env: env, t: t, engagementID: engagementID, contractID: contractID}
		e.expect(http.MethodGet, e.path(e.invoice(invoiceStatusOpen)), http.StatusForbidden)
		if n := e.downloads(); n != 0 {
			t.Fatalf("a refusal recorded %d downloads", n)
		}
	})
	t.Run("not an Invoice of another Engagement", func(t *testing.T) {
		e := newInvoicePDFEnv(t)
		invoiceID := e.invoice(invoiceStatusOpen)
		e.engagementID, _ = e.signedContract()
		e.expect(http.MethodGet, e.path(invoiceID), http.StatusNotFound)
		e.expect(http.MethodGet, e.path(unknownID), http.StatusNotFound)
	})
}
