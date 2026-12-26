package client

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/attachmentstate"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/engagementstatus"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/overdue"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/textmatch"
)

// pageSize is the fixed number of Clients returned per page, matching
// message.pageSize's reasoning: a fixed size keeps the query parameter
// surface small.
const pageSize = 30

// ListItem is one row of the Client-shaped Clients list: one row per
// Client, never one per Client+Engagement pair (ADR-0017 -- a Client with
// two Engagements no longer appears twice).
type ListItem struct {
	ClientID string `json:"clientId"`
	// Name is personname.Full (#2111): the list sets every Client side by
	// side, and two who share a first name must read apart. The order is
	// not by name (ListHandler's own comment, #446).
	Name string `json:"name"`
	// GivenName is the given name a preferred one hides from Name. The
	// search matches it, so a result found by it can say so (#4903).
	GivenName string `json:"givenName,omitempty"`
	Email     string `json:"email"`
	HasWork   bool   `json:"hasWork"`

	// Standing is live or erased: a tombstone is never listed.
	Standing clientstanding.Standing `json:"standing"`

	// PortalInviteStatus is her portal access (portalinvite.State, from
	// portalinvite.Derive): nil when the Client was never invited.
	// PortalInviteDelivery is what the latest send of a live invitation
	// did (portal_invite_outbox.status), present only while
	// PortalInviteStatus is "invited" -- the two are separate fields
	// because they are two tables' vocabularies.
	PortalInviteStatus   *portalinvite.State    `json:"portalInviteStatus,omitempty"`
	PortalInviteDelivery *portalinvite.Delivery `json:"portalInviteDelivery,omitempty"`

	// EmailSuppressed is whether this Client's address currently sits on
	// email_suppressions with no cleared_at (#785, ADR-0029). It is what
	// separates "the invite failed, send another" from "the invite failed
	// and every further send to this address is refused before Mailgun is
	// asked" -- the outbox status alone cannot tell those apart, because
	// the same 'bounced'/'dead_lettered' value survives a Staff member
	// clearing the suppression on **Blocked email addresses** (#744).
	// Without it the list instructs Staff to re-invite an address whose
	// re-invite is guaranteed to dead-letter.
	EmailSuppressed bool `json:"emailSuppressed"`

	// PendingRequestKinds is the kind ('birth', 'postpartum') of each of
	// this Client's pending Engagement Requests -- empty when she has
	// none. Can hold both at once: engagement_requests_one_pending is
	// keyed on (client_id, kind), so a Client can have a pending Request
	// of each kind at the same time (ADR-0017). This is what makes a
	// pending Request visible on the list row (#499) without a second
	// round trip to her detail history.
	PendingRequestKinds []engagementkind.Kind `json:"pendingRequestKinds,omitempty"`

	// OpenEngagements is one line per open (non-`completed`) Engagement
	// this Client holds -- #264 (RA-G6): "what needs me today" without
	// opening each Engagement in turn. A Client can hold more than one
	// concurrent open Engagement (ADR-0017), so this is a list, never a
	// single flattened value. Empty/absent for a Client with none (every
	// Engagement completed, or only a pending Request -- already covered
	// by PendingRequestKinds above).
	OpenEngagements []OpenEngagement `json:"openEngagements,omitempty"`

	// OwedCents and OwedInvoiceCount (#2874) are what this Client owes in
	// all: the sum and the number of her open Invoices with no payment on its
	// way, across every Engagement, ended ones included. "Most owed first" orders by the sum.
	// Both are 0 for a Client who owes nothing and absent for a contractor
	// Doula, who is never told money (ADR-0008).
	OwedCents        *int64 `json:"owedCents,omitempty"`
	OwedInvoiceCount *int   `json:"owedInvoiceCount,omitempty"`
	// OverdueCents is the late part of OwedCents, which the card shows beside
	// OldestOverdueDays (#4600). 0 when none is late, absent for a contractor.
	OverdueCents *int64 `json:"overdueCents,omitempty"`

	// OldestOverdueDays is how many whole Practice days late the oldest of
	// those Invoices is (overdue.Days), 0 when none is late, absent for a
	// contractor Doula. "Most overdue first" orders by the same Invoice's due
	// instant, so the count says what the order ranked by.
	OldestOverdueDays *int `json:"oldestOverdueDays,omitempty"`

	// CareGroup is where this Client's care stands, which the list is ordered
	// by (dueSortJoin): the page draws one heading for each run of rows that
	// share it. See careGroupOf for the five values.
	CareGroup CareGroup `json:"careGroup"`

	// Attention is the one thing most needing someone on this Client, or empty
	// (list_card.go): "gap", "no-doula", "reply", "request", "overdue" or
	// "unsigned". "overdue" is money, so a contractor Doula is never given it.
	Attention Attention `json:"attention,omitempty"`

	// NextVisitAt is the soonest Visit still to come on any of her open
	// Engagements the reader may open, absent when none is booked.
	NextVisitAt *time.Time `json:"nextVisitAt,omitzero"`

	// sortAt is this Client's place in the list's order, encoded as one time
	// by dueSortJoin. It is the cursor's time.
	sortAt time.Time
	// sortName and owedCents are the keys the name and owed orders compare
	// (list_order.go): the lower-cased name, and the amount the row's Money
	// lines show as owed, 0 unless the owed order was asked for.
	sortName  string
	owedCents int64
	// overdueAt is the overdue order's key (overdueJoinTemplate), noOverdueAt
	// unless that order was asked for.
	overdueAt time.Time
}

// OpenEngagement is one rollup line of ListItem.OpenEngagements.
// ContractStatus and DoulaNames are nil when no Contract has been created
// yet, or no Doula holds an open, granted attachment on this Engagement,
// respectively -- the frontend renders DoulaNames' absence as "No Doula
// yet", so an unset Doula never reads as a blank cell.
//
// InvoiceStatus/InvoiceAmountCents and FeeCents are populated in SQL
// regardless of who is asking, then shaped away entirely (never merely
// blanked) by shapeOpenEngagement for a Reader ADR-0008 bars from them --
// a "fetch full, shape by role" split: Go, not SQL, is where the role
// check is easiest to see and to test.
type OpenEngagement struct {
	EngagementID string `json:"engagementId"`
	// Kind is 'birth' or 'postpartum'. A Client can hold one open
	// Engagement of each kind at once (ADR-0017), so the kind is what
	// names a rollup line and its link to the Engagement (#1511).
	Kind             engagementkind.Kind     `json:"kind"`
	EngagementStatus engagementstatus.Status `json:"engagementStatus"`
	// DueDate is the Engagement's due date as YYYY-MM-DD, absent when none
	// is on file. It is not money, so no role is barred from it.
	DueDate *string `json:"dueDate,omitempty"`
	// BirthOutcome ('live_birth', 'loss' or 'unknown', migration 00093) and
	// PregnancyEndedOn (YYYY-MM-DD) are what the Engagement records of how
	// the pregnancy ended, each absent until recorded. Not money, so no role
	// is barred from them.
	BirthOutcome     *string `json:"birthOutcome,omitempty"`
	PregnancyEndedOn *string `json:"pregnancyEndedOn,omitempty"`
	ContractStatus   *string `json:"contractStatus,omitempty"`
	// DoulaNames is a list so a comma inside one name never splits it.
	DoulaNames []string `json:"doulaNames,omitempty"`
	// DoulaIDs are the Staff ids beside DoulaNames, in the same order.
	DoulaIDs []string `json:"doulaIds,omitempty"`

	// InvoiceStatus/InvoiceAmountCents: Owner, Admin, and an employed
	// Doula (ADR-0008 as amended by #282). Never set for a contractor
	// Doula, even when she is attached to this exact Engagement -- she
	// gets only her own fee, never the Practice's Invoice.
	//
	// #741, #4323: an Engagement can hold several Invoices (a deposit, then
	// a balance), on its current Contract and on voided ones, so these two
	// fields report the owed one due first when there is any -- "is anything
	// outstanding", per docs/journeys/practice-owner.md's RA-G7 -- then an
	// open one whose payment is on its way, and only then the current
	// Contract's newest of any other status.
	InvoiceStatus      *string `json:"invoiceStatus,omitempty"`
	InvoiceAmountCents *int64  `json:"invoiceAmountCents,omitempty"`
	// DaysOverdue (#2130) is how many whole Practice days the Invoice
	// InvoiceStatus names is past its due day, and 0 when it is not late
	// or not open: counted by overdue.Days at the request's one instant,
	// the same rule and the same count every other Staff read of an
	// Invoice carries (#2122, ADR-0038), so one Invoice reads Overdue on
	// this list exactly when it does on its Engagement and on the
	// Invoices list. Set beside InvoiceStatus and gated with it.
	DaysOverdue *int `json:"daysOverdue,omitempty"`
	// PaymentProcessing (#2225) is whether a payment on the Invoice
	// InvoiceStatus names is on its way -- a bank debit, for days -- by
	// the rule every Staff read of an Invoice uses (payments'
	// paymentProcessingExpr). Set beside InvoiceStatus and gated with it.
	PaymentProcessing *bool `json:"paymentProcessing,omitempty"`
	// RefundedCents (#2849) is how much of the Invoice InvoiceStatus names
	// has gone back to the Client, the figure the Invoices list's row
	// carries, so a paid line says it was paid and how much went back.
	// Set beside InvoiceStatus and gated with it.
	RefundedCents *int64 `json:"refundedCents,omitempty"`

	// FeeCents is the Reader's own agreed fee (ADR-0008's
	// engagement_attachments.fee_amount_cents), set only when the Reader
	// is a contractor Doula holding an open, granted attachment on this
	// Engagement -- never another Doula's fee, and never set at all for
	// an employee Doula.
	FeeCents *int64 `json:"feeCents,omitempty"`
}

