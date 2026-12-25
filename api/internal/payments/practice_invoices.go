package payments

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/cardpayments"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/overdue"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/sentperiod"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/textmatch"
)

// PracticeInvoiceView is one row of the Practice-wide Invoice list. It is
// deliberately a separate type from InvoiceView rather than a widening of
// it: the per-Engagement list is read from inside an Engagement that
// already names its Client, so it carries neither the Client nor the
// Engagement. The Practice-wide list is read from nowhere in particular,
// so a row that only carried an amount and a status would not answer
// "who owes us money" -- ClientName says who, and EngagementID is the way
// in to her Contract.
//
// ClientName is personname.Full: a list that sets Clients side by side
// names each in full, so two Clients called Quinn read apart (the brief's
// Voice amendment of 2026-10-26 on #2111, #2114). The legal name belongs to the documents
// -- the Contract's merge field and the Invoice document itself -- not to a
// staff-facing list.
type PracticeInvoiceView struct {
	ID           string `json:"id"`
	EngagementID string `json:"engagementId"`
	// ClientID is the Client's own id, for the Overview's avatar and the link
	// to her record.
	ClientID   string `json:"clientId"`
	ContractID string `json:"contractId"`
	ClientName string `json:"clientName"`
	// EngagementKind (#2746) is the care the Invoice bills for, birth or
	// postpartum, so the list reads as a doula Practice's book and two
	// Invoices of one Client for different Engagements read apart.
	EngagementKind engagementkind.Kind `json:"engagementKind"`
	// EngagementDueDate is the due day of a birth still under way, for the
	// weeks along the Overview says under the Client's name; a postpartum
	// Engagement or an ended pregnancy has none.
	EngagementDueDate *string   `json:"engagementDueDate,omitempty"`
	Status            string    `json:"status"`
	AmountCents       int64     `json:"amountCents"`
	Currency          string    `json:"currency"`
	CreatedAt         time.Time `json:"createdAt"`
	// PaidOn and DueOn (#1965) are the same two calendar days InvoiceView
	// carries, in the Practice's zone, for the same reasons.
	PaidOn *string `json:"paidOn,omitempty"`
	DueOn  string  `json:"dueOn"`
	// RaisedOn (#2146) is InvoiceView's own: the day CreatedAt falls on in
	// the Practice's zone.
	RaisedOn string `json:"raisedOn"`
	// DaysOverdue (#1965) is how many whole Practice days this Invoice is
	// past DueOn, and 0 when it is not overdue or not open. It is counted
	// here, at the same instant and by the same rule as OverdueCount
	// above the list, rather than on the reader's own clock: lateness is
	// a fact about the Practice's day, and a screen counting it in the
	// reader's zone would call an Invoice late that the figure above it
	// does not count. It is as fresh as the page, the same as that figure.
	DaysOverdue int `json:"daysOverdue"`
	// Reference and BillingMode are #271's additions -- see InvoiceView's
	// own doc comment; the same two facts, on the Practice-wide row.
	Reference   string      `json:"reference"`
	BillingMode BillingMode `json:"billingMode"`
	// ActivePaymentKind and ActivePaymentMethod are InvoiceView's own: how
	// the Invoice was paid, which the row says beside the day it was paid.
	// The method is set only for a Payment recorded by hand.
	ActivePaymentKind   ActivePaymentKind `json:"activePaymentKind,omitempty"`
	ActivePaymentMethod PaymentMethod     `json:"activePaymentMethod,omitempty"`
	// PaymentProcessing is InvoiceView's own (#2225).
	PaymentProcessing bool `json:"paymentProcessing"`
	// RefundedCents (#1009, #2746) is InvoiceView's own: how much of this
	// Invoice has gone back to the Client. Every Refund targets the
	// Invoice's standing Payment, so the rows' figures add up to the
	// book's RefundedCents.
	RefundedCents int64 `json:"refundedCents"`
	// DoulaNames and DoulaIDs (#3763) are the Doulas on the care it bills
	// for, in the same order; once that care completed, the ones who held it
	// then. Both are absent when it has none.
	DoulaNames []string `json:"doulaNames,omitempty"`
	DoulaIDs   []string `json:"doulaIds,omitempty"`
	InvoiceStamps
	// dueAt is the stored instant DueOn is read from, kept for the cursor
	// of a list ordered by payment due (#2746).
	dueAt time.Time
}

