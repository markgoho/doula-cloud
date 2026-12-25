package payments_test

import (
	"cmp"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// seededInvoice is one Invoice the order tests seeded, with the three keys
// the list can be ordered by.
type seededInvoice struct {
	id        string
	reference string
	status    string
	sent      time.Time
	due       time.Time
	amount    int64
	isOpen    bool
}

// seedOrderBook seeds 40 Invoices whose sent, due and amount values each
// repeat across runs of rows, so every order meets ties that fall inside a
// page of 30 and across the boundary of the first. Every fifth Invoice is
// paid, which the whole book holds and Unpaid and Overdue leave out.
func (e *env) seedOrderBook() []seededInvoice {
	e.T.Helper()
	_, contractID := e.contractWithStatus("draft")
	now := time.Now().UTC().Truncate(time.Microsecond)
	var book []seededInvoice
	for i := range 40 {
		status := invoiceStatusOpen
		if i%5 == 4 {
			status = invoiceStatusPaid
		}
		row := seededInvoice{
			reference: fmt.Sprintf("INV-%04d", 40-i),
			status:    status,
			sent:      now.Add(-time.Duration(i/4) * 24 * time.Hour),
			due:       now.Add(-60*24*time.Hour + time.Duration((i*7)%9/3)*24*time.Hour),
			amount:    int64(1000 + (i*5)%7*250),
			isOpen:    status == invoiceStatusOpen,
		}
		row.id = seedInvoiceDue(e.T, e.DB, e.Practice.ID, contractID, row.reference, status, row.amount, row.sent, row.due)
		book = append(book, row)
	}
	return book
}

// orderedBy sorts the seeded rows a view holds the way an order says, ties
// by reference in the key's direction.
func orderedBy(book []seededInvoice, view, order string) []string {
	var rows []seededInvoice
	for _, row := range book {
		if view == viewWhole || row.isOpen {
			rows = append(rows, row)
		}
	}
	desc := strings.HasSuffix(order, "-newest") || strings.HasSuffix(order, "-latest") || strings.HasSuffix(order, "-largest")
	compare := func(a, b seededInvoice) int {
		switch {
		case strings.HasPrefix(order, "sent"):
			return a.sent.Compare(b.sent)
		case strings.HasPrefix(order, "due"):
			return a.due.Compare(b.due)
		}
		return int(a.amount - b.amount)
	}
	slices.SortFunc(rows, func(a, b seededInvoice) int {
		c := compare(a, b)
		if c == 0 {
			c = strings.Compare(a.reference, b.reference)
		}
		if desc {
			return -c
		}
		return c
	})
	ids := make([]string, len(rows))
	for i, row := range rows {
		ids[i] = row.id
	}
	return ids
}

// The views the list reads, by the name the POST carries and the query the
// GET carries.
const (
	viewWhole   = "all"
	viewOverdue = "overdue"
	orderLarge  = "amount-largest"
	orderOldest = "sent-oldest"
)

var viewQueries = map[string]string{viewWhole: "", unpaidView: unpaidView + "=true", viewOverdue: viewOverdue + "=true"}

// TestGetPracticeInvoicesHandler_EveryOrderPagesWithoutSkipOrRepeat walks
// each order across the page boundary on each view, from the GET's first page
// and from the POST's, and requires the rows in the order's own sequence: sorted by the
// key, then by reference in the key's direction (#4661), with the first page
// full so a run of ties straddles the cursor. Ids are random and references
// are not, so a list that broke its ties by id would fail here.
func TestGetPracticeInvoicesHandler_EveryOrderPagesWithoutSkipOrRepeat(t *testing.T) {
	e := newEnv(t)
	book := e.seedOrderBook()
	orders := []string{orderNewest, orderOldest, orderEarliest, orderLatest, orderLarge, orderSmall}

	for view, query := range viewQueries {
		for _, order := range orders {
			t.Run(view+"/"+order, func(t *testing.T) {
				want := orderedBy(book, view, order)
				var narrowing []string
				if query != "" {
					narrowing = append(narrowing, query)
				}
				got := rowIDs(e.walkPracticeInvoices(strings.Join(append(narrowing, "order="+order), "&")))
				if !slices.Equal(got, want) {
					t.Fatalf("GET rows = %v, want %v", got, want)
				}
				posted := rowIDs(e.walkSearch(payments.PracticeInvoicesListRequest{View: view, Order: order}))
				if !slices.Equal(posted, want) {
					t.Fatalf("POST rows = %v, want %v", posted, want)
				}
			})
		}
	}
}

// TestGetPracticeInvoicesHandler_AnEmptyOrderIsTheViewsOwn proves no order
// is today's behavior: sent newest first on the whole book, payment due
// earliest first on Unpaid and Overdue, whether ?order= is absent or empty.
func TestGetPracticeInvoicesHandler_AnEmptyOrderIsTheViewsOwn(t *testing.T) {
	e := newEnv(t)
	book := e.seedOrderBook()
	for view, query := range viewQueries {
		t.Run(view, func(t *testing.T) {
			own := orderNewest
			if view != viewWhole {
				own = orderEarliest
			}
			want := orderedBy(book, view, own)
			if got := rowIDs(e.walkPracticeInvoices(query)); !slices.Equal(got, want) {
				t.Fatalf("no order = %v, want %v", got, want)
			}
			if got := rowIDs(e.walkPracticeInvoices(query + "&order=")); !slices.Equal(got, want) {
				t.Fatalf("empty order = %v, want %v", got, want)
			}
		})
	}
}

// TestGetPracticeInvoicesHandler_PaidOpensByTheDayPaid proves Paid reads
// newest day paid first, whatever day each Invoice was sent, across the page
// boundary. A Payment recorded by hand holds its day as UTC midnight; a
// Stripe one an instant, here early on the next day in UTC, which is still
// the same day at the Practice.
func TestGetPracticeInvoicesHandler_PaidOpensByTheDayPaid(t *testing.T) {
	e := newEnv(t)
	_, contractID := e.contractWithStatus("draft")
	first := time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC)
	type paid struct {
		id        string
		reference string
		day       int
	}
	var rows []paid
	for i := range 40 {
		day := (i * 7) % 13
		reference := fmt.Sprintf("INV-%04d", i)
		id := seedInvoice(t, e.DB, e.Practice.ID, contractID, reference, invoiceStatusPaid, 1000, first.Add(time.Duration(i-100)*24*time.Hour))
		paidAt := first.AddDate(0, 0, day)
		if i%2 == 0 {
			seedManualPayment(t, e.DB, id, methodCheck, "")
		} else {
			paidAt = paidAt.Add(26 * time.Hour)
		}
		e.Exec(`UPDATE invoices SET paid_at = $2 WHERE id = $1`, id, paidAt)
		rows = append(rows, paid{id, reference, day})
	}
	slices.SortFunc(rows, func(a, b paid) int { return cmp.Or(b.day-a.day, strings.Compare(b.reference, a.reference)) })
	want := make([]string, len(rows))
	for i, row := range rows {
		want[i] = row.id
	}

	if got := rowIDs(e.walkPracticeInvoices("paid=true")); !slices.Equal(got, want) {
		t.Fatalf("GET rows = %v, want %v", got, want)
	}
	if got := rowIDs(e.walkSearch(payments.PracticeInvoicesListRequest{View: viewPaid})); !slices.Equal(got, want) {
		t.Fatalf("POST rows = %v, want %v", got, want)
	}
	e.refusesCursor(pagecursor.EncodeKeyed(viewPaid+":", []string{"yesterday", firstInvoiceReference}, rows[0].id), "paid=true")
}