// ListResponse is the standard cursor-pagination envelope from
// docs/api-design.md section 4.
type ListResponse struct {
	Items      []ListItem `json:"items"`
	NextCursor *string    `json:"nextCursor,omitempty"`
	HasMore    bool       `json:"hasMore"`
	// ClientCount (#2867) is every Client the same narrowing matches, for a
	// reader narrowed to her own attachments only hers. Only the first page
	// carries it; a request with a cursor omits it.
	ClientCount *int `json:"clientCount,omitempty"`
	// CareCounts is that narrowing in every care group, the ones Care leaves
	// out included, so a reader looking at one is told what the others hold.
	// Carried as ClientCount is.
	CareCounts *CareCounts `json:"careCounts,omitzero"`
}

// ListHandler lists Clients at the current Practice, Client-shaped,
// cursor-paginated. Default filter is "Clients with work" -- a Client
// with at least one Engagement, or a pending Engagement Request -- per
// ADR-0017; ?all=true returns everyone. A row already merged into
// another (ADR-0017's amendment tombstone) never appears, under either
// filter. An ambient contractor Doula's list is
// narrowed to Clients she holds an open, granted attachment to (through
// any of their Engagements) regardless of the filter, the same ADR-0008
// carve-out Reader.CanAccessClient enforces -- an owner-contractor
// (ADR-0017's "solo Practice") holds the owner role's ambient reach
// instead, so her list is never narrowed. ?mine=true narrows any reader's
// list the same way, to the Clients she herself is attached to, and those
// she has a Request waiting for (#2624, #3157): a
// choice about her own view that grants nothing, since every row it can
// return the unnarrowed list already returns. Must be mounted behind
// staffauth.Middleware.
//
// Ordering is ?order= (#2869). The empty order is one key per Client from her
// open Engagements, then id: births not yet ended by due date ascending (a
// birth past its due date first, then the soonest), then ended pregnancies by
// the day they ended, most recent first, then Clients with neither.
// dueSortJoin holds the encoding. "name" and "name-desc" order by her name,
// and "owed" by what her Money lines show as owed, most first, then the
// default key (list_order.go). A cursor's tuple has to be the sort key
// (#446), so pagecursor.Keyed carries it, bound to the order it was minted
// for. An unknown order is a 400, and so is "owed" from a contractor Doula,
// who sees no money. Every order's cursor holds a Client's name or due date,
// so this GET answers the first page only and refuses a cursor (#4011).
func ListHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		query := r.URL.Query()
		// The name is a Client's, and a URL is logged (#1829): it travels in
		// ListByNameHandler's body only, so a GET that carries one is refused
		// rather than ignored, which would answer with the unfiltered list.
		if query.Has("q") {
			apierr.WriteError(w, "Send the name in a POST to /clients/list, not in the address.", http.StatusBadRequest)
			return
		}
		if pagecursor.RefuseInURL(w, r, "/clients/list") {
			return
		}
		serveList(w, r, c, ListRequest{
			All:      queryFlag(r, "all"),
			Mine:     queryFlag(r, "mine"),
			Owes:     queryFlag(r, "owes"),
			Unsigned: queryFlag(r, "unsigned"),
			Live:     queryFlag(r, "live"),
			Care:     query.Get("care"),
			Doula:    query.Get("doula"),
			Due:      query.Get("due"),
			DueFrom:  query.Get("dueFrom"),
			DueTo:    query.Get("dueTo"),
			Order:    query.Get("order"),
		})
	})
}

// ListRequest is the body of the Clients list read sent as a POST (#1829):
// the same filters ListHandler reads from its query string, plus the two it
// refuses there, a name and a cursor.
type ListRequest struct {
	All  bool `json:"all"`
	Mine bool `json:"mine"`
	Owes bool `json:"owes"`
	// Unsigned is "Contract unsigned" (unsignedExpr).
	Unsigned bool `json:"unsigned"`
	// Live leaves out an erased Client, whose record admits no new Doula, Visit
	// or other clientstanding.Act: for a screen that picks a Client to act on.
	Live bool `json:"live"`
	// Care is "inCare", "notYet" or "past", the three parts of everyone
	// (scopeExpr), or "" for Clients in care or with a Request waiting, which
	// All widens to everyone.
	Care string `json:"care"`
	// Doula is the Staff ids to narrow to, joined by commas: a Client is in
	// when any one of them holds her care.
	Doula   string `json:"doula"`
	Name    string `json:"name"`
	Due     string `json:"due"`
	DueFrom string `json:"dueFrom"`
	DueTo   string `json:"dueTo"`
	Order   string `json:"order"`
	Cursor  string `json:"cursor"`
}

// ListByNameHandler is ListHandler with its filters in a request body, so a
// Client's name never reaches a URL, a request log or a Referer (#1829).
// It runs the same query with the same filters, cursor, order and role
// narrowing, and writes nothing. Must be mounted behind staffauth.Middleware.
func ListByNameHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		req, ok := decodeListRequest(w, r)
		if !ok {
			return
		}
		serveList(w, r, c, req)
	})
}

// decodeListRequest reads and checks the body of a Clients list POST: its
// Doula and its name, which the list and the export both take.
func decodeListRequest(w http.ResponseWriter, r *http.Request) (ListRequest, bool) {
	var req ListRequest
	if !apierr.DecodeJSON(w, r, &req) {
		return req, false
	}
	text, ok := nameParam(w, req.Name)
	if !ok {
		return req, false
	}
	req.Name = text
	return req, true
}