// PracticeInvoicesResponse is the cursor-pagination envelope from
// docs/api-design.md section 4, plus the three whole-book totals the
// list exists for.
//
// The totals are of every Invoice at the Practice, never of the page --
// an outstanding figure that shrank as the reader paged would be a lie
// about the book. They are returned on every page so the frontend never
// has to hold the first page's numbers while it loads later ones. Under
// ?doula= or ?mine=true (#3763) they are of that Doula's part of the book,
// so they agree with the rows; a view and a search leave them whole.
//
// "Outstanding" is status 'open' alone: money billed to a Client and not
// yet collected. A 'void' Invoice was canceled and an 'uncollectible' one
// was written off, so neither is owed.
type PracticeInvoicesResponse struct {
	Items            []PracticeInvoiceView `json:"items"`
	NextCursor       *string               `json:"nextCursor,omitempty"`
	HasMore          bool                  `json:"hasMore"`
	OutstandingCents int64                 `json:"outstandingCents"`
	OutstandingCount int                   `json:"outstandingCount"`
	// BilledCents and BilledCount (#2871) are what the Practice billed:
	// the Invoices that were sent and still stand as a bill, status 'open',
	// 'paid' or 'uncollectible'. A 'void' one returned its amount to its
	// Contract (GLOSSARY.md, Invoice), so it does not count; a written-off
	// one still counts as billed, and a refunded one is 'paid' and counts in
	// full. Outstanding plus paid plus written off is billed, so the figures beside it add up to it.
	BilledCents int64 `json:"billedCents"`
	BilledCount int   `json:"billedCount"`
	// InvoiceCount (#2746) is every Invoice in the book, whatever its
	// status: the rows the whole-book list holds, so the screen can say
	// how many of them it is showing.
	InvoiceCount int `json:"invoiceCount"`
	// MatchCount (#4483) is how many Invoices the search, the period and the
	// Doula filter match, in every view: InvoiceCount with no search.
	MatchCount int `json:"matchCount"`
	// PaidCents is every 'paid' Invoice's full amount -- bills that were
	// settled. A refunded Invoice stays 'paid' (00115), so it still counts
	// here in full, and deliberately so: the bill was settled, and this
	// figure has always meant settled bills. What went back is
	// RefundedCents, a separate number beside it, never folded silently
	// into this one where a Practice could not see it had happened.
	PaidCents int64 `json:"paidCents"`
	// RefundedCents (#1009) is every Refund across the book, as a
	// positive number: money the Practice has returned to Clients.
	RefundedCents int64 `json:"refundedCents"`
	// OverdueCents and OverdueCount (#768) are the part of the
	// outstanding book that is past its due day: 'open', no payment on
	// its way, and due before the start of the Practice's own today
	// (#1965, overdue.From, overdue.Expr), evaluated by Postgres at read.
	// They are a narrowing of the
	// outstanding figures beside them, never a separate book -- an
	// overdue Invoice is counted in both pairs, because it is still money
	// billed and not yet collected.
	//
	// Whole-book, like every total here, and for the same reason: a
	// Practice reading "4 overdue" under a list showing three of them has
	// been told the truth about its book and can page to find the fourth.
	OverdueCents int64 `json:"overdueCents"`
	OverdueCount int   `json:"overdueCount"`
	// ClientsCanPay is the stored fact the Practice session carries, read
	// here so the Invoices screen can read the session again when the two
	// disagree (#2311).
	ClientsCanPay bool `json:"clientsCanPay"`
}