// TestGetPracticeInvoicesHandler_TotalsDoNotDependOnTheOrder proves the
// whole book's figures read the same whichever order a page is in.
func TestGetPracticeInvoicesHandler_TotalsDoNotDependOnTheOrder(t *testing.T) {
	e := newEnv(t)
	e.seedOrderBook()
	want := e.practiceInvoices()
	want.Items, want.NextCursor, want.ClientsCanPay = nil, nil, false
	for _, order := range []string{orderOldest, orderLatest, orderLarge} {
		got := e.practiceInvoices("order=" + order)
		got.Items, got.NextCursor, got.ClientsCanPay = nil, nil, false
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("totals under %s = %+v, want %+v", order, got, want)
		}
	}
}

// TestGetPracticeInvoicesHandler_AnUnknownOrderReturns400 proves a name the
// list does not offer is refused on both entry points, never read as the
// default.
func TestGetPracticeInvoicesHandler_AnUnknownOrderReturns400(t *testing.T) {
	e := newEnv(t)
	for _, order := range []string{"newest", "SENT-NEWEST", "amounts", "sent-newest,due-latest", "latest"} {
		t.Run(order, func(t *testing.T) {
			e.expect(http.MethodGet, practiceInvoicesPath("order="+order), http.StatusBadRequest)
			refusal := e.postRefused("/invoices/list", http.StatusBadRequest, reqtest.JSON(payments.PracticeInvoicesListRequest{Order: order}))
			if refusal.Message == "" || refusal.Message[0] < 'A' || refusal.Message[0] > 'Z' {
				t.Fatalf("message = %q, want a capitalized sentence", refusal.Message)
			}
		})
	}
}