// filtersFor reads the filters of a Clients list request the way every
// reader of the list does, answering a 400 or 403 for one the reader may
// not ask. The export asks the same questions of the same body.
func filtersFor(w http.ResponseWriter, c staffauth.Call, req ListRequest) (listFilters, bool) {
	if !isKnownOrder(req.Order) {
		apierr.WriteError(w, msgInvalidOrder, http.StatusBadRequest)
		return listFilters{}, false
	}
	if (req.Order == orderOwed || req.Order == orderOverdue) && c.Reader.IsAmbientContractor() {
		apierr.WriteError(w, msgOwedOrderContractor, http.StatusBadRequest)
		return listFilters{}, false
	}
	if req.Owes && c.Reader.IsAmbientContractor() {
		apierr.WriteError(w, "You contract for this Practice, so you can't filter Clients by what they owe. Money is the Practice's to see.", http.StatusForbidden)
		return listFilters{}, false
	}
	due, ok := dueParams(w, req.Due, req.DueFrom, req.DueTo)
	if !ok {
		return listFilters{}, false
	}
	if !isKnownCare(req.Care) {
		apierr.WriteError(w, msgInvalidCare, http.StatusBadRequest)
		return listFilters{}, false
	}
	doulas, ok := DoulasParam(w, req.Doula)
	if !ok {
		return listFilters{}, false
	}
	return listFilters{
		due:      due,
		doulas:   doulas,
		name:     req.Name,
		scope:    scopeFor(req),
		live:     req.Live,
		owes:     req.Owes,
		unsigned: req.Unsigned,
		finished: scopeFor(req) != scopeCurrent && !c.Reader.IsAmbientContractor(),
	}, true
}

// listZone is the Practice's zone, and for a reader who is shown Invoices it
// sets filters' overdue cutoff from it at the request's instant: the one read
// both the list and its export count lateness by.
func listZone(ctx context.Context, c staffauth.Call, filters *listFilters) (*time.Location, error) {
	filters.now = clock.Now(ctx)
	zone, err := practicetimezone.Load(ctx, c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure or a stored zone that will not load, not exercised by unit tests
		return nil, fmt.Errorf("client: load practice timezone: %w", err)
	}
	if c.Reader.IsAmbientContractor() {
		filters.attachedStaff = c.StaffID
	} else {
		filters.overdueFrom = overdue.From(filters.now, zone)
	}
	if !c.Reader.IsOwnerOrAdmin() {
		filters.repliesStaff = c.StaffID
	}
	return zone, nil
}