// GetPracticeInvoicesHandler lists every Invoice the Practice has ever
// billed, newest first, the first page only, with the whole book's
// outstanding and paid totals alongside -- the Practice-wide view gap
// RA-G7 (#265) found missing, where the only way to answer "who owes us
// money" was to open every Engagement in turn.
//
// ?unpaid=true narrows the list to the Invoices making up
// OutstandingCents/OutstandingCount (#427) -- status 'open' alone, the
// same definition practiceInvoiceTotalsQuery already uses. The totals
// stay whole-book regardless: a Practice landing block that shows "3
// unpaid, $450 outstanding" needs both numbers to agree with the list
// underneath it, not with whatever page the reader happens to be on.
//
// ?overdue=true (#768) narrows further, to the open Invoices with no
// payment on its way whose own due day has passed in the Practice's zone
// (#1965) -- the Invoices
// making up OverdueCents/OverdueCount,
// by the same rule, so the list and the figure above it cannot disagree.
// It is a narrowing of ?unpaid=true, not an alternative to it, and wins
// when a caller passes both.
//
// The whole book is newest first. Either narrowing is ordered by payment
// due, earliest first (#2746): the Invoices to chase lead, and on the
// overdue list that is the longest overdue first. ?order= (#2869) chooses
// another: sent-newest, sent-oldest, due-earliest, due-latest,
// amount-largest or amount-smallest, and anything else is a 400.
//
// A later page is ListPracticeInvoicesHandler's: a cursor by payment due can
// hold a Client's own due date, since an Invoice may fall due at a week of
// pregnancy, so a GET that carries one is refused (#4122).
//
// ?doula= and ?mine=true (#3763) narrow the rows and the totals to the
// care one Doula holds, or the reader does, the Contracts list's own two.
//
// Who may read it: Owner, Admin, and an employed Doula (ADR-0008's money
// row as amended by #282). Aggregating the whole Practice's book cannot
// be narrowed to "her own Engagements", so a contractor is refused
// outright rather than given a partial view -- her own-fee view stays
// where the per-Engagement Contract read already puts it.
//
// Must be mounted behind staffauth.Middleware.
func GetPracticeInvoicesHandler() apierr.Endpoint[PracticeInvoicesResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[PracticeInvoicesResponse], r *http.Request, c staffauth.Call) {
		// The search can be a Client's name, and a URL is logged (#1829): it
		// travels in ListPracticeInvoicesHandler's body only, so a GET that
		// carries one is refused rather than answered with the whole book.
		if r.URL.Query().Has("search") {
			apierr.WriteError(w, "Send the search in a POST to /invoices/list, not in the address.", http.StatusBadRequest)
			return
		}
		if pagecursor.RefuseInURL(w, r, "/invoices/list") {
			return
		}
		query := r.URL.Query()
		period, ok := sentperiod.Parse(w, query.Get("sentFrom"), query.Get("sentTo"))
		if !ok {
			return
		}
		q, ok := newInvoiceListQuery(w, narrowingFor(r), query.Get("order"), "")
		if !ok {
			return
		}
		doulas, ok := newInvoiceDoulas(w, c, query.Get("doula"), isSet(query, "mine"))
		if !ok {
			return
		}
		q.period, q.doulas = period, doulas
		servePracticeInvoices(w, r, c, q)
	}, staffauth.NotAmbientContractor())
}

// PracticeInvoicesListRequest is the body of the Practice-wide Invoice list
// read sent as a POST (#2746): the view the GET reads from its query string,
// plus the two things it refuses there, a search and a cursor (#4122).
//
// View is "all", "unpaid" or "overdue" ("" is "all"), the screen's own
// names for the GET's ?unpaid=true and ?overdue=true. Search is matched,
// case-insensitively, anywhere in an Invoice's reference or its Client's
// name.
type PracticeInvoicesListRequest struct {
	View   string `json:"view"`
	Search string `json:"search"`
	Cursor string `json:"cursor"`
	// Order (#2869) is the GET's ?order=: empty is the view's own.
	Order string `json:"order"`
	// SentFrom and SentTo (#2871) are the GET's ?sentFrom= and ?sentTo=:
	// YYYY-MM-DD, both included, read in the Practice's zone. Both or neither.
	SentFrom string `json:"sentFrom"`
	SentTo   string `json:"sentTo"`
	// Doula and Mine (#3763) are the GET's ?doula= and ?mine=true.
	Doula string `json:"doula"`
	Mine  bool   `json:"mine"`
}

// maxSearchRunes bounds the search: a reference or a name is short, and the
// bound keeps the pattern the database matches against short too.
const maxSearchRunes = 100

// ListPracticeInvoicesHandler is GetPracticeInvoicesHandler with its view,
// cursor and search in a request body, so a Client's name or due date never
// reaches a URL, a request log or a Referer (#1829, #4122). The same rows in the same order
// under the same refusal, narrowed to the Invoices whose reference or Client
// matches the search: a check "for invoice INV-0012", or a bank transfer
// that names the Client (#2746). It writes nothing. Must be mounted behind
// staffauth.Middleware.
func ListPracticeInvoicesHandler() apierr.Endpoint[PracticeInvoicesResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[PracticeInvoicesResponse], r *http.Request, c staffauth.Call) {
		var req PracticeInvoicesListRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		q, ok := newBodyInvoiceListQuery(w, c, req)
		if !ok {
			return
		}
		servePracticeInvoices(w, r, c, q)
	}, staffauth.NotAmbientContractor())
}

