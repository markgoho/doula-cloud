package contracts

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dayperiod"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/reminder"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/textmatch"
)

// listPageSize is the number of Contracts per page.
const listPageSize = 30

const (
	// contractorReachSQL is access: staffauth.CanAccessEngagement's rule for a
	// contractor Doula. careDoulaSQL is only a filter, and also matches a Doula
	// of completed care, so it must never stand in for the first.
	contractorReachSQL = `EXISTS (SELECT 1 FROM engagement_attachments ea WHERE ea.engagement_id = e.id AND ea.staff_id = %s AND ea.state = 'granted')`
	careDoulaSQL       = `EXISTS (SELECT 1 FROM engagement_attachments ea WHERE ea.engagement_id = e.id AND ea.staff_id = ANY(%s::uuid[]) AND ` + client.CareDoulaExpr + `)`
)

// ContractListItem is one row of the Practice's Contracts list: the
// Contract, the Engagement it hangs off and the Client it is for, and where
// it stands. The amount and the Signed PDF are the Practice's money and its
// rendered document, so a plain contractor Doula's row carries neither.
type ContractListItem struct {
	ContractID     string              `json:"contractId"`
	EngagementID   string              `json:"engagementId"`
	ClientID       string              `json:"clientId"`
	ClientName     string              `json:"clientName"`
	EngagementKind engagementkind.Kind `json:"engagementKind"`
	Status         Status              `json:"status"`
	// SteppedOn is the Practice-zone day of the Contract's current step:
	// made for a Draft, sent for a Sent one, signed, or voided.
	SteppedOn string `json:"steppedOn"`
	// DaysWaiting is set on a Sent Contract only: whole Practice days since
	// it was sent, 0 for today.
	DaysWaiting *int `json:"daysWaiting,omitempty"`
	// OpenedOn is the Practice-zone day the Client first opened it.
	OpenedOn string `json:"openedOn,omitempty"`
	// RemindedOn is the Practice-zone day a Staff member last reminded the
	// Client of a Sent Contract (#2951), empty until one has. A reminder
	// whose mail dead-lettered never reached her and is not counted.
	RemindedOn string `json:"remindedOn,omitempty"`
	// CanRemind is set on a Sent Contract whose Client the reminder
	// endpoint would email now (#2978). On a Sent Contract that is false,
	// CanRemindOn is the Practice-zone day it will.
	CanRemind   bool   `json:"canRemind,omitempty"`
	CanRemindOn string `json:"canRemindOn,omitempty"`
	// RemindWithheld says why a Sent Contract cannot be reminded (#2981).
	RemindWithheld reminder.Withheld `json:"remindWithheld,omitempty"`
	SentByName     string            `json:"sentByName,omitempty"`
	MadeByName     string            `json:"madeByName,omitempty"`
	VoidedByName   string            `json:"voidedByName,omitempty"`
	// SteppedByID is the Staff member the Who column names for the current
	// step: who made a Draft, sent a Sent or Signed Contract, or voided it.
	SteppedByID string `json:"steppedById,omitempty"`
	// VoidedByErasure is true for a Contract voided by the erasure of its
	// Client, which no Staff member voided, so VoidedByName is empty.
	VoidedByErasure bool `json:"voidedByErasure,omitempty"`
	// DoulaIDs and DoulaNames are the Doulas on the care, in the same order;
	// once that care completed, the ones who held it then.
	DoulaIDs         []string `json:"doulaIds,omitempty"`
	DueDate          string   `json:"dueDate,omitempty"`
	PregnancyEndedOn string   `json:"pregnancyEndedOn,omitempty"`
	BirthOutcome     string   `json:"birthOutcome,omitempty"`
	DoulaNames       []string `json:"doulaNames,omitempty"`
	AmountCents      *int64   `json:"amountCents,omitempty"`
	// UnbilledCents is what no Invoice has billed yet, absent where the amount is.
	UnbilledCents *int64 `json:"unbilledCents,omitempty"`
	HasSignedPDF  bool   `json:"hasSignedPdf"`
	VoidRequested bool   `json:"voidRequested"`

	steppedAt time.Time
	sentOn    string
	sortName  string
}