// serveList answers the Clients list for filters already read and checked
// by either entry point.
func serveList(w http.ResponseWriter, r *http.Request, c staffauth.Call, req ListRequest) {
	filters, ok := filtersFor(w, c, req)
	if !ok {
		return
	}
	zone, err := listZone(r.Context(), c, &filters)
	if err != nil {
		// coverage:ignore reason: DB query failure or a stored zone that will not load, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	var after *listAfter
	if req.Cursor != "" {
		cur, err := decodeListCursor(req.Order)(req.Cursor)
		if err != nil {
			apierr.WriteError(w, msgInvalidCursor, http.StatusBadRequest)
			return
		}
		after = &cur
	}

	var list []ListItem
	attached := c.Reader.IsAmbientContractor() || req.Mine
	if attached {
		list, err = listAttachedClients(r.Context(), c.Tx, c.PracticeID, c.StaffID, filters, req.Order, after)
	} else {
		list, err = listClients(r.Context(), c.Tx, c.PracticeID, filters, req.Order, after)
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	list, hasMore := pagecursor.Trim(list, pageSize)
	var next *string
	if hasMore {
		last := list[len(list)-1]
		cursor := pagecursor.EncodeKeyed(req.Order, last.cursorKeys(req.Order), last.ClientID)
		next = &cursor
	}

	if err := attachOpenEngagements(r.Context(), c.Tx, c.PracticeID, list, c.Reader, c.StaffID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	if err := attachOwedTotals(r.Context(), c.Tx, list, c.Reader, zone); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	groupOf, err := careGrouper(r.Context(), c.Tx, c.PracticeID, filters.now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	if err := attachCardFacts(r.Context(), c.Tx, list, filters, groupOf); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}

	resp := ListResponse{Items: list, HasMore: hasMore, NextCursor: next}
	if after == nil {
		count, byCare, err := countListedClients(r.Context(), c.Tx, c.PracticeID, c.StaffID, attached, filters, groupOf)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		resp.ClientCount, resp.CareCounts = &count, &byCare
	}
	apierr.WriteJSON(w, http.StatusOK, resp)
}

// dueSortJoin is shared by both list queries: due.sort_at is the Client's
// place in the list as one UTC-midnight timestamp, the cursor's time, so the
// composite order fits pagecursor.Cursor's (time, id). Each open Engagement
// gets a key and the Client takes her smallest, so the keys run in the order
// of careGroupOf's groups and a page boundary never splits one:
//
//  1. Birth not yet ended, with a due date: the due date itself, so a birth
//     past its due date sorts first, then the soonest.
//  2. Birth not yet ended, no due date: 4000-01-01, after every dated birth.
//  3. Pregnancy ended (a pregnancy_ended_on, whatever the due date):
//     5000-01-01 plus the days from that day to the anchor 3000-01-01. A more
//     recent end is fewer days from the anchor, so the newest birth sorts
//     first, and every such key lands after every key above.
//  4. Any other open Engagement (postpartum care, an outcome with no day):
//     9000-01-01.
//  5. No open Engagement: 9997-01-01 for a pending Request, 9998-01-01 for a
//     Client with no work yet, 9999-12-31 for ended care.
//
// min() takes the smallest of a Client's open lines, so a Client with a birth
// ahead and postpartum care sits among the births. The aggregate always yields
// one row, so the join never drops a Client.
const dueSortJoin = `
	LEFT JOIN LATERAL (
	    SELECT (COALESCE(min(CASE
	        WHEN de.pregnancy_ended_on IS NOT NULL THEN DATE '5000-01-01' + (DATE '3000-01-01' - de.pregnancy_ended_on)
	        WHEN de.birth_outcome IS NOT NULL THEN DATE '9000-01-01'
	        WHEN de.kind = 'birth' AND de.due_date IS NOT NULL THEN de.due_date
	        WHEN de.kind = 'birth' THEN DATE '4000-01-01'
	        ELSE DATE '9000-01-01'
	    END), CASE
	        WHEN ` + pendingRequestExpr + ` THEN DATE '9997-01-01'
	        WHEN ` + hasWorkExpr + ` THEN DATE '9999-12-31'
	        ELSE DATE '9998-01-01'
	    END))::timestamp AT TIME ZONE 'UTC' AS sort_at
	    FROM engagements de WHERE de.client_id = c.id AND de.status <> 'completed'
	) due ON true`

// pendingRequestExpr is whether a Client holds a pending Engagement Request.
const pendingRequestExpr = `EXISTS (SELECT 1 FROM engagement_requests r WHERE r.client_id = c.id AND r.state = 'pending')`

// hasWorkExpr is shared by both list queries below: a Client "has work"
// when she has at least one Engagement (any status) or a pending
// Engagement Request.
const hasWorkExpr = `(
	EXISTS (SELECT 1 FROM engagements e WHERE e.client_id = c.id)
	OR ` + pendingRequestExpr + `
)`

// emailSuppressedExpr is shared by both list queries: whether this
// Client's address is suppressed right now (#785). Compared lower-cased
// against a column 00068 already stores lower-cased, the same comparison
// mailsuppress.Sender makes at send time -- the list must agree with the
// guard that will actually refuse the next invite. A Client with no
// address on file compares against ” and is never suppressed.
const emailSuppressedExpr = `EXISTS (
	SELECT 1 FROM email_suppressions s
	WHERE s.address = lower(COALESCE(c.email, '')) AND s.cleared_at IS NULL
)`

// pendingRequestKindsExpr is also shared: the comma-joined kind of each of
// a Client's pending Requests, NULL when she has none. Postgres can serve
// this off engagement_requests_one_pending (client_id, kind) WHERE state =
// 'pending' -- the same partial index the ADR-0017 migration already
// carries for the one-pending-per-kind rule -- so this costs no new
// migration to stay quick against a fourteen-doula Practice's data.
const pendingRequestKindsExpr = `(
	SELECT string_agg(r.kind::text, ',' ORDER BY r.kind)
	FROM engagement_requests r WHERE r.client_id = c.id AND r.state = 'pending'
)`

// owesExpr is ?owes=true: the Client owes at least one Invoice by the
// definition the card's total is summed from (owedInvoicesFrom). It is a count
// and not an EXISTS for attentionExprs' reason.
const owesExpr = `(SELECT count(*) ` + owedInvoicesFrom + `
	WHERE ge.client_id = c.id AND ` + owedInvoicesWhere + `) > 0`

// unsignedExpr is ?unsigned=true: an open Engagement whose Contract nobody has
// signed. One drafted or sent counts from the start, as the card's flag does
// (attentionExprs); one with no Contract, or only a voided one, counts once it
// is past Intake, before which none is expected.
const unsignedExpr = `EXISTS (
	SELECT 1 FROM engagements ue
	WHERE ue.client_id = c.id AND ue.status <> 'completed'
	  AND (EXISTS (SELECT 1 FROM contracts uc WHERE uc.engagement_id = ue.id AND uc.status IN ('draft', 'sent'))
	       OR (ue.status <> 'intake'
	           AND NOT EXISTS (SELECT 1 FROM contracts sc WHERE sc.engagement_id = ue.id AND sc.status = 'signed')))
)`

// maxNameQueryRunes bounds ?q: a name a person looks for is short, and the
// bound keeps the pattern the database matches against short too.
const maxNameQueryRunes = 100

// listFilters is what the Clients list's address narrows it by.
type listFilters struct {
	// scope is which of the Clients the list holds (scopeFor, scopeExpr).
	scope    string
	live     bool
	owes     bool
	unsigned bool
	// finished counts a past Client as the Doula's who was on the care when
	// it ended (heldBy): every scope but current, for a reader who keeps such
	// Clients. A contractor's reach ends with the care (ADR-0008).
	finished bool
	// now is the request's one instant, and attachedStaff the Staff id an
	// ambient contractor's reads are narrowed to, "" for everyone else:
	// what the card's facts (list_card.go) are counted by.
	now           time.Time
	attachedStaff string
	// repliesStaff is the Staff id whose own Engagements alone count for a
	// Message to answer, "" for an Owner or an Admin, who count every one.
	repliesStaff string
	// doulas is the Staff ids from ?doula, nil for none: Clients one of
	// them holds the care of (doulaExpr). It is
	// not money, so every reader may use it; for an ambient contractor it
	// only narrows the list she already has.
	doulas []string
	// name is ?q, trimmed, "" for none.
	name string
	// due is ?due or ?dueFrom and ?dueTo: Clients with an open Engagement
	// due in the range.
	due dueRange
	// overdueFrom is overdue.From at the request's instant, the cutoff the
	// overdue order's join binds. Set only when that order is asked for.
	overdueFrom time.Time
}

// DoulasParam reads the doula filter, Staff ids joined by commas and nil for
// none, writing a 400 and returning false when one is not a uuid. The length
// check keeps uuid.Parse's looser spellings (braces, urn:uuid:) out, so one
// id has one address.
func DoulasParam(w http.ResponseWriter, raw string) ([]string, bool) {
	if raw == "" {
		return nil, true
	}
	ids := strings.Split(strings.ToLower(raw), ",")
	for _, id := range ids {
		if _, err := uuid.Parse(id); err != nil || len(id) != 36 {
			apierr.WriteError(w, "Choose a Doula from the list.", http.StatusBadRequest)
			return nil, false
		}
	}
	return ids, true
}

// nameParam trims the name filter, writing a 400 and returning false past
// maxNameQueryRunes.
func nameParam(w http.ResponseWriter, raw string) (string, bool) {
	text := strings.TrimSpace(raw)
	if utf8.RuneCountInString(text) > maxNameQueryRunes {
		apierr.WriteError(w, "Use 100 characters or fewer for the name.", http.StatusBadRequest)
		return "", false
	}
	return text, true
}

// nameMatchExpr is the name filter: the pattern, bound as $param, matches
// her name the way textmatch.ClientNameExpr reads it, or "" for none.
func nameMatchExpr(param int) string {
	return fmt.Sprintf(`($%d::text = '' OR `, param) + textmatch.ClientNameExpr("c", param) + `)`
}

// doulaExpr is ?doula, bound as $%[1]d: an open Engagement of hers with an
// open, granted attachment for one of those Staff members, or, with finished,
// past care one of them was on when it ended. Aliased apart from both list
// queries' own.
func (f listFilters) doulaExpr(n int) string {
	held := `(de.status <> 'completed' AND da.state = 'granted')`
	if f.finished {
		held = `(` + held + ` OR ` + finishedExpr("da") + `)`
	}
	return fmt.Sprintf(`($%[1]d::uuid[] IS NULL OR EXISTS (
	SELECT 1 FROM engagements de
	JOIN engagement_attachments da ON da.engagement_id = de.id
	WHERE de.client_id = c.id AND da.staff_id = ANY($%[1]d::uuid[]) AND %[2]s
))`, n, held)
}

// finishedExpr is whether the attachment at alias was ended by completing the
// care of a Client who has no open care now. Whoever is on a Client's open
// care holds it, so one who only finished an earlier birth does not.
func finishedExpr(alias string) string {
	return `(` + alias + `.ended_reason = '` + string(attachmentstate.EngagementCompleted) + `' AND NOT ` + openCareExpr + `)`
}

// narrowing is the ?doula, ?q and due conditions as SQL, with their four bind
// arguments numbered from first, to be ANDed into either list query.
func (f listFilters) narrowing(first int) (string, []any) {
	args := append([]any{f.doulas, textmatch.Contains(f.name)}, f.due.args()...)
	return f.doulaExpr(first) + " AND " + nameMatchExpr(first+1) + " AND " + dueNarrowing(first+2), args
}

// standings is the standings the list admits, as a condition on c.
func (f listFilters) standings() string {
	if f.live {
		return `c.standing = 'live'`
	}
	return `c.standing IN ('live', 'erased')`
}

// queryFlag is whether the address carries name=true.
func queryFlag(r *http.Request, name string) bool {
	return r.URL.Query().Get(name) == "true"
}

// listClients is the ambient-reach query -- Owner, Admin, or employee
// Doula -- filtered by practiceID explicitly, on top of the RLS scoping
// staffauth.Middleware already set up on tx.
func listClients(ctx context.Context, tx *sql.Tx, practiceID string, filters listFilters, order string, after *listAfter) ([]ListItem, error) {
	if err := DisableJIT(ctx, tx); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, err
	}
	query, args := listClientsQuery(practiceID, filters, order, after)
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: list clients: %w", err)
	}
	defer func() { _ = rows.Close() }()
	return scanListItems(ctx, rows)
}

// DisableJIT turns JIT compilation off for the rest of tx. The list sorts every
// Client by a computed due date, so its plan's estimated cost passes
// jit_above_cost (100,000) at about 1,200 Clients and jit_optimize_above_cost
// (500,000) with the ?doula narrowing at 5,000: measured 2026-11-08
// (TestListQueryPlanAtScale, list_perf_test.go), JIT then compiled 463
// functions for 3.2 s of a query that runs in tens of ms without it. The cost
// is inflated by the row-level security checks on every Client, not by the work.
func DisableJIT(ctx context.Context, tx *sql.Tx) error {
	if _, err := tx.ExecContext(ctx, `SELECT set_config('jit', 'off', true)`); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("client: disable jit: %w", err)
	}
	return nil
}