// newBodyInvoiceListQuery reads the request's view, search, period, order,
// Doula and cursor, writing the 400 itself for any the list refuses.
func newBodyInvoiceListQuery(w http.ResponseWriter, c staffauth.Call, req PracticeInvoicesListRequest) (invoiceListQuery, bool) {
	narrowing, ok := narrowingNamed(req.View)
	if !ok {
		apierr.WriteError(w, "Choose every Invoice, unpaid, overdue, owed, paid or closed.", http.StatusBadRequest)
		return invoiceListQuery{}, false
	}
	search := strings.TrimSpace(req.Search)
	if utf8.RuneCountInString(search) > maxSearchRunes {
		apierr.WriteError(w, "Use 100 characters or fewer for the search.", http.StatusBadRequest)
		return invoiceListQuery{}, false
	}
	period, ok := sentperiod.Parse(w, req.SentFrom, req.SentTo)
	if !ok {
		return invoiceListQuery{}, false
	}
	q, ok := newInvoiceListQuery(w, narrowing, req.Order, req.Cursor)
	if !ok {
		return invoiceListQuery{}, false
	}
	doulas, ok := newInvoiceDoulas(w, c, req.Doula, req.Mine)
	if !ok {
		return invoiceListQuery{}, false
	}
	q.search = search
	q.period = period
	q.doulas = doulas
	return q, true
}

// invoiceListQuery is what either entry point read and checked: which slice
// of the book, the page after which row, and the search, "" for none.
type invoiceListQuery struct {
	narrowing invoiceNarrowing
	// sort is the order the reader chose, resolved for the view, and
	// cursorName is what a cursor of this list is bound to (#2869).
	sort       invoiceSort
	cursorName string
	after      *invoiceAfter
	search     string
	period     sentperiod.Period
	doulas     invoiceDoulas
}

// newInvoiceListQuery resolves the order a request named for its view and
// the cursor it sent, "" for the first page, writing the 400 itself for an
// order the list does not offer or a cursor minted for another view or order.
func newInvoiceListQuery(w http.ResponseWriter, narrowing invoiceNarrowing, order, cursor string) (invoiceListQuery, bool) {
	sort, ok := resolveInvoiceOrder(order, narrowing)
	if !ok {
		apierr.WriteError(w, msgInvalidInvoiceOrder, http.StatusBadRequest)
		return invoiceListQuery{}, false
	}
	q := invoiceListQuery{narrowing: narrowing, sort: sort, cursorName: cursorOrder(narrowing, order)}
	if cursor != "" {
		after, err := sort.decode(cursor, q.cursorName)
		if err != nil {
			apierr.WriteError(w, msgInvalidInvoiceCursor, http.StatusBadRequest)
			return invoiceListQuery{}, false
		}
		q.after = &after
	}
	return q, true
}