// ListResponse is the cursor-pagination envelope from
// docs/api-design.md section 4, plus the count of every Contract the same
// narrowing matches, sent on every page.
type ListResponse struct {
	Items      []ContractListItem `json:"items"`
	NextCursor *string            `json:"nextCursor,omitempty"`
	HasMore    bool               `json:"hasMore"`
	Total      int                `json:"total"`
}

// ListRequest is the body of the Contracts list read sent as a
// POST: the view, order, Doula, Mine, period and cursor the GET reads from its
// query string, plus the one thing it refuses there, a search. The period is
// the two days a Contract was sent between, both included, in the Practice's
// zone (#2954).
type ListRequest struct {
	View     string `json:"view"`
	Order    string `json:"order"`
	Doula    string `json:"doula"`
	Mine     bool   `json:"mine"`
	Search   string `json:"search"`
	SentFrom string `json:"sentFrom"`
	SentTo   string `json:"sentTo"`
	Cursor   string `json:"cursor"`
}

// ListContractsHandler lists the Practice's Contracts by view, with the
// ambient-reach rule of ADR-0008: Owner, Admin and an employed Doula read
// every Contract, a plain contractor Doula only those on an Engagement she
// holds a granted attachment on. ?view= is empty (not signed, Draft and
// Sent), draft, sent, signed, voided, billable (signed, with some of the price
// not billed yet), current (not voided) or all; ?order= is empty (the view's
// own), oldest, newest or client; ?doula= and ?mine=true narrow to the care
// any of those Doulas holds, completed care included; ?sentFrom= and ?sentTo= together narrow to the Contracts sent
// on those days, which leaves out a Draft, since it was never sent. A GET that carries ?search is refused, since a search can be
// a Client's name and a URL is logged (#1829), and so is one that carries a
// ?cursor, which holds her name in the client order (#4011). Must be mounted behind
// staffauth.Middleware.
func ListContractsHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		query := r.URL.Query()
		if query.Has("search") {
			apierr.WriteError(w, msgSearchInGet, http.StatusBadRequest)
			return
		}
		if pagecursor.RefuseInURL(w, r, "/contracts/list") {
			return
		}
		serveContracts(w, r, c, ListRequest{
			View:     query.Get("view"),
			Order:    query.Get("order"),
			Doula:    query.Get("doula"),
			Mine:     query.Get("mine") == "true",
			SentFrom: query.Get("sentFrom"),
			SentTo:   query.Get("sentTo"),
		})
	})
}

// SearchContractsHandler is ListContractsHandler with its filters, cursor
// and search in a request body, so a Client's name never reaches a URL, a
// request log or a Referer. It writes nothing. Must be mounted behind
// staffauth.Middleware.
func SearchContractsHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		var req ListRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		serveContracts(w, r, c, req)
	})
}

// listQuery is what a request named, read and checked.
type listQuery struct {
	statuses   string
	sort       listSort
	cursorName string
	doulas     []string
	mine       bool
	search     string
	period     dayperiod.Period
	zone       *time.Location
	ambient    bool
	staffID    string
}