// listClientsQuery is listClients' SQL and its bind arguments, apart from
// the read so list_perf_test.go prices the very statement the handler runs.
//
// Measured with EXPLAIN (ANALYZE, BUFFERS) as app_runtime under the Practice's
// RLS (2026-11-08), one page of thirty at 5,000 Clients, each with one active
// Engagement due on one of 300 days and one in fourteen attached to the
// narrowed Doula (TestListQueryPlanAtScale): a Seq Scan on clients, which
// cannot be avoided because the order is a computed per-Client key, with the
// due-date lateral an Index Scan on engagements_client_idx once per Client
// (5,000 loops), then a top-N Sort. Total cost 412,938 for the default view and
// 579,743 with ?doula, both far over jit_above_cost, and the estimate is the
// RLS check on every Client, not the work. With JIT on (before DisableJIT) that
// cost 189.8 ms to run and 3,233 ms with ?doula (463 functions compiled). With
// JIT off, execution and planning: default first page 43.4 ms and 10.8 ms;
// a later page 32.2 ms and 2.3 ms; ?doula 16.8 ms and 11.2 ms; ?q 15.0 ms and
// 3.0 ms; ?doula with ?q, ?owes and ?noContract 21.4 ms and 39.2 ms. Every case
// is under the tens of ms an index would be added for, and an index cannot
// shorten the Seq Scan or the 5,000 probes, so no migration was added.
// Re-run 2026-11-08 after the order became three groups (a CASE in the
// lateral's min(), dueSortJoin): the same nodes, the same Index Scan once per
// Client, total cost 412,838 for the default later page, and the default
// first page in the same tens of ms, so the figures above stand.
// #2869 added the name orders (the same Seq Scan and top-N Sort, 42.1 ms first
// page and 14.5 ms a later page) and the owed order, which joins owedJoin: two
// more Index Scans per Client (5,000 loops each, the Contract and the Invoice),
// then the same Sort; 111.0 ms first page, 92.6 ms a later page, 16.9 ms with
// ?doula (re-run 2026-11-13 in WSL, 5,000 Clients each with a signed Contract
// and an open Invoice, DisableJIT on), all under the 500 ms ceiling, so no
// index and no migration.
// #3509 made the care group the order's key (dueSortJoin's two extra CASE
// arms and a COALESCE over two EXISTS) and added the scope, "Needs you" and
// "Past" (re-run 2026-12-16 in WSL, same 5,000 Clients): default first page
// 60.8 ms, later page 54.4 ms, ?care=past by name 18.2 ms, ?needs=true 167.7 ms
// and 45.7 ms with ?doula. The Needs you test is once per Client over
// correlated scalar subqueries (attentionFor says why it is not an EXISTS).
// #3613 made owing and lacking a Contract narrow the chosen scope and added
// the "no work yet" scope (re-run 2026-12-16 in WSL, same 5,000 Clients, policy
// functions of migrations 00266 and 00267 in place): ?owes=true first page
// 85.1 ms, ?care=past with ?owes=true 12.5 ms, ?care=nowork 12.2 ms, the same
// nodes as the default view plus the existing owesExpr probes; no index.
// Re-run 2026-11-14 (#2891): with the Contract a plain join the owed and
// overdue first pages took 89.5 s and 106.5 s, the planner estimating one
// Contract under the RLS check and scanning contracts_engagement_id_active_key
// unkeyed 5,000 times; with the Contract a LATERAL the planner cannot flatten
// (owedInvoicesFrom) they take 138.7 ms and 130.4 ms (later pages 134.0 ms and
// 128.8 ms). Re-run 2026-12-23 (#4323), voided Contracts counted and one Client
// in ten holding one: owed 80.8 ms, overdue 78.8 ms, ?owes=true 79.1 ms.
// Re-run 2026-12-26, when ?care= became inCare, notYet and past, ?noContract
// widened into ?unsigned, and ?needs was removed: everyone 36.0 ms, notYet
// 11.6 ms, past 11.7 ms, inCare with ?unsigned 54.2 ms. countListedQuery, once
// beside a first page: 36.5 ms, 80.3 ms with ?owes, 62.3 ms with ?unsigned,
// 20.4 ms for one Doula's. No index and no migration.
func listClientsQuery(practiceID string, filters listFilters, order string, after *listAfter) (string, []any) {
	from, args := clientsFromWhere(practiceID, filters, order)
	//nolint:gosec // from is built from this file's own constants and a numeric placeholder index; every value rides args as a bind parameter
	query := `SELECT c.id, c.given_name, c.preferred_name, c.family_name, COALESCE(c.email, ''), ` + hasWorkExpr + `, c.standing::text,
		        ` + portalinvite.HerAccessColumns + `, ` + emailSuppressedExpr + `, ` + pendingRequestKindsExpr + `, due.sort_at,
		        ` + NameKeyExpr + `, ` + owedColumn(order) + `, ` + overdueColumn(order) + `
		 ` + from
	return withListPage(query, args, "AND", order, after, ambientKeys)
}

// owedColumn is the select-list value of the owed key: the joined sum when
// the owed order is asked for, and 0 when no join was made.
func owedColumn(order string) string {
	if order == orderOwed {
		return "owed.owed_cents"
	}
	return "0::bigint"
}

// overdueColumn is the select-list value of the overdue key: the joined
// instant when the overdue order is asked for, noOverdueAt when no join was made.
func overdueColumn(order string) string {
	if order == orderOverdue {
		return "late.overdue_at"
	}
	return noOverdueAt
}

// joinFor is the join the order's key needs, if any, after dueSortJoin, and the
// bind argument it adds at placeholder index next.
func joinFor(order string, filters listFilters, next int) (string, []any) {
	switch order {
	case orderOwed:
		return owedJoin, nil
	case orderOverdue:
		return fmt.Sprintf(overdueJoinTemplate, next), []any{filters.overdueFrom}
	}
	return "", nil
}

// clientsFromWhere is the rows the ambient-reach list holds, from FROM on,
// with its bind arguments from $1. The page and the count (#2867) both read
// it, so the total is of the rows and never of a looser set. The count asks
// for no order, so it carries no join an order's key needs.
func clientsFromWhere(practiceID string, filters listFilters, order string) (string, []any) {
	narrow, narrowArgs := filters.narrowing(5)
	join, joinArgs := joinFor(order, filters, 5+len(narrowArgs))
	//nolint:gosec // narrow is built from this file's own constants and a numeric placeholder index; every value rides args as a bind parameter
	from := `FROM clients c` + portalinvite.HerAccessJoin + dueSortJoin + join + `
		 WHERE c.practice_id = $1 AND ` + filters.standings() + ` AND ` + scopeExpr(2) + `
		   AND (NOT $3 OR ` + owesExpr + `) AND (NOT $4 OR ` + unsignedExpr + `)
		   AND ` + narrow
	return from, slices.Concat([]any{practiceID, filters.scope, filters.owes, filters.unsigned}, narrowArgs, joinArgs)
}

// attachedClientsFromWhere is clientsFromWhere narrowed to Clients staffID
// holds an open, granted attachment on (or, past care, held until it ended:
// finishedExpr), or has a Request waiting for (#3157), with its bind arguments
// from $1. Both are existence tests, so a Client appears once however many
// Engagements staffID is attached to.
func attachedClientsFromWhere(practiceID, staffID string, filters listFilters, order string) (string, []any) {
	narrow, narrowArgs := filters.narrowing(6)
	join, joinArgs := joinFor(order, filters, 6+len(narrowArgs))
	held := `ea.state = 'granted'`
	if filters.finished {
		held = `(` + held + ` OR ` + finishedExpr("ea") + `)`
	}
	//nolint:gosec // narrow is built from this file's own constants and a numeric placeholder index; every value rides args as a bind parameter
	from := `FROM clients c
		     ` + portalinvite.HerAccessJoin + dueSortJoin + join + `
		     WHERE c.practice_id = $1 AND ` + filters.standings() + `
		       AND (EXISTS (SELECT 1 FROM engagements e
		                    JOIN engagement_attachments ea ON ea.engagement_id = e.id
		                    WHERE e.client_id = c.id AND ea.staff_id = $2 AND ` + held + `)
		            OR EXISTS (SELECT 1 FROM engagement_requests wr
		                       WHERE wr.client_id = c.id AND wr.requested_by = $2 AND wr.state = 'pending'))
		       AND ` + scopeExpr(3) + `
		       AND (NOT $4 OR ` + owesExpr + `) AND (NOT $5 OR ` + unsignedExpr + `)
		       AND ` + narrow
	return from, slices.Concat([]any{practiceID, staffID, filters.scope, filters.owes, filters.unsigned}, narrowArgs, joinArgs)
}