// servePracticeInvoices answers the Practice-wide list for a query either
// entry point has already read and checked.
func servePracticeInvoices(w http.ResponseWriter, r *http.Request, c staffauth.Call, q invoiceListQuery) {
	tx, practiceID := c.Tx, c.PracticeID
	// #1965: one zone and one instant for the whole response, so the
	// rows, the narrowing and the totals cannot disagree about which
	// day it is at the Practice.
	zone, err := practicetimezone.Load(r.Context(), tx, practiceID)
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	days := bookDays{zone: zone, now: clock.Now(r.Context())}

	items, next, err := listPracticeInvoices(r.Context(), tx, practiceID, q, days)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	sentFrom, sentBefore := q.period.Bounds(days.zone)
	totals, err := practiceInvoiceTotals(r.Context(), tx, practiceID, overdue.From(days.now, days.zone), sentFrom, sentBefore, q.doulas)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	matchCount := totals.invoiceCount
	if q.search != "" {
		query, args := practiceInvoiceMatchCountQuery(practiceID, q, days)
		if err := tx.QueryRowContext(r.Context(), query, args...).Scan(&matchCount); err != nil { //nolint:gosec // G701: the only text spliced in is fixed clauses; every value is bound
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
	}

	resp := PracticeInvoicesResponse{
		Items:            items,
		HasMore:          next != nil,
		NextCursor:       next,
		OutstandingCents: totals.outstandingCents,
		OutstandingCount: totals.outstandingCount,
		BilledCents:      totals.billedCents,
		BilledCount:      totals.billedCount,
		InvoiceCount:     totals.invoiceCount,
		MatchCount:       matchCount,
		PaidCents:        totals.paidCents,
		RefundedCents:    totals.refundedCents,
		OverdueCents:     totals.overdueCents,
		OverdueCount:     totals.overdueCount,
		ClientsCanPay:    totals.clientsCanPay,
	}
	apierr.WriteJSON(w, http.StatusOK, resp)
}

// practiceInvoiceColumns and practiceInvoiceJoins are shared by the first-
// page and after-cursor queries, which differ only in the cursor's WHERE
// clause and the LIMIT placeholder position -- the same split
// listInvoicesQuery / listInvoicesAfterQuery uses.
//
// The JOIN runs invoices -> contracts -> engagements -> clients: an
// Invoice hangs off a Contract, and only the Engagement behind that
// Contract knows whose Invoice it is. Joining through a since-voided
// Contract still resolves, so a voided Contract's Invoices keep their
// Client's name here exactly as they keep their place in the per-
// Engagement list (#72).
//
// activePaymentJoin is the per-Engagement list's own (invoice.go): the
// covering Payment's kind is what says whether paid_at holds a typed day
// or Stripe's instant (#1965, invoicePaidOn).
const practiceInvoiceColumns = `SELECT i.id, e.id, cl.id, i.contract_id, cl.given_name, cl.preferred_name, cl.family_name, e.kind,
		CASE WHEN e.kind = 'birth' AND e.pregnancy_ended_on IS NULL THEN to_char(e.due_date, 'YYYY-MM-DD') END,
		i.status, i.amount_cents, i.currency, i.created_at, i.paid_at, i.due_at, i.reference, i.billing_mode, ap.kind, ap.method, ` + refundedCentsColumn + `, ` + paymentProcessingExpr + `, ` + reopenedColumn + practiceInvoiceFrom + `
	` + activePaymentJoin + `
	WHERE i.practice_id = $1`

const practiceInvoiceFrom = `
	FROM invoices i
	JOIN contracts c ON c.id = i.contract_id
	JOIN engagements e ON e.id = c.engagement_id
	JOIN clients cl ON cl.id = e.client_id`

// invoiceNarrowing is which slice of the book a read asks for. The zero
// value is the whole book, so a request that names no narrowing needs no
// special case.
type invoiceNarrowing int

// The narrowings the Practice-wide list offers. Overdue is a narrowing of
// unpaid, not a sibling of it: it repeats the 'open' test and adds the
// due-date comparison, so the two can never disagree about what "still
// owed" means. Owed is the rest of unpaid, the open Invoices overdue is not,
// so Overdue, Owed, Paid and Closed (void or written off) split the book
// with no Invoice in two of them: the Invoices screen reads them one after
// another, so its groups hold across pages.
const (
	narrowAll invoiceNarrowing = iota
	narrowUnpaid
	narrowOverdue
	narrowOwed
	narrowPaid
	narrowClosed
)

// clause is the narrowing's fixed WHERE text. Overdue is overdue.Expr,
// comparing due_at with overdue.From's instant, passed as the query
// parameter cutoffParam names, so the boundary is the start of the
// Practice's own today (#1965) and the comparison stays an instant one on
// the stored column. It leaves out an Invoice with a payment on its way,
// as the row's own DaysOverdue does.
func (n invoiceNarrowing) clause(cutoffParam string) string {
	switch n {
	case narrowUnpaid:
		return ` AND i.status = 'open'`
	case narrowOverdue:
		return ` AND ` + overdue.Expr(cutoffParam)
	case narrowOwed:
		return ` AND i.status = 'open' AND NOT ` + overdue.Expr(cutoffParam)
	case narrowPaid:
		return ` AND i.status = 'paid'`
	case narrowClosed:
		return ` AND i.status IN ('void', 'uncollectible')`
	case narrowAll:
	}
	return ""
}

// needsCutoff is whether the narrowing compares due days with today's start.
func (n invoiceNarrowing) needsCutoff() bool {
	return n == narrowOverdue || n == narrowOwed
}

// narrowingFor reads the two query parameters the list accepts. ?overdue
// wins when both are set, because it is the narrower of the two and a
// caller asking for both means the narrower one.
//
// The instant overdue is judged at is clock.Now(ctx), read once by the
// handler and turned into the start of the Practice's today
// (overdue.From). Before #1965 it was Postgres's now() against due_at
// itself; a due date is a day to a person, and the Practice's day is the
// one that decides. Nothing is stored, nothing is swept, and no webhook
// is involved -- Stripe emits no event when a due date passes, so this
// comparison is still the only thing that can be true at every instant.
func narrowingFor(r *http.Request) invoiceNarrowing {
	query := r.URL.Query()
	switch {
	case isSet(query, "overdue"):
		return narrowOverdue
	case isSet(query, "owed"):
		return narrowOwed
	case isSet(query, "unpaid"):
		return narrowUnpaid
	case isSet(query, "paid"):
		return narrowPaid
	case isSet(query, "closed"):
		return narrowClosed
	default:
		return narrowAll
	}
}

func isSet(query url.Values, name string) bool {
	return query.Get(name) == "true"
}

// narrowingNamed reads the view a POST body names, by the names its cursor
// carries; "" is the whole book.
func narrowingNamed(view string) (invoiceNarrowing, bool) {
	for _, n := range []invoiceNarrowing{narrowAll, narrowUnpaid, narrowOverdue, narrowOwed, narrowPaid, narrowClosed} {
		if view == n.name() {
			return n, true
		}
	}
	return narrowAll, view == ""
}

// searchExpr is the search, bound as $param: the pattern matches anywhere in
// the Invoice's reference ("0012" and "INV-0012" both find INV-0012) or in
// its Client's name, as the Clients list's Name field matches it. A search
// that reads as a sum of money ("750", "$1,000") also finds the Invoices of
// exactly that amount, bound as $amount (0 for none).
func searchExpr(param, amount int) string {
	expr := fmt.Sprintf(` AND (i.reference ILIKE $%d OR `, param) + textmatch.ClientNameExpr("cl", param)
	if amount > 0 {
		expr += fmt.Sprintf(` OR i.amount_cents = $%d`, amount)
	}
	return expr + `)`
}

// listPracticeInvoicesQuery builds one page's query and its arguments. The
// narrowing and the order are fixed clauses from invoiceNarrowing, never
// request text; every value -- the overdue cutoff, the search pattern, the
// cursor and the limit -- is a bound parameter, numbered in the order it is
// added, so no interpolation of a caller's input can reach the SQL.
func listPracticeInvoicesQuery(practiceID string, q invoiceListQuery, days bookDays, limit int) (string, []any) {
	args := []any{practiceID}
	bind := func(v any) int {
		args = append(args, v)
		return len(args)
	}
	query := practiceInvoiceColumns
	if q.narrowing.needsCutoff() {
		query += q.narrowing.clause(fmt.Sprintf("$%d", bind(overdue.From(days.now, days.zone))))
	} else {
		query += q.narrowing.clause("")
	}
	query += q.filterClause(days, bind)
	sort := q.sort.bindZone(days.zone.String(), bind)
	if q.after != nil {
		key, reference, id := bind(q.after.key), bind(q.after.reference), bind(q.after.id)
		query += ` AND ` + sort.after(key, reference, id)
	}
	query += ` ORDER BY ` + sort.orderBy()
	if limit > 0 {
		query += fmt.Sprintf(` LIMIT $%d`, bind(limit))
	}
	return query, args
}

// filterClause is the period, the Doula filter and the search, which a page
// and the match count share.
func (q invoiceListQuery) filterClause(days bookDays, bind func(v any) int) string {
	clause := q.period.Clause("i.created_at", days.zone, func(v any) string { return fmt.Sprintf("$%d", bind(v)) })
	clause += q.doulas.clause("i", func(id string) int { return bind(id) })
	if q.search != "" {
		pattern := bind(textmatch.Contains(q.search))
		amount := 0
		if cents, ok := searchAmountCents(q.search); ok {
			amount = bind(cents)
		}
		clause += searchExpr(pattern, amount)
	}
	return clause
}

func practiceInvoiceMatchCountQuery(practiceID string, q invoiceListQuery, days bookDays) (string, []any) {
	args := []any{practiceID}
	bind := func(v any) int {
		args = append(args, v)
		return len(args)
	}
	return `SELECT count(*)` + practiceInvoiceFrom + "\n\tWHERE i.practice_id = $1" + q.filterClause(days, bind), args
}

// name is the narrowing as its cursor carries it.
func (n invoiceNarrowing) name() string {
	switch n {
	case narrowUnpaid:
		return "unpaid"
	case narrowOverdue:
		return "overdue"
	case narrowOwed:
		return "owed"
	case narrowPaid:
		return "paid"
	case narrowClosed:
		return "closed"
	case narrowAll:
	}
	return "all"
}

// listPracticeInvoices fetches one page of the Practice's Invoices,
// filtered explicitly on practice_id on top of the RLS scoping
// staffauth.Middleware already set up on tx -- the app layer's own
// filter, so a bug in either one alone can't leak rows.
//
// The whole book's default order matches invoices_practice_created_idx
// (00056_invoices_practice_listing_index.sql), so its page is an index
// scan of at most invoicePageSize+1 rows rather than a sort of the
// Practice's whole book; payment due on the open Invoices has its own
// (00177). Sent oldest walks the first index backwards. Neither index
// holds the reference that breaks a tie, so Postgres reads them in key order
// and sorts within the rows that share a key, a handful at a time. The other orders
// -- payment due over the whole book, and amount -- sort the Practice's
// rows: no index backs them, and a 14-doula agency's book is thousands of
// rows, which Postgres sorts in milliseconds. The day paid is the same: it
// is read through the standing Payment in the Practice's zone, so no index
// can hold it.
//
// A search adds no index of its own. A pattern open at both ends cannot use
// a b-tree, so the same index order is walked and each row is tested against
// its reference and its Client's name until a page is full. A search that
// matches fewer than a page reads the Practice's whole book -- a 14-doula
// agency's thousands of rows, already one practice_id's range of the index
// -- which Postgres does in milliseconds. A trigram index on the reference
// and the name would be the next step if a book outgrew that.
//
// The keyed cursor is bound to the view and the order the first page was
// asked under, so a later page has to be asked for under both.
func listPracticeInvoices(ctx context.Context, tx *sql.Tx, practiceID string, q invoiceListQuery, days bookDays) ([]PracticeInvoiceView, *string, error) {
	items, err := readPracticeInvoices(ctx, tx, practiceID, q, days, invoicePageSize+1)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, err
	}
	items, next := q.sort.cut(items, invoicePageSize, q.cursorName)
	if err := setInvoiceDoulas(ctx, tx, practiceID, items); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, err
	}
	page := make([]stampedRow, len(items))
	for i := range items {
		it := &items[i]
		page[i] = it.row(it.EngagementID, it.ID, it.Status, it.ActivePaymentKind, it.RefundedCents)
	}
	if err := setInvoiceStamps(ctx, tx, practiceID, page); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, nil, err
	}
	return items, next, nil
}