func newListQuery(w http.ResponseWriter, c staffauth.Call, req ListRequest, zone *time.Location) (listQuery, bool) {
	view, ok := resolveView(req.View)
	if !ok {
		apierr.WriteError(w, msgInvalidView, http.StatusBadRequest)
		return listQuery{}, false
	}
	sort, ok := resolveSort(req.Order, view)
	if !ok {
		apierr.WriteError(w, msgInvalidOrder, http.StatusBadRequest)
		return listQuery{}, false
	}
	doulas, ok := client.DoulasParam(w, req.Doula)
	if !ok {
		return listQuery{}, false
	}
	search, ok := searchParam(w, req.Search)
	if !ok {
		return listQuery{}, false
	}
	period, ok := dayperiod.Parse(w, dayperiod.Sent, req.SentFrom, req.SentTo)
	if !ok {
		return listQuery{}, false
	}
	return listQuery{
		statuses:   view.statuses,
		sort:       sort,
		cursorName: req.View + ":" + req.Order,
		doulas:     doulas,
		mine:       req.Mine,
		search:     search,
		period:     period,
		zone:       zone,
		ambient:    c.Reader.IsAmbientContractor(),
		staffID:    c.StaffID,
	}, true
}

// careDoulaClause narrows to the care any of staffIDs is a Doula of, none for
// no narrowing.
func careDoulaClause(staffIDs []string, bind func(v any) string) string {
	if len(staffIDs) == 0 {
		return ""
	}
	return fmt.Sprintf(" AND "+careDoulaSQL, bind(staffIDs))
}

// where is the narrowing both the page and the count share, always ANDed:
// the view's statuses, the contractor's reach, Mine, the Doula, the period
// (in the Practice's zone) and the search. Every value is a bound parameter appended to args.
func (q listQuery) where(practiceID string, args *[]any) string {
	bind := func(v any) string {
		*args = append(*args, v)
		return fmt.Sprintf("$%d", len(*args))
	}
	var out strings.Builder
	out.WriteString("e.practice_id = " + bind(practiceID))
	if q.statuses != "" {
		out.WriteString(" AND " + q.statuses)
	}
	if q.ambient {
		fmt.Fprintf(&out, " AND "+contractorReachSQL, bind(q.staffID))
	}
	if q.mine {
		out.WriteString(careDoulaClause([]string{q.staffID}, bind))
	}
	out.WriteString(careDoulaClause(q.doulas, bind))
	out.WriteString(q.period.InstantClause("c.sent_at", q.zone, bind))
	out.WriteString(clientSearchClause(q.search, args))
	return out.String()
}

func searchParam(w http.ResponseWriter, raw string) (string, bool) {
	search := strings.TrimSpace(raw)
	if utf8.RuneCountInString(search) > maxSearchRunes {
		apierr.WriteError(w, msgSearchLength, http.StatusBadRequest)
		return "", false
	}
	return search, true
}

// clientSearchClause narrows to the Clients, read as cl, whose name search
// matches, "" for no narrowing.
func clientSearchClause(search string, args *[]any) string {
	if search == "" {
		return ""
	}
	*args = append(*args, textmatch.Contains(search))
	return " AND " + textmatch.ClientNameExpr("cl", len(*args))
}

const listFrom = `
	FROM contracts c
	JOIN engagements e ON e.id = c.engagement_id
	JOIN clients cl ON cl.id = e.client_id`

// staffNameSQL is the name of the Staff member column holds: NULL for a NULL
// column, activity.DepartedStaffName once their login is deleted.
func staffNameSQL(column string) string {
	return `CASE WHEN ` + column + ` IS NOT NULL THEN COALESCE((SELECT s.name FROM staff s WHERE s.id = ` + column + ` AND s.deleted_at IS NULL), '` + activity.DepartedStaffName + `') END`
}