// countListedClients is how many Clients the list holds under filters, and how
// many the same narrowing matches in each care group, read in one pass from
// the FROM and WHERE the page reads: attached when the reader's list is
// narrowed to her own attachments (an ambient contractor, or ?mine=true), so a
// contractor's totals are her own and never the Practice's. A care group is a
// range of dueSortJoin's keys, so the rows come back one per key and groupOf
// names each, by the one rule the cards are grouped by.
func countListedClients(ctx context.Context, tx *sql.Tx, practiceID, staffID string, attached bool, filters listFilters, groupOf func(time.Time) CareGroup) (int, CareCounts, error) {
	query, args := countListedQuery(practiceID, staffID, attached, filters)
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, CareCounts{}, fmt.Errorf("client: count listed clients: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var listed int
	var byCare CareCounts
	for rows.Next() {
		var sortAt time.Time
		var every, inScope int
		if err := rows.Scan(&sortAt, &every, &inScope); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return 0, CareCounts{}, fmt.Errorf("client: scan listed clients: %w", err)
		}
		listed += inScope
		byCare.add(groupOf(sortAt), every)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return 0, CareCounts{}, fmt.Errorf("client: read listed clients: %w", err)
	}
	return listed, byCare, nil
}

// countListedQuery is countListedClients' SQL and its bind arguments: the
// list's rows for everyone, and the scope as a filter on the second count.
func countListedQuery(practiceID, staffID string, attached bool, filters listFilters) (string, []any) {
	scope := filters.scope
	filters.scope = scopeEveryone
	from, args := clientsFromWhere(practiceID, filters, orderDue)
	if attached {
		from, args = attachedClientsFromWhere(practiceID, staffID, filters, orderDue)
	}
	args = append(args, scope)
	//nolint:gosec // from is built from this file's own constants; every value rides args
	return `SELECT due.sort_at, count(*), count(*) FILTER (WHERE ` + scopeExpr(len(args)) + `) ` + from + ` GROUP BY due.sort_at`, args
}

// listAttachedClients is listClients narrowed to Clients staffID holds an
// open, granted (state = 'granted') engagement_attachments row on,
// via any of their Engagements -- ADR-0008's contractor column. DISTINCT
// because a contractor may be attached to more than one Engagement for
// the same Client.
func listAttachedClients(ctx context.Context, tx *sql.Tx, practiceID, staffID string, filters listFilters, order string, after *listAfter) ([]ListItem, error) {
	// DISTINCT is wrapped in a subquery rather than applied at the top
	// level: Postgres requires a plain SELECT DISTINCT's ORDER BY
	// expressions to appear literally in the select list, and sorting by
	// (sort_at, id) needs the outer query's own comparison, not the
	// inner DISTINCT's column list.
	if err := DisableJIT(ctx, tx); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, err
	}
	from, args := attachedClientsFromWhere(practiceID, staffID, filters, order)
	//nolint:gosec // from is built from this file's own constants and a numeric placeholder index; every value rides args as a bind parameter
	query := `SELECT * FROM (
		     SELECT DISTINCT c.id, c.given_name, c.preferred_name, c.family_name, COALESCE(c.email, '') AS email, ` + hasWorkExpr + ` AS has_work, c.standing::text AS standing,
		            ` + portalinvite.HerAccessColumns + `,
		            ` + emailSuppressedExpr + ` AS email_suppressed,
		            ` + pendingRequestKindsExpr + ` AS pending_request_kinds, due.sort_at,
		            ` + NameKeyExpr + ` AS sort_name, ` + owedColumn(order) + ` AS owed_cents, ` + overdueColumn(order) + ` AS overdue_at
		     ` + from + `
		 ) attached`
	query, args = withListPage(query, args, "WHERE", order, after, attachedKeys)

	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: list attached clients: %w", err)
	}
	defer func() { _ = rows.Close() }()
	return scanListItems(ctx, rows)
}

// rawOpenEngagement is one row of fetchOpenEngagements' unshaped read --
// every field SQL can produce, before shapeOpenEngagement decides which
// of them reader may actually see.
type rawOpenEngagement struct {
	clientID         string
	engagementID     string
	kind             string
	engagementStatus string
	dueDate          sql.NullString
	birthOutcome     sql.NullString
	pregnancyEndedOn sql.NullString
	contractStatus   sql.NullString
	// doulaNames is the names joined by doulaNameSeparator, which no name
	// a person types holds.
	doulaNames         sql.NullString
	invoiceStatus      sql.NullString
	invoiceAmountCents sql.NullInt64
	invoiceDueAt       sql.NullTime
	paymentProcessing  sql.NullBool
	refundedCents      sql.NullInt64
	feeCents           sql.NullInt64
}

// invoiceDays is the zone and the instant one read of the list counts
// every rollup line's lateness against (#2130): practicetimezone.Load
// and clock.Now(ctx), read once per request, as payments' bookDays is.
type invoiceDays struct {
	zone *time.Location
	now  time.Time
}

// attachOpenEngagements fills ListItem.OpenEngagements for every row of
// list, in one extra query keyed on the whole page's Client ids -- not
// one query per Engagement per Client -- so the rollup stays a bounded
// number of round trips against a 14-doula Practice's book, per #264's
// AC. A no-op when list is empty (the "See everyone" first page, or a
// Practice with no Clients yet).
func attachOpenEngagements(ctx context.Context, tx *sql.Tx, practiceID string, list []ListItem, reader staffauth.Reader, staffID string) error {
	if len(list) == 0 {
		return nil
	}
	clientIDs := make([]string, len(list))
	for i, item := range list {
		clientIDs[i] = item.ClientID
	}
	raws, err := fetchOpenEngagements(ctx, tx, clientIDs, staffID, reader.IsAmbientContractor())
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	// The zone is read only for a reader who is shown Invoices at all: a
	// contractor's lines carry no lateness, so her list makes no extra
	// round trip for it.
	days := invoiceDays{now: clock.Now(ctx)}
	if !reader.IsAmbientContractor() {
		zone, err := practicetimezone.Load(ctx, tx, practiceID)
		if err != nil {
			// coverage:ignore reason: DB query failure or a stored zone that will not load, not exercised by unit tests
			return fmt.Errorf("client: load practice timezone: %w", err)
		}
		days.zone = zone
	}
	byClient := map[string][]rawOpenEngagement{}
	for _, raw := range raws {
		byClient[raw.clientID] = append(byClient[raw.clientID], raw)
	}
	for i := range list {
		for _, raw := range byClient[list[i].ClientID] {
			list[i].OpenEngagements = append(list[i].OpenEngagements, shapeOpenEngagement(reader, raw, days))
		}
	}
	return nil
}

// doulaNameSeparator is the ASCII unit separator the rollup query joins
// Doula names with (its E'\x1f'), split again in shapeOpenEngagement.
const doulaNameSeparator = "\x1f"

// DoulaAgg is the SQL that joins a Practice's Doulas on an Engagement as
// "<id><RS><name>" entries, in the order a list reads them. The id lets a
// screen call the reader "You"; SplitDoulas reads it back.
const DoulaAgg = `string_agg(s.id::text || E'\x1e' || s.name, E'\x1f' ORDER BY s.last_name, s.first_name, s.id)`

// CareDoulaExpr is whether the attachment ea is a Doula of the Engagement e:
// one on it now, or, once it completed, one completing it took off.
const CareDoulaExpr = `CASE WHEN e.status = 'completed' THEN ` + CompletionEndedExpr + ` ELSE ea.state = 'granted' END`