// readPracticeInvoices reads the rows q matches in q's order, at most limit
// of them, or every one when limit is 0 (the export, #2871).
func readPracticeInvoices(ctx context.Context, tx *sql.Tx, practiceID string, q invoiceListQuery, days bookDays, limit int) ([]PracticeInvoiceView, error) {
	query, args := listPracticeInvoicesQuery(practiceID, q, days, limit)
	rows, err := tx.QueryContext(ctx, query, args...) //nolint:gosec // G701: the only text spliced in is a column and direction from resolveInvoiceOrder's literals; every value is bound
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return nil, fmt.Errorf("payments: list practice invoices: %w", err)
	}
	defer func() { _ = rows.Close() }()

	items := []PracticeInvoiceView{}
	for rows.Next() {
		var it PracticeInvoiceView
		var givenName string
		var preferredName, familyName sql.NullString
		var paidAt sql.NullTime
		var dueAt time.Time
		var activePaymentKind, activePaymentMethod, dueDate sql.NullString
		if err := rows.Scan(&it.ID, &it.EngagementID, &it.ClientID, &it.ContractID, &givenName, &preferredName, &familyName, &it.EngagementKind, &dueDate,
			&it.Status, &it.AmountCents, &it.Currency, &it.CreatedAt, &paidAt, &dueAt, &it.Reference, &it.BillingMode, &activePaymentKind, &activePaymentMethod, &it.RefundedCents, &it.PaymentProcessing, &it.reopened); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("payments: scan practice invoice row: %w", err)
		}
		it.ClientName = personname.Full(givenName, preferredName.String, familyName.String)
		if dueDate.Valid {
			it.EngagementDueDate = &dueDate.String
		}
		it.PaidOn = invoicePaidOn(paidAt, activePaymentKind.String == paymentKindManual, days.zone)
		it.ActivePaymentKind = ActivePaymentKind(activePaymentKind.String)
		if activePaymentKind.String == paymentKindManual {
			it.ActivePaymentMethod = PaymentMethod(activePaymentMethod.String)
		}
		it.dueAt = dueAt
		it.DueOn = practiceDay(dueAt, days.zone)
		it.RaisedOn = practiceDay(it.CreatedAt, days.zone)
		it.DaysOverdue = overdue.Days(it.Status, it.PaymentProcessing, dueAt, days.now, days.zone)
		items = append(items, it)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("payments: iterate practice invoice rows: %w", err)
	}
	return items, nil
}