var listColumns = `SELECT c.id, e.id, cl.id, cl.given_name, cl.preferred_name, cl.family_name, e.kind::text, c.status::text,
	       c.stepped_at, c.sent_at, c.opened_at,
	       (SELECT max(o.created_at) FROM contract_notice_outbox o WHERE o.contract_id = c.id AND o.kind = 'reminder' AND o.created_at >= c.sent_at AND o.status IN ('pending', 'sent')),
	       ` + staffNameSQL("c.sent_by") + `,
	       ` + staffNameSQL("c.created_by") + `,
	       ` + staffNameSQL("c.voided_by") + `, c.voided_by_erasure,
	       CASE c.status WHEN 'draft' THEN c.created_by WHEN 'voided' THEN c.voided_by ELSE c.sent_by END,
	       to_char(e.due_date, 'YYYY-MM-DD'), to_char(e.pregnancy_ended_on, 'YYYY-MM-DD'), e.birth_outcome::text,
	       ` + client.CareDoulasExpr + `,
	       c.amount_cents, ` + unbilledSQL + `, c.signed_pdf_object_path IS NOT NULL,
	       EXISTS (SELECT 1 FROM contract_void_requests v WHERE v.contract_id = c.id AND v.status = 'open'),
	       ` + nameKeyExpr

// pageQuery builds one page's query and its arguments: at most limit rows
// after the cursor's position, in q's order, or every row when limit is 0.
func (q listQuery) pageQuery(practiceID string, after *listAfter, limit int) (string, []any) {
	args := []any{}
	query := listColumns + listFrom + "\n\tWHERE " + q.where(practiceID, &args)
	if after != nil {
		query += " AND " + q.sort.after(len(args)+1)
		args = append(args, after.keys...)
		args = append(args, after.id)
	}
	query += " ORDER BY " + q.sort.orderBy()
	if limit > 0 {
		args = append(args, limit)
		query += fmt.Sprintf(" LIMIT $%d", len(args))
	}
	return query, args
}

func practiceZoneAndNow(w http.ResponseWriter, r *http.Request, c staffauth.Call) (*time.Location, time.Time, bool) {
	ctx := r.Context()
	zone, err := practicetimezone.Load(ctx, c.Tx, c.PracticeID)
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, time.Time{}, false
	}
	return zone, clock.Now(ctx), true
}

func serveContracts(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call, req ListRequest) {
	ctx := r.Context()
	zone, now, ok := practiceZoneAndNow(w, r, c)
	if !ok {
		return
	}
	q, ok := newListQuery(w, c, req, zone)
	if !ok {
		return
	}

	page, ok := pagecursor.FetchKeyedFrom(w, req.Cursor, pagecursor.MsgInvalidCursor, q.cursorName, listPageSize,
		q.sort.decode(q.cursorName),
		func(after *listAfter) ([]ContractListItem, error) {
			return q.read(ctx, c.Tx, c.PracticeID, after, zone, now)
		},
		func(item ContractListItem) ([]string, string) { return q.sort.cursorKeys(item), item.ContractID })
	if !ok {
		return
	}

	total, err := q.count(ctx, c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	w.JSON(http.StatusOK, ListResponse{Items: page.Items, NextCursor: page.Next, HasMore: page.HasMore, Total: total})
}

// read fetches one page past the cursor, one row more than a page so the
// caller can tell whether another follows.
func (q listQuery) read(ctx context.Context, tx *sql.Tx, practiceID string, after *listAfter, zone *time.Location, now time.Time) ([]ContractListItem, error) {
	return q.readRows(ctx, tx, practiceID, after, listPageSize+1, zone, now)
}

// readRows is the rows past the cursor in q's order: at most limit of them,
// or every one when limit is 0, which the export reads.
func (q listQuery) readRows(ctx context.Context, tx *sql.Tx, practiceID string, after *listAfter, limit int, zone *time.Location, now time.Time) ([]ContractListItem, error) {
	query, args := q.pageQuery(practiceID, after, limit)
	rows, err := tx.QueryContext(ctx, query, args...) //nolint:gosec // G701: the only text spliced in is a column and a direction from listSort's literals; every value is bound
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("contracts: list: %w", err)
	}
	defer func() { _ = rows.Close() }()

	items := []ContractListItem{}
	for rows.Next() {
		var item ContractListItem
		var givenName string
		var preferredName, familyName, sentByName, madeByName, voidedByName, steppedByID, dueDate, endedOn, outcome, doulas sql.NullString
		var sentAt, openedAt, remindedAt sql.NullTime
		var amount, unbilled int64
		if err := rows.Scan(&item.ContractID, &item.EngagementID, &item.ClientID, &givenName, &preferredName, &familyName,
			&item.EngagementKind, &item.Status, &item.steppedAt, &sentAt, &openedAt, &remindedAt, &sentByName, &madeByName, &voidedByName, &item.VoidedByErasure, &steppedByID, &dueDate, &endedOn, &outcome, &doulas,
			&amount, &unbilled, &item.HasSignedPDF, &item.VoidRequested, &item.sortName); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("contracts: scan list row: %w", err)
		}
		item.ClientName = personname.Full(givenName, preferredName.String, familyName.String)
		item.SteppedOn = string(practicetimezone.DayOf(item.steppedAt, zone))
		if sentAt.Valid {
			item.sentOn = string(practicetimezone.DayOf(sentAt.Time, zone))
			if item.Status == StatusSent {
				days := practiceDaysBetween(sentAt.Time, now, zone)
				item.DaysWaiting = &days
				if openedAt.Valid {
					item.OpenedOn = string(practicetimezone.DayOf(openedAt.Time, zone))
				}
				if remindedAt.Valid {
					item.RemindedOn = string(practicetimezone.DayOf(remindedAt.Time, zone))
				}
			}
		}
		item.SentByName = sentByName.String
		item.MadeByName = madeByName.String
		item.VoidedByName = voidedByName.String
		item.SteppedByID = steppedByID.String
		item.DueDate = dueDate.String
		item.PregnancyEndedOn = endedOn.String
		item.BirthOutcome = outcome.String
		if doulas.Valid {
			item.DoulaNames, item.DoulaIDs = client.SplitDoulas(doulas.String)
		}
		if q.ambient {
			item.HasSignedPDF = false
		} else {
			item.AmountCents = &amount
			item.UnbilledCents = &unbilled
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("contracts: iterate list rows: %w", err)
	}
	if err := setRemindability(ctx, tx, items, zone); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	return items, nil
}