// CompletionEndedExpr is whether completing the Engagement is what ended the
// attachment ea.
const CompletionEndedExpr = `(ea.origin = 'granted' AND ea.state = 'ended' AND ea.ended_reason = 'engagement_completed')`

// NoDoulaExpr is whether the Engagement at the alias engagement waits for a
// Doula: its Client's record is live, the care is not completed, nobody holds a
// granted Attachment, and no Offer still stands at the instant bound at the
// placeholder now. A yes nobody has booked still stands. What left it so is not
// asked. The Overview's list and the Clients list's flag both read this
// (#4413). The states are named beside offer_live_at so the partial index on
// open Offers can answer, and each test is a scalar subquery for
// attentionExprs' reason.
func NoDoulaExpr(engagement string, now int) string {
	return fmt.Sprintf(`(%[1]s.status <> 'completed'
			  AND (SELECT nc.standing FROM clients nc WHERE nc.id = %[1]s.client_id) = 'live'
			  AND (SELECT count(*) FROM engagement_attachments na WHERE na.engagement_id = %[1]s.id AND na.state = 'granted') = 0
			  AND (SELECT count(*) FROM engagement_offers eo WHERE eo.engagement_id = %[1]s.id
			       AND eo.state IN ('offered', 'available') AND offer_live_at(eo.state, eo.expires_at, $%[2]d::timestamptz)) = 0)`, engagement, now)
}

// CareDoulasExpr is the DoulaAgg of the Engagement e: each of its Doulas once,
// however many times it completed, and activity.DepartedStaffName for one
// whose staff row the reader can no longer reach.
const CareDoulasExpr = `(SELECT ` + DoulaAgg + `
	          FROM (SELECT DISTINCT ea.staff_id AS id, COALESCE(st.name, '` + activity.DepartedStaffName + `') AS name, st.last_name, st.first_name
	                  FROM engagement_attachments ea
	                  LEFT JOIN staff st ON st.id = ea.staff_id
	                 WHERE ea.engagement_id = e.id AND ` + CareDoulaExpr + `) s)`

// SplitDoulas reads a DoulaAgg value back into names and the ids beside them.
func SplitDoulas(joined string) (names, ids []string) {
	for entry := range strings.SplitSeq(joined, doulaNameSeparator) {
		id, name, _ := strings.Cut(entry, "\x1e")
		ids = append(ids, id)
		names = append(names, name)
	}
	return names, ids
}

// openEngagementRollupQueryTemplate is fetchOpenEngagements' query, with
// two %-verbs standing in for placeholder indices that shift depending on
// how many clientIDs the caller passes -- staffIdx and attachedOnlyIdx
// below always come after every clientID placeholder, never before.
//
// #2130 added inv.due_at, so each line's lateness is counted in Go by
// overdue.Days. It is a column of the one Invoice row the inv LATERAL
// already reads off invoices_contract_created_idx, so it adds no join, no
// index and no row. Measured with EXPLAIN (ANALYZE, BUFFERS) as
// app_runtime under the Practice's RLS (2026-10-26), for one page of
// thirty Clients at 5,000 Clients, each with an active Engagement, a
// signed Contract and two Invoices (TestOpenEngagementRollupQueryPlanAtScale,
// list_perf_test.go): Sort over a Hash Left Join, the Engagements by a
// Bitmap Index Scan on engagements_client_idx, the Contract and the
// Invoice each by its own index once per line (Memoize on the Invoice);
// total cost 17,603, under a fifth of jit_above_cost, so no JIT section;
// 13.6 ms planning, 3.0 ms execution, 421 shared buffers.
// On the demo Practice (dev:full, Rooted Birth Collective), the first
// page's thirty Clients and their 27 open Engagements: Sort over a Nested
// Loop Left Join with the same index scans, total cost 1,860, no JIT
// section; 10.9 ms planning, 3.0 ms execution, 504 shared buffers.
// e.due_date, added for the list's Due column, is a column of the Engagement
// row the plan already reads, so the plan is unchanged (re-run 2026-11-08:
// same nodes, total cost 17,322, no JIT section).
// #2849 added inv.refunded_cents, a scalar subquery over the Invoice's
// Refunds: one Bitmap Heap Scan on payments per line, by
// payments_refunds_by_target and payments_invoice_id_idx (re-run
// 2026-11-13 in WSL: total cost 18,028, no JIT section; 8.8 ms execution,
// 452 shared buffers).
// The zone the count needs is one primary-key read of practices
// (practicetimezone.Load) per request, made only for a reader shown
// Invoices.
const openEngagementRollupQueryTemplate = `
	SELECT e.client_id, e.id, e.kind, e.status, to_char(e.due_date, 'YYYY-MM-DD'),
	       e.birth_outcome::text, to_char(e.pregnancy_ended_on, 'YYYY-MM-DD'), ct.status,
	       (SELECT ` + DoulaAgg + `
	        FROM engagement_attachments ea
	        JOIN staff s ON s.id = ea.staff_id
	        WHERE ea.engagement_id = e.id AND ea.state = 'granted'),
	       inv.status, inv.amount_cents, inv.due_at, inv.payment_processing, inv.refunded_cents, att.fee_amount_cents
	FROM engagements e
	LEFT JOIN LATERAL (
	    -- At most one Contract row per Engagement, because there can be
	    -- several. 00020_contracts_recreate_after_void.sql dropped the
	    -- table-wide UNIQUE (engagement_id) on purpose and put a partial
	    -- unique index in its place -- one non-voided row, and "any
	    -- number of voided rows" -- so #72's void-then-recreate flow
	    -- gives an Engagement a voided Contract plus a fresh Draft. A
	    -- plain join then returns both, and this function emits two
	    -- OpenEngagements carrying the same engagementId, which the
	    -- route's {#each ... (line.engagementId)} rejects as a duplicate
	    -- key -- a hard error in production, not a degraded row.
	    --
	    -- The ordering prefers a live Contract and falls back to a
	    -- voided one rather than filtering voided out: an Engagement
	    -- whose only Contract is voided must still show that, since
	    -- contractStatusLabel maps the voided status and "no Contract
	    -- yet" is a different answer for the reader than "the Contract
	    -- was voided".
	    SELECT c.id, c.status FROM contracts c
	    WHERE c.engagement_id = e.id
	    ORDER BY (c.status = 'voided'), c.created_at DESC LIMIT 1
	) ct ON true
	LEFT JOIN LATERAL (
	    -- #741, #4323: the owed Invoice due first, on any Contract of the
	    -- Engagement, so no later Invoice and no newer Contract hides an
	    -- unpaid one, and a late one is the one shown. With nothing open
	    -- it is the current Contract's newest.
	    SELECT i.status, i.amount_cents, i.due_at,
	           ` + invoicestatus.PaymentOnItsWayExpr + ` AS payment_processing,
	           (SELECT ` + paymentstanding.RefundedSumExpr + ` FROM payments pt
	             WHERE pt.invoice_id = i.id AND ` + paymentstanding.IsRefundExpr + `) AS refunded_cents
	    FROM (SELECT id FROM contracts WHERE engagement_id = e.id OFFSET 0) ic
	    JOIN invoices i ON i.contract_id = ic.id
	    WHERE i.status = 'open' OR ic.id = ct.id
	    ORDER BY (i.status <> 'open'), ` + invoicestatus.PaymentOnItsWayExpr + `,
	             (CASE WHEN i.status = 'open' THEN i.due_at END), (CASE WHEN i.status = 'open' THEN i.created_at END), i.created_at DESC
	    LIMIT 1
	) inv ON true
	LEFT JOIN engagement_attachments att
	    ON att.engagement_id = e.id AND att.staff_id = $%d
	   AND att.state = 'granted'
	WHERE e.client_id IN (%s) AND e.status <> 'completed'
	  AND (NOT $%d OR att.id IS NOT NULL)
	ORDER BY e.client_id, e.created_at`