// invoiceTotals is the summary the Practice-wide list carries on every
// page: of the whole book, or of the Doula's part of it (#3763).
type invoiceTotals struct {
	outstandingCents int64
	outstandingCount int
	billedCents      int64
	billedCount      int
	invoiceCount     int
	paidCents        int64
	overdueCents     int64
	overdueCount     int
	refundedCents    int64
	clientsCanPay    bool
}

// practiceInvoiceTotalsQuery reads every total in one pass with FILTER
// clauses rather than several queries or a GROUP BY the caller then has
// to re-shape. COALESCE covers the empty book, where SUM is null.
//
// The refunded total (#1009) is a scalar subquery over payments, since
// it is a sum of rows that are not Invoices. It is the whole book's money
// gone back to Clients, as a positive number.
//
// $2 is overdue.From's instant, the start of the Practice's today
// (#1965): the same boundary, and the same overdue.Expr, the
// ?overdue=true narrowing binds.
//
// doulas narrows every figure of Invoices and of Refunds alike, its ids
// bound after $4 (#3763).
func practiceInvoiceTotalsQuery(practiceID string, overdueCutoff time.Time, sentFrom, sentBefore sql.NullTime, doulas invoiceDoulas) (string, []any) {
	args := []any{practiceID, overdueCutoff, sentFrom, sentBefore}
	bind := func(id string) int {
		args = append(args, id)
		return len(args)
	}
	query := `SELECT
		COALESCE(SUM(i.amount_cents) FILTER (WHERE i.status = 'open'), 0),
		COUNT(*) FILTER (WHERE i.status = 'open'),
		COALESCE(SUM(i.amount_cents) FILTER (WHERE i.status IN ('open', 'paid', 'uncollectible')), 0),
		COUNT(*) FILTER (WHERE i.status IN ('open', 'paid', 'uncollectible')),
		COUNT(*),
		COALESCE(SUM(i.amount_cents) FILTER (WHERE i.status = 'paid'), 0),
		COALESCE(SUM(i.amount_cents) FILTER (WHERE ` + overdue.Expr("$2") + `), 0),
		COUNT(*) FILTER (WHERE ` + overdue.Expr("$2") + `),
		(SELECT ` + paymentstanding.RefundedSumExpr + ` FROM payments pt
		   JOIN invoices ri ON ri.id = pt.invoice_id
		  WHERE ri.practice_id = $1 AND ` + paymentstanding.IsRefundExpr + `
		    AND (` + sentInPeriod("ri") + `)` + doulas.clause("ri", bind) + `),
		(SELECT ` + cardpayments.ClientsCanPayExpr + ` FROM practices WHERE id = $1)
	FROM invoices i WHERE i.practice_id = $1 AND (` + sentInPeriod("i") + `)` + doulas.clause("i", bind)
	return query, args
}

