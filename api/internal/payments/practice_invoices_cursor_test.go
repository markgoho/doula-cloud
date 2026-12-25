package payments_test

import (
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	viewOwed      = "owed"
	viewPaid      = "paid"
	viewClosed    = "closed"
	orderNewest   = "sent-newest"
	orderEarliest = "due-earliest"
	orderLatest   = "due-latest"
	orderSmall    = "amount-smallest"
	fullPage      = 30
)

// invoicesAfter reads the page after cursor of the list the GET answers for
// query, by the POST that takes a cursor.
func (e *env) invoicesAfter(cursor string, query ...string) payments.PracticeInvoicesResponse {
	e.T.Helper()
	return e.searchInvoices(e.listRequestAfter(cursor, query...))
}

// refusesCursor requires the POST to refuse cursor under the list query names.
func (e *env) refusesCursor(cursor string, query ...string) {
	e.T.Helper()
	refusal := e.postRefused("/invoices/list", http.StatusBadRequest, reqtest.JSON(e.listRequestAfter(cursor, query...)))
	if refusal.Message != pagecursor.MsgInvalidCursor {
		e.T.Fatalf("%v refuses the cursor with %q, want %q", query, refusal.Message, pagecursor.MsgInvalidCursor)
	}
}

func (e *env) listRequestAfter(cursor string, query ...string) payments.PracticeInvoicesListRequest {
	e.T.Helper()
	values, err := url.ParseQuery(strings.Join(query, "&"))
	if err != nil {
		e.T.Fatalf("parse %v: %v", query, err)
	}
	req := payments.PracticeInvoicesListRequest{
		Cursor: cursor, Order: values.Get("order"), Doula: values.Get("doula"), Mine: values.Get("mine") == "true",
		PaidFrom: values.Get("paidFrom"), PaidTo: values.Get("paidTo"),
	}
	for _, view := range []string{unpaidView, viewOverdue, viewOwed, viewPaid, viewClosed} {
		if values.Get(view) == "true" {
			req.View = view
		}
	}
	return req
}

// sortKeyOf is the one value an order may put in a cursor, read from the
// Invoice's own row.
func (e *env) sortKeyOf(view, order, invoiceID string) string {
	if view == viewPaid && order == "" {
		e.T.Helper()
		return testdb.Scalar[string](e.T, e.DB.Admin, `SELECT to_char(paid_at AT TIME ZONE p.timezone, 'YYYY-MM-DD') FROM invoices i JOIN practices p ON p.id = i.practice_id WHERE i.id = $1`, invoiceID)
	}
	e.T.Helper()
	if order == "" {
		order = orderEarliest
		if view == viewWhole || view == viewClosed {
			order = orderNewest
		}
	}
	switch order {
	case orderNewest, orderOldest:
		return pagecursor.TimeKey(testdb.Scalar[time.Time](e.T, e.DB.Admin, `SELECT created_at FROM invoices WHERE id = $1`, invoiceID))
	case orderEarliest, orderLatest:
		return pagecursor.TimeKey(testdb.Scalar[time.Time](e.T, e.DB.Admin, `SELECT due_at FROM invoices WHERE id = $1`, invoiceID))
	}
	return strconv.FormatInt(testdb.Scalar[int64](e.T, e.DB.Admin, `SELECT amount_cents FROM invoices WHERE id = $1`, invoiceID), 10)
}