// fetchOpenEngagements reads every open (non-`completed`) Engagement
// belonging to any of clientIDs, with its Contract's status, its
// attached Doula(s)' names, its outstanding (or, failing that, latest)
// Invoice's status/amount (#741), and staffID's own fee on it if she is
// attached -- one query regardless of how many Clients or Engagements
// the page holds.
//
// staffID is always the caller's own id, whatever her role: passing it
// unconditionally (rather than only when she is a contractor) is what
// lets an owner-contractor's (ADR-0017's "solo Practice") own fee join
// through the same LEFT JOIN an ambient contractor's does, with no second
// code path to keep in sync. attachedOnly narrows the result set itself
// to Engagements staffID is attached to (true only for an ambient
// contractor -- staffauth.Reader.IsAmbientContractor, the same gate
// CanAccessEngagement uses -- never for bare IsContractor, which an
// owner-contractor also satisfies) -- false lets every open Engagement on
// the Client through regardless of attachment, for an Owner, an Admin, an
// employee Doula, and an owner-contractor alike. An owner-contractor
// therefore reads the whole Practice like any other Owner, while her own
// fee still joins through wherever she personally holds a granted
// attachment. Which of the fetched fields actually reach the caller is
// shapeOpenEngagement's job, not this query's: fetching
// InvoiceStatus/FeeCents unconditionally is its own "fetch full, shape by
// role" split.
func fetchOpenEngagements(ctx context.Context, tx *sql.Tx, clientIDs []string, staffID string, attachedOnly bool) ([]rawOpenEngagement, error) {
	placeholders := make([]string, len(clientIDs))
	args := make([]any, 0, len(clientIDs)+2)
	for i, id := range clientIDs {
		placeholders[i] = fmt.Sprintf("$%d", i+1)
		args = append(args, id)
	}
	staffIdx := len(args) + 1
	attachedOnlyIdx := len(args) + 2
	args = append(args, staffID, attachedOnly)

	query := fmt.Sprintf(openEngagementRollupQueryTemplate, staffIdx, strings.Join(placeholders, ", "), attachedOnlyIdx) //nolint:gosec // every interpolated value is a numeric placeholder index this function computed itself, never request input -- the actual clientIDs/staffID/attachedOnly values ride the args slice as bind parameters below

	rows, err := tx.QueryContext(ctx, query, args...) //nolint:gosec // query is built from placeholder indices only (see the nolint above); every real value is bound through args
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: fetch open engagements: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var out []rawOpenEngagement
	for rows.Next() {
		var raw rawOpenEngagement
		if err := rows.Scan(
			&raw.clientID, &raw.engagementID, &raw.kind, &raw.engagementStatus, &raw.dueDate,
			&raw.birthOutcome, &raw.pregnancyEndedOn, &raw.contractStatus,
			&raw.doulaNames, &raw.invoiceStatus, &raw.invoiceAmountCents, &raw.invoiceDueAt, &raw.paymentProcessing, &raw.refundedCents, &raw.feeCents,
		); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan open engagement: %w", err)
		}
		out = append(out, raw)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate open engagements: %w", err)
	}
	return out, nil
}

// shapeOpenEngagement is the one place raw's Invoice and fee fields turn
// into what reader is actually entitled to see, per ADR-0008 as amended
// by #282: Invoice status/money reaches an Owner, an Admin, and an
// employed Doula -- only a plain contractor is refused. Before #282, an
// employed Doula fell through both branches below and got neither an
// Invoice status nor a fee, a silent gap #282's own mapping found rather
// than a rule. A contractor's own fee reaches a contractor only
// (raw.feeCents is already staffID's own row, never another Doula's, by
// construction of fetchOpenEngagements' join). Contract status, Doula
// name, and Engagement status carry no gate -- every role on ADR-0006's
// table may read them.
func shapeOpenEngagement(reader staffauth.Reader, raw rawOpenEngagement, days invoiceDays) OpenEngagement {
	oe := OpenEngagement{
		EngagementID:     raw.engagementID,
		Kind:             engagementkind.Kind(raw.kind),
		EngagementStatus: engagementstatus.Status(raw.engagementStatus),
	}
	if raw.dueDate.Valid {
		due := raw.dueDate.String
		oe.DueDate = &due
	}
	if raw.birthOutcome.Valid {
		outcome := raw.birthOutcome.String
		oe.BirthOutcome = &outcome
	}
	if raw.pregnancyEndedOn.Valid {
		ended := raw.pregnancyEndedOn.String
		oe.PregnancyEndedOn = &ended
	}
	if raw.contractStatus.Valid {
		status := raw.contractStatus.String
		oe.ContractStatus = &status
	}
	if raw.doulaNames.Valid {
		oe.DoulaNames, oe.DoulaIDs = SplitDoulas(raw.doulaNames.String)
	}
	if !reader.IsAmbientContractor() {
		if raw.invoiceStatus.Valid {
			status := raw.invoiceStatus.String
			oe.InvoiceStatus = &status
			// invoices.due_at is NOT NULL (00102), so a line with an
			// Invoice status always carries its due instant.
			processing := raw.paymentProcessing.Bool
			late := overdue.Days(status, processing, raw.invoiceDueAt.Time, days.now, days.zone)
			oe.DaysOverdue = &late
			oe.PaymentProcessing = &processing
			refunded := raw.refundedCents.Int64
			oe.RefundedCents = &refunded
		}
		if raw.invoiceAmountCents.Valid {
			amount := raw.invoiceAmountCents.Int64
			oe.InvoiceAmountCents = &amount
		}
	}
	// Bare IsContractor on purpose (#1635). This decides whose fee is
	// shown, and it decides no reach: an Owner or an Admin who is a
	// contractor has an agreed fee of her own on an Engagement she holds a
	// granted attachment on, and she reads it (fetchOpenEngagements'
	// comment, #742). IsAmbientContractor here would hide her own fee.
	if reader.IsContractor() && raw.feeCents.Valid { //nolint:forbidigo // her own fee, not reach: an Owner or an Admin who is a contractor reads it too
		fee := raw.feeCents.Int64
		oe.FeeCents = &fee
	}
	return oe
}

// scanListItems reads a page's rows, deriving each Client's portal
// access through portalinvite.Derive -- the same derivation
// FetchPortalInviteState gives a single read -- at one instant for the
// whole page.
func scanListItems(ctx context.Context, rows *sql.Rows) ([]ListItem, error) {
	now := clock.Now(ctx)
	list := []ListItem{}
	for rows.Next() {
		var item ListItem
		var givenName string
		var preferredName, familyName sql.NullString
		var accessState, delivery sql.NullString
		var expiresAt sql.NullTime
		var pendingKinds sql.NullString
		var sortAt time.Time
		var sortName string
		var owedCents int64
		var overdueAt time.Time
		if err := rows.Scan(
			&item.ClientID, &givenName, &preferredName, &familyName, &item.Email, &item.HasWork, &item.Standing,
			&accessState, &expiresAt, &delivery, &item.EmailSuppressed, &pendingKinds, &sortAt, &sortName, &owedCents, &overdueAt,
		); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan list item: %w", err)
		}
		item.Name = personname.Full(givenName, preferredName.String, familyName.String)
		if preferredName.String != "" && preferredName.String != givenName {
			item.GivenName = givenName
		}
		item.PortalInviteStatus, item.PortalInviteDelivery = portalinvite.Derive(accessState, expiresAt, delivery, now).Fields()
		if pendingKinds.Valid {
			for kind := range strings.SplitSeq(pendingKinds.String, ",") {
				item.PendingRequestKinds = append(item.PendingRequestKinds, engagementkind.Kind(kind))
			}
		}
		item.sortAt = sortAt
		item.sortName = sortName
		item.owedCents = owedCents
		item.overdueAt = overdueAt
		list = append(list, item)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate list items: %w", err)
	}
	return list, nil
}
