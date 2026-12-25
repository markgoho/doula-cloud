package payments_test

import (
	"net/http"
	"strconv"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
)

const (
	paidFromOct25 = "paidFrom=2026-10-25"
	paidToOct25   = "paidTo=2026-10-25"
)

// seedPeriodEdges seeds one Invoice paid by card on each side of both edges of
// October 25 in the Practice's zone, New York, which is four hours behind
// UTC on that day: the last second of October 24, the first and last
// seconds of October 25, and the first second of October 26. The amounts
// are distinct powers of two so a total names the Invoices it holds.
func (e *env) seedPeriodEdges() {
	e.T.Helper()
	_, contractID := e.contractWithStatus(invoiceStatusDraft)
	for i, at := range []time.Time{
		time.Date(2026, 10, 25, 3, 59, 59, 0, time.UTC),
		time.Date(2026, 10, 25, 4, 0, 0, 0, time.UTC),
		time.Date(2026, 10, 26, 3, 59, 59, 0, time.UTC),
		time.Date(2026, 10, 26, 4, 0, 0, 0, time.UTC),
	} {
		seedInvoice(e.T, e.DB, e.Practice.ID, contractID, "in_edge_"+strconv.Itoa(i), invoiceStatusPaid, int64(100<<i), at)
	}
}

func (e *env) searchPeriod(req payments.PracticeInvoicesListRequest) payments.PracticeInvoicesResponse {
	e.T.Helper()
	return e.searchInvoices(req)
}

// TestPracticeInvoices_PeriodIsTheDayPaidInThePracticesZone proves the
// period's edges are the Practice's midnights, not UTC's: an Invoice paid
// at 11:59:59pm in New York on October 24 is outside October 25 and one
// paid at midnight is inside, and the same at the far edge. Both entry
// points read it alike.
func TestPracticeInvoices_PeriodIsTheDayPaidInThePracticesZone(t *testing.T) {
	e := newEnv(t)
	e.seedPeriodEdges()

	get := e.practiceInvoices(paidFromOct25, paidToOct25)
	post := e.searchPeriod(payments.PracticeInvoicesListRequest{PaidFrom: dayOct25, PaidTo: dayOct25})

	for name, out := range map[string]payments.PracticeInvoicesResponse{"GET": get, "POST": post} {
		if len(out.Items) != 2 || out.Items[0].AmountCents != 400 || out.Items[1].AmountCents != 200 {
			t.Fatalf("%s items = %+v, want the Invoices of 400 and 200 cents, newest first", name, out.Items)
		}
		if *out.Items[0].PaidOn != dayOct25 || *out.Items[1].PaidOn != dayOct25 {
			t.Fatalf("%s paidOn = %s, %s, want %s", name, *out.Items[0].PaidOn, *out.Items[1].PaidOn, dayOct25)
		}
	}
}

// TestPracticeInvoices_PeriodSpansBothDaysIncluded proves To is a day that
// is included, so a two-day period holds the Invoices of both.
func TestPracticeInvoices_PeriodSpansBothDaysIncluded(t *testing.T) {
	e := newEnv(t)
	e.seedPeriodEdges()

	out := e.practiceInvoices("paidFrom=2026-10-24", "paidTo=2026-10-25")
	if len(out.Items) != 3 {
		t.Fatalf("items = %d, want the three paid on October 24 and 25", len(out.Items))
	}
}

// TestPracticeInvoices_TotalsFollowThePeriodInEveryView proves the totals
// count only the Invoices paid in the period, whatever the view.
func TestPracticeInvoices_TotalsFollowThePeriodInEveryView(t *testing.T) {
	e := newEnv(t)
	e.seedPeriodEdges()

	if whole := e.practiceInvoices(); whole.InvoiceCount != 4 || whole.PaidCents != 1500 {
		t.Fatalf("without a period: count %d, paid %d, want 4 and 1500", whole.InvoiceCount, whole.PaidCents)
	}
	for name, view := range map[string]string{"the whole book": "all=true", "the overdue view": "overdue=true"} {
		if out := e.practiceInvoices(paidFromOct25, paidToOct25, view); out.InvoiceCount != 2 || out.PaidCents != 600 {
			t.Fatalf("%s: count %d, paid %d, want 2 and 600", name, out.InvoiceCount, out.PaidCents)
		}
	}
}