// sentInPeriod is the period's test on the Invoice named alias, with the
// period's half-open bounds as $3 and $4, both NULL for no period (#2871).
func sentInPeriod(alias string) string {
	return `($3::timestamptz IS NULL OR (` + alias + `.created_at >= $3 AND ` + alias + `.created_at < $4))`
}

// practiceInvoiceTotals sums the Practice's outstanding and paid money.
// It reads every row rather than a page, which is why it stays an
// aggregate in Postgres instead of a fold over the fetched page: a
// 14-doula agency's book is thousands of rows, and only three numbers
// cross the wire.
func practiceInvoiceTotals(ctx context.Context, tx *sql.Tx, practiceID string, overdueCutoff time.Time, sentFrom, sentBefore sql.NullTime, doulas invoiceDoulas) (invoiceTotals, error) {
	query, args := practiceInvoiceTotalsQuery(practiceID, overdueCutoff, sentFrom, sentBefore, doulas)
	var t invoiceTotals
	if err := tx.QueryRowContext(ctx, query, args...).
		Scan(&t.outstandingCents, &t.outstandingCount, &t.billedCents, &t.billedCount, &t.invoiceCount, &t.paidCents, &t.overdueCents, &t.overdueCount, &t.refundedCents, &t.clientsCanPay); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return invoiceTotals{}, fmt.Errorf("payments: practice invoice totals: %w", err)
	}
	return t, nil
}