// TestGetPracticeInvoicesHandler_ACursorIsBoundToItsViewAndOrder proves a
// cursor minted for one view or one order is a 400 under another, including
// the empty order against the order it stands for, since a cursor is the
// one thing that would otherwise page the wrong rows.
func TestGetPracticeInvoicesHandler_ACursorIsBoundToItsViewAndOrder(t *testing.T) {
	e := newEnv(t)
	e.seedOrderBook()
	cursorOf := func(query ...string) string {
		page := e.practiceInvoices(query...)
		if page.NextCursor == nil {
			t.Fatalf("%v: no next cursor", query)
		}
		return *page.NextCursor
	}
	byAmount := cursorOf("order=" + orderLarge)
	byDefault := cursorOf()
	byExplicit := cursorOf("order=" + orderNewest)
	unpaidByDue := cursorOf("unpaid=true")

	e.refusesCursor(byAmount, "order="+orderSmall)
	e.refusesCursor(byAmount)
	e.refusesCursor(byAmount, "unpaid=true", "order="+orderLarge)
	e.refusesCursor(byDefault, "order="+orderNewest)
	e.refusesCursor(byExplicit)
	e.refusesCursor(unpaidByDue, "overdue=true")
	e.refusesCursor(unpaidByDue)
	e.refusesCursor(byDefault, "unpaid=true")
}

// TestGetPracticeInvoicesHandler_AMalformedKeyedCursorReturns400 proves a
// well-formed envelope whose key cannot be read under the order is refused.
func TestGetPracticeInvoicesHandler_AMalformedKeyedCursorReturns400(t *testing.T) {
	e := newEnv(t)
	for name, cursor := range map[string]string{
		"no keys":             pagecursor.EncodeKeyed("all:amount-largest", nil, "id"),
		"no reference":        pagecursor.EncodeKeyed("all:amount-largest", []string{"1000"}, "id"),
		"amount not a number": pagecursor.EncodeKeyed("all:amount-largest", []string{"lots", firstInvoiceReference}, "id"),
		"time not a time":     pagecursor.EncodeKeyed("all:sent-oldest", []string{"soon", firstInvoiceReference}, "id"),
	} {
		t.Run(name, func(*testing.T) {
			order := orderLarge
			if strings.Contains(name, "time") {
				order = orderOldest
			}
			e.refusesCursor(cursor, "order="+order)
		})
	}
}

// TestPracticeInvoices_NoSortKeyIsNull records why no order has a rule for
// where missing values sort: sent, payment due, amount and the reference that
// breaks a tie are NOT NULL, so every row has all four.
func TestPracticeInvoices_NoSortKeyIsNull(t *testing.T) {
	e := newEnv(t)
	for _, column := range []string{"created_at", "due_at", "amount_cents", "reference"} {
		nullable := testdb.Scalar[string](t, e.DB.Admin,
			`SELECT is_nullable FROM information_schema.columns WHERE table_name = 'invoices' AND column_name = $1`, column)
		if nullable != "NO" {
			t.Fatalf("invoices.%s is nullable; the orders would need a place for a missing value", column)
		}
	}
}