// TestPracticeInvoices_PeriodCountsMoneyReceived proves an Invoice counts by
// the day it was paid and not the day it was sent: one sent in December and
// paid in January is January's, one still open or closed is in no period, and
// one recorded by hand counts on the day that was typed.
func TestPracticeInvoices_PeriodCountsMoneyReceived(t *testing.T) {
	e := newEnv(t)
	_, contractID := e.contractWithStatus(invoiceStatusDraft)
	december := time.Date(2026, 12, 20, 17, 0, 0, 0, time.UTC)
	card := seedInvoice(t, e.DB, e.Practice.ID, contractID, "in_card", invoiceStatusPaid, 1, december)
	e.Exec(`UPDATE invoices SET paid_at = '2027-01-04T17:00:00Z' WHERE id = $1`, card)
	for i, status := range []string{invoiceStatusOpen, invoiceStatusVoid, invoiceStatusUncollectible} {
		seedInvoice(t, e.DB, e.Practice.ID, contractID, "in_not_paid_"+strconv.Itoa(i), status, 100, december)
	}
	_, byHand, _ := e.paidByHandInvoice()
	e.Exec(`UPDATE invoices SET paid_at = '2027-01-01T00:00:00Z' WHERE id = $1`, byHand)

	january := e.practiceInvoices("paidFrom=2027-01-01", "paidTo=2027-01-31")
	if january.PaidCents != 1+seedByHandInvoiceAmountCents || january.InvoiceCount != 2 || january.OutstandingCents != 0 {
		t.Fatalf("January: paid %d on %d, owed %d, want both paid Invoices and nothing owed", january.PaidCents, january.InvoiceCount, january.OutstandingCents)
	}
	lastYear := e.practiceInvoices("paidFrom=2026-01-01", "paidTo=2026-12-31")
	if lastYear.PaidCents != 0 || len(lastYear.Items) != 0 {
		t.Fatalf("2026: paid %d on %d rows, want none", lastYear.PaidCents, len(lastYear.Items))
	}
}

// TestPracticeInvoices_RefundedTotalFollowsThePeriod proves the money that
// went back counts under the period its Invoice was paid in.
func TestPracticeInvoices_RefundedTotalFollowsThePeriod(t *testing.T) {
	e := newEnv(t)
	_, invoiceID, paymentID := e.paidByHandInvoice()
	e.Exec(`UPDATE invoices SET paid_at = '2026-10-25T00:00:00Z' WHERE id = $1`, invoiceID)
	e.refund(invoiceID, paymentID, checkRefund(seedByHandInvoiceAmountCents))

	inside := e.practiceInvoices(paidFromOct25, paidToOct25)
	outside := e.practiceInvoices("paidFrom=2026-10-26", "paidTo=2026-10-26")
	if inside.RefundedCents != seedByHandInvoiceAmountCents || inside.PaidCents != seedByHandInvoiceAmountCents {
		t.Fatalf("inside: refunded %d, paid %d, want %d each", inside.RefundedCents, inside.PaidCents, seedByHandInvoiceAmountCents)
	}
	if outside.RefundedCents != 0 || outside.PaidCents != 0 || outside.InvoiceCount != 0 {
		t.Fatalf("outside: refunded %d, paid %d, count %d, want none", outside.RefundedCents, outside.PaidCents, outside.InvoiceCount)
	}
}