// setRemindability fills the reminder fields on the Sent rows from
// remindRules, the rule the reminder endpoint enforces, for every Contract
// on the page in one read.
func setRemindability(ctx context.Context, tx *sql.Tx, items []ContractListItem, zone *time.Location) error {
	var targets []remindTarget
	for _, item := range items {
		if item.Status == StatusSent {
			targets = append(targets, remindTarget{ContractID: item.ContractID, ClientID: item.ClientID})
		}
	}
	rules, err := remindRules(ctx, tx, targets, zone)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	for i := range items {
		if items[i].Status == StatusSent {
			rule := rules[items[i].ContractID]
			items[i].CanRemind, items[i].CanRemindOn, items[i].RemindWithheld = rule.Can, rule.On, rule.Why
		}
	}
	return nil
}

func (q listQuery) countQuery(practiceID string) (string, []any) {
	args := []any{}
	return `SELECT count(*)` + listFrom + "\n\tWHERE " + q.where(practiceID, &args), args
}

// count is the number of Contracts the narrowing matches, with no cursor.
func (q listQuery) count(ctx context.Context, tx *sql.Tx, practiceID string) (int, error) {
	query, args := q.countQuery(practiceID)
	var n int
	if err := tx.QueryRowContext(ctx, query, args...).Scan(&n); err != nil { //nolint:gosec // G701: the only text spliced in is the period's column from a literal; every value is bound
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, fmt.Errorf("contracts: count list: %w", err)
	}
	return n, nil
}

// practiceDaysBetween is how many whole calendar days of loc lie between
// from and to: 0 when both fall on one day.
func practiceDaysBetween(from, to time.Time, loc *time.Location) int {
	return practicetimezone.DayOf(to, loc).DaysSince(practicetimezone.DayOf(from, loc))
}