// TestGetPracticeInvoicesHandler_ACursorHoldsTheSortKeyAndReferenceAndTheGETRefusesIt
// decodes the cursor of every view in every order, on the whole book and with
// a Doula chosen (#4122): the view and order, the last row's one sort key,
// its reference and its id. The GET refuses each of them.
func TestGetPracticeInvoicesHandler_ACursorHoldsTheSortKeyAndReferenceAndTheGETRefusesIt(t *testing.T) {
	e := newEnv(t)
	priya := e.Colleague(fixture.Doula(), fixture.StaffName(priyaName))
	_, hers := e.contractWithStatus(invoiceStatusDraft, fixture.WithDoula(priya), fixture.DueDate("2027-01-04"))
	_, nobodys := e.contractWithStatus(invoiceStatusDraft)
	now := time.Now()
	const day = 24 * time.Hour
	for group, g := range map[string]struct {
		status string
		due    time.Duration
	}{
		viewOverdue: {invoiceStatusOpen, -60 * day},
		viewOwed:    {invoiceStatusOpen, 30 * day},
		viewPaid:    {invoiceStatusPaid, -60 * day},
		viewClosed:  {invoiceStatusVoid, -60 * day},
	} {
		for i := range fullPage + 3 {
			contractID := hers
			if i%16 == 15 {
				contractID = nobodys
			}
			step := time.Duration(i) * time.Minute
			seedInvoiceDue(t, e.DB, e.Practice.ID, contractID, "in_"+group+strconv.Itoa(i), g.status, int64(1000+i), now.Add(-90*day+step), now.Add(g.due+step))
		}
	}

	for _, view := range []string{viewWhole, unpaidView, viewOverdue, viewOwed, viewPaid, viewClosed} {
		for _, order := range []string{"", orderNewest, orderOldest, orderEarliest, orderLatest, orderLarge, orderSmall} {
			for _, doula := range []string{"", priya.ID} {
				t.Run(view+"/"+order+"/doula="+doula, func(t *testing.T) {
					query := []string{view + "=true", "order=" + order, "doula=" + doula}
					page := e.practiceInvoices(query...)
					if len(page.Items) != fullPage {
						t.Fatalf("rows = %d, want a full page", len(page.Items))
					}
					last := page.Items[fullPage-1]
					pagecursortest.RequireKeyed(t, page.NextCursor, pagecursor.Keyed{
						Order: view + ":" + order, Keys: []string{e.sortKeyOf(view, order, last.ID), last.Reference}, ID: last.ID,
					})

					refused := reqtest.Expect[apierr.APIError](t, http.MethodGet,
						e.PracticeURL(practiceInvoicesPath(append(query, "cursor="+*page.NextCursor)...)), http.StatusBadRequest, e.SignedIn)
					if refused.Code != apierr.CodeCursorInURL {
						t.Fatalf("GET with a cursor: code = %q, want %q", refused.Code, apierr.CodeCursorInURL)
					}
				})
			}
		}
	}
}

// TestGetPracticeInvoicesHandler_ACursorCanHoldTheDueDateOfABirth is why this
// list's cursor stays out of a URL (#4122): an Invoice due at week 40 is due
// on the Client's own due date, and a payment-due order puts that day in the
// cursor.
func TestGetPracticeInvoicesHandler_ACursorCanHoldTheDueDateOfABirth(t *testing.T) {
	const birthDue = "2026-12-20"
	now := tenAMOnNov10(t)
	e := newEnv(t, withBillingMode(payments.BillingModeByHand), atInstant(now))
	engagementID, contractID := e.signedContract(fixture.Kind("birth"), fixture.DueDate(birthDue))
	atWeek40 := e.raiseDue(engagementID, payments.CreateInvoiceRequest{GestationalWeek: new(40)})
	for i := range fullPage - 1 {
		seedInvoiceDue(t, e.DB, e.Practice.ID, contractID, "in_later_"+strconv.Itoa(i), invoiceStatusOpen, 100, now, now.AddDate(0, 3, i))
	}
	seedInvoiceDue(t, e.DB, e.Practice.ID, contractID, "in_sooner", invoiceStatusOpen, 100, now, now.AddDate(0, 0, 1))

	page := e.practiceInvoices("order=" + orderLatest)

	if last := page.Items[len(page.Items)-1].ID; last != atWeek40.ID || page.NextCursor == nil {
		t.Fatalf("the page ends on %s with cursor %v, want the Invoice due at week 40 and a cursor", last, page.NextCursor)
	}
	held, err := pagecursor.DecodeKeyed(*page.NextCursor, viewWhole+":"+orderLatest)
	if err != nil {
		t.Fatalf("decode: %v", err)
	}
	due, err := pagecursor.ParseTimeKey(held.Keys[0])
	if err != nil {
		t.Fatalf("parse the key: %v", err)
	}
	if got := seededPracticeDay(t, due); got != birthDue {
		t.Fatalf("the cursor holds %s, want the birth's due date %s", got, birthDue)
	}
}