// TestPracticeInvoices_PeriodCarriesAcrossPages proves a cursor walks the
// whole period and nothing outside it, with the totals the same on every
// page.
func TestPracticeInvoices_PeriodCarriesAcrossPages(t *testing.T) {
	e := newEnv(t)
	_, contractID := e.contractWithStatus(invoiceStatusDraft)
	start := time.Date(2026, 10, 25, 4, 0, 0, 0, time.UTC)
	for i := range 35 {
		seedInvoice(t, e.DB, e.Practice.ID, contractID, "in_in_"+strconv.Itoa(i), invoiceStatusPaid, 1000, start.Add(time.Duration(i)*time.Minute))
	}
	for i := range 3 {
		seedInvoice(t, e.DB, e.Practice.ID, contractID, "in_out_"+strconv.Itoa(i), invoiceStatusPaid, 1000, start.Add(-time.Duration(i+1)*time.Hour))
	}

	req := payments.PracticeInvoicesListRequest{PaidFrom: dayOct25, PaidTo: dayOct25}
	first := e.searchPeriod(req)
	if len(first.Items) != 30 || !first.HasMore || first.InvoiceCount != 35 {
		t.Fatalf("first page = %d rows, hasMore %v, count %d, want 30, true, 35", len(first.Items), first.HasMore, first.InvoiceCount)
	}
	req.Cursor = *first.NextCursor
	second := e.searchPeriod(req)
	if len(second.Items) != 5 || second.HasMore || second.InvoiceCount != 35 || second.PaidCents != 35000 {
		t.Fatalf("second page = %d rows, hasMore %v, count %d, paid %d, want 5, false, 35, 35000", len(second.Items), second.HasMore, second.InvoiceCount, second.PaidCents)
	}

	getFirst := e.practiceInvoices(paidFromOct25, paidToOct25)
	getSecond := e.invoicesAfter(*getFirst.NextCursor, paidFromOct25, paidToOct25)
	if len(getFirst.Items) != 30 || len(getSecond.Items) != 5 {
		t.Fatalf("pages from the GET = %d, %d rows, want 30 and 5", len(getFirst.Items), len(getSecond.Items))
	}
}

var badPeriods = []struct {
	name, from, to, message string
}{
	{"a From that is not a day", "10/25/2026", dayOct25, "Use a date like 2026-10-31 for paidFrom."},
	{"a To that is not a day", dayOct25, "tomorrow", "Use a date like 2026-10-31 for paidTo."},
	{"a day that does not exist", "2026-02-30", dayOct25, "Use a date like 2026-10-31 for paidFrom."},
	{"a From with no To", dayOct25, "", "Send both paidFrom and paidTo, or neither."},
	{"a To with no From", "", dayOct25, "Send both paidFrom and paidTo, or neither."},
	{"a To before the From", "2026-10-26", dayOct25, "Use a paidTo that is not before paidFrom."},
}

// TestPracticeInvoices_RefusesAMalformedPeriod proves a day that is not a
// day, one end without the other, and a To before the From are a 400 with
// the message the caller reads, on both entry points.
func TestPracticeInvoices_RefusesAMalformedPeriod(t *testing.T) {
	for _, tc := range badPeriods {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)
			var query []string
			if tc.from != "" {
				query = append(query, "paidFrom="+tc.from)
			}
			if tc.to != "" {
				query = append(query, "paidTo="+tc.to)
			}
			got := reqtest.Expect[apierr.APIError](t, http.MethodGet, e.PracticeURL(practiceInvoicesPath(query...)), http.StatusBadRequest, e.SignedIn)
			if got.Message != tc.message {
				t.Fatalf("GET message = %q, want %q", got.Message, tc.message)
			}
			got = e.postRefused("/invoices/list", http.StatusBadRequest, reqtest.JSON(payments.PracticeInvoicesListRequest{PaidFrom: tc.from, PaidTo: tc.to}))
			if got.Message != tc.message {
				t.Fatalf("POST message = %q, want %q", got.Message, tc.message)
			}
		})
	}
}
