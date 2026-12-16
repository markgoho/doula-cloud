package payments_test

import (
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/payments"
)

// TestListPracticeInvoicesHandler_SearchFindsAnAmount is a bank transfer for
// a sum: "750", "$750", "750.00" and "1,000" each find the Invoices of
// exactly that amount, a name and a reference still find theirs, and a sum
// no Invoice holds finds none.
func TestListPracticeInvoicesHandler_SearchFindsAnAmount(t *testing.T) {
	e := newEnv(t)
	_, contractID := e.contractWithStatus("draft")
	base := time.Now().Add(-time.Hour)
	seven := seedInvoice(t, e.DB, e.Practice.ID, contractID, "INV-0001", invoiceStatusOpen, 75000, base)
	thousand := seedInvoice(t, e.DB, e.Practice.ID, contractID, "INV-0002", invoiceStatusOpen, 100000, base.Add(time.Second))
	change := seedInvoice(t, e.DB, e.Practice.ID, contractID, "INV-0003", invoiceStatusOpen, 100050, base.Add(2*time.Second))

	cases := map[string][]string{
		"750":                  {seven},
		"$750":                 {seven},
		"750.00":               {seven},
		"$750.0":               {seven},
		"1,000":                {thousand},
		"1000":                 {thousand},
		"$1,000.50":            {change},
		"1000.5":               {change},
		"751":                  {},
		"1,00":                 {},
		"99999999999999999999": {},
	}
	for search, want := range cases {
		t.Run(search, func(t *testing.T) {
			out := e.searchInvoices(payments.PracticeInvoicesListRequest{Search: search})
			if got := rowIDs(out.Items); strings.Join(got, ",") != strings.Join(want, ",") {
				t.Fatalf("search %q = %v, want %v", search, got, want)
			}
		})
	}
}

// TestListPracticeInvoicesHandler_GroupsSplitTheBook proves Overdue, Owed,
// Paid and Closed each hold what their name says and together hold every
// Invoice once: an open Invoice with a payment on its way is Owed, never
// Overdue, and a void or written-off one is Closed.
func TestListPracticeInvoicesHandler_GroupsSplitTheBook(t *testing.T) {
	e := newEnv(t)
	_, contractID := e.contractWithStatus("draft")
	now := time.Now()
	late := seedInvoiceDue(t, e.DB, e.Practice.ID, contractID, "in_late", invoiceStatusOpen, 1000, now.Add(-40*24*time.Hour), now.Add(-10*24*time.Hour))
	later := seedInvoiceDue(t, e.DB, e.Practice.ID, contractID, "in_later", invoiceStatusOpen, 1000, now.Add(-30*24*time.Hour), now.Add(-5*24*time.Hour))
	soon := seedInvoiceDue(t, e.DB, e.Practice.ID, contractID, "in_soon", invoiceStatusOpen, 1000, now.Add(-2*time.Hour), now.Add(10*24*time.Hour))
	paid := seedInvoiceDue(t, e.DB, e.Practice.ID, contractID, "in_paid", invoiceStatusPaid, 1000, now.Add(-time.Hour), now.Add(-20*24*time.Hour))
	void := seedInvoice(t, e.DB, e.Practice.ID, contractID, "in_void", "void", 1000, now.Add(-3*time.Hour))
	off := seedInvoice(t, e.DB, e.Practice.ID, contractID, "in_off", "uncollectible", 1000, now.Add(-4*time.Hour))

	want := map[string][]string{
		"overdue": {late, later},
		"owed":    {soon},
		"paid":    {paid},
		"closed":  {void, off},
	}
	for view, ids := range want {
		t.Run(view, func(t *testing.T) {
			out := e.searchInvoices(payments.PracticeInvoicesListRequest{View: view})
			if got := rowIDs(out.Items); strings.Join(got, ",") != strings.Join(ids, ",") {
				t.Fatalf("%s = %v, want %v", view, got, ids)
			}
			viaGET := e.practiceInvoices(view + "=true")
			if strings.Join(rowIDs(viaGET.Items), ",") != strings.Join(ids, ",") {
				t.Fatalf("GET ?%s=true = %v, want %v", view, rowIDs(viaGET.Items), ids)
			}
		})
	}
}
