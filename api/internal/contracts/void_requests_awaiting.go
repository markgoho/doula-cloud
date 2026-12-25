package contracts

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/staffauth"
)

// voidRequestsAwaitingPageSize is the number of void requests per page: a
// work list somebody clears, not a report somebody scrolls.
const voidRequestsAwaitingPageSize = 30

// VoidRequestAwaitingItem is one row of the Practice-wide "void requests
// waiting on you" roll-up (#971): the Contract, Engagement and Client the
// request hangs off, who asked and why, and how long it has been waiting.
type VoidRequestAwaitingItem struct {
	RequestID        string   `json:"requestId"`
	ContractID       string   `json:"contractId"`
	EngagementID     string   `json:"engagementId"`
	ClientID         string   `json:"clientId"`
	ClientName       string   `json:"clientName"`
	RequestedByID    string   `json:"requestedById"`
	RequestedByName  string   `json:"requestedByName"`
	RequestedByRoles []string `json:"requestedByRoles"`
	Reason           string   `json:"reason"`
	// DaysAgo is the whole Practice days from the request to now: 0 for today.
	DaysAgo   int       `json:"daysAgo"`
	CreatedAt time.Time `json:"createdAt"`
	// HasOpenInvoices says voiding this Contract asks about its Invoices too (#4433).
	HasOpenInvoices bool `json:"hasOpenInvoices"`
}

// VoidRequestsAwaitingResponse is the standard cursor-pagination envelope
// from docs/api-design.md section 4, plus the count of every open request the
// same narrowing matches.
type VoidRequestsAwaitingResponse struct {
	Items      []VoidRequestAwaitingItem `json:"items"`
	NextCursor *string                   `json:"nextCursor,omitempty"`
	HasMore    bool                      `json:"hasMore"`
	Total      int                       `json:"total"`
}

// VoidRequestsRequest is the body of the void requests read sent as a POST:
// the Doula, Mine and cursor the GET reads from its query string, plus the one
// thing it refuses there, a search.
type VoidRequestsRequest struct {
	Doula  string `json:"doula"`
	Mine   bool   `json:"mine"`
	Search string `json:"search"`
	Cursor string `json:"cursor"`
}

// VoidRequestsAwaitingHandler lists every open void request at the
// Practice, oldest first -- #971's own "sees the void requests waiting
// on them". Owner and Admin only: void itself is Owner/Admin-only (#970), so
// nobody else has anything to act on here. ?doula= and ?mine=true narrow to
// that Doula's care, as on ListContractsHandler, and a ?search is refused as
// it is there. Must be mounted behind staffauth.Middleware.
func VoidRequestsAwaitingHandler() apierr.Endpoint[VoidRequestsAwaitingResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[VoidRequestsAwaitingResponse], r *http.Request, c staffauth.Call) {
		query := r.URL.Query()
		if query.Has("search") {
			apierr.WriteError(w, msgVoidSearchInGet, http.StatusBadRequest)
			return
		}
		serveVoidRequests(w, r, c, VoidRequestsRequest{
			Doula:  query.Get("doula"),
			Mine:   query.Get("mine") == "true",
			Cursor: query.Get("cursor"),
		})
	})
}

// SearchVoidRequestsHandler is VoidRequestsAwaitingHandler with its filters,
// cursor and search in a request body, so a Client's name never reaches a URL.
// The search matches a Client's name as the Contracts list's does. It writes
// nothing. Must be mounted behind staffauth.Middleware.
func SearchVoidRequestsHandler() apierr.Endpoint[VoidRequestsAwaitingResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[VoidRequestsAwaitingResponse], r *http.Request, c staffauth.Call) {
		var req VoidRequestsRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		serveVoidRequests(w, r, c, req)
	})
}

func serveVoidRequests(w apierr.Reply[VoidRequestsAwaitingResponse], r *http.Request, c staffauth.Call, req VoidRequestsRequest) {
	ctx := r.Context()
	zone, now, ok := practiceZoneAndNow(w, r, c)
	if !ok {
		return
	}

	doulas, ok := client.DoulasParam(w, req.Doula)
	if !ok {
		return
	}
	search, ok := searchParam(w, req.Search)
	if !ok {
		return
	}
	q := voidRequestQuery{practiceID: c.PracticeID, doulas: doulas, search: search}
	if req.Mine {
		q.mine = []string{c.StaffID}
	}

	page, ok := pagecursor.FetchFrom(w, req.Cursor, pagecursor.MsgInvalidCursor, voidRequestsAwaitingPageSize,
		func(after *pagecursor.Cursor) ([]VoidRequestAwaitingItem, error) {
			return q.read(ctx, c.Tx, after, zone, now)
		},
		func(v VoidRequestAwaitingItem) (time.Time, string) { return v.CreatedAt, v.RequestID })
	if !ok {
		return
	}

	var total int
	count, args := q.countQuery()
	if err := c.Tx.QueryRowContext(ctx, count, args...).Scan(&total); err != nil { //nolint:gosec // G701: every value is bound
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	w.JSON(http.StatusOK, VoidRequestsAwaitingResponse{Items: page.Items, HasMore: page.HasMore, NextCursor: page.Next, Total: total})
}

// voidRequestQuery is the Practice's open void requests, narrowed to the care
// of the reader (mine), of any of several Doulas and of a Client name
// (search), each empty for no narrowing.
type voidRequestQuery struct {
	practiceID, search string
	mine, doulas       []string
}

// where is the narrowing the page and the count share. The care conditions
// read the Engagement as e, and the search reads the Client as cl.
func (q voidRequestQuery) where(args *[]any) string {
	bind := func(v any) string {
		*args = append(*args, v)
		return fmt.Sprintf("$%d", len(*args))
	}
	return ` WHERE cvr.practice_id = ` + bind(q.practiceID) + ` AND cvr.status = 'open'` +
		careDoulaClause(q.mine, bind) + careDoulaClause(q.doulas, bind) + clientSearchClause(q.search, args)
}

func (q voidRequestQuery) countQuery() (string, []any) {
	args := []any{}
	from := `SELECT count(*) FROM contract_void_requests cvr`
	if q.mine != nil || q.doulas != nil || q.search != "" {
		from += ` JOIN engagements e ON e.id = cvr.engagement_id`
	}
	if q.search != "" {
		from += ` JOIN clients cl ON cl.id = e.client_id`
	}
	return from + q.where(&args), args
}

// pageQuery is one page past the cursor, oldest first, and one row more.
// practice_id lives directly on contract_void_requests (00098), so the joins
// are for the Client's name and the care, not for the Practice.
func (q voidRequestQuery) pageQuery(after *pagecursor.Cursor) (string, []any) {
	args := []any{activity.DepartedStaffName}
	query := `SELECT cvr.id, cvr.contract_id, cvr.engagement_id, cl.id, cl.given_name, cl.preferred_name, cl.family_name,
	                 cvr.requested_by, COALESCE(s.name, $1), COALESCE(array_to_string(pm.roles, ','), ''), cvr.reason, cvr.created_at,
	                 EXISTS (SELECT 1 FROM invoices i WHERE i.contract_id = cvr.contract_id AND i.status = 'open')
	            FROM contract_void_requests cvr
	            JOIN engagements e ON e.id = cvr.engagement_id
	            JOIN clients cl ON cl.id = e.client_id
	            LEFT JOIN staff s ON s.id = cvr.requested_by
	            LEFT JOIN practice_memberships pm ON pm.practice_id = cvr.practice_id AND pm.staff_id = cvr.requested_by` + q.where(&args)
	if after != nil {
		query += fmt.Sprintf(` AND (cvr.created_at, cvr.id) > ($%d, $%d)`, len(args)+1, len(args)+2)
		args = append(args, after.At, after.ID)
	}
	args = append(args, voidRequestsAwaitingPageSize+1)
	return query + fmt.Sprintf(` ORDER BY cvr.created_at, cvr.id LIMIT $%d`, len(args)), args
}

func (q voidRequestQuery) read(ctx context.Context, tx *sql.Tx, after *pagecursor.Cursor, zone *time.Location, now time.Time) ([]VoidRequestAwaitingItem, error) {
	query, args := q.pageQuery(after)
	rows, err := tx.QueryContext(ctx, query, args...) //nolint:gosec // G701: every value is bound
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("contracts: list void requests awaiting: %w", err)
	}
	defer func() { _ = rows.Close() }()

	list := []VoidRequestAwaitingItem{}
	for rows.Next() {
		var item VoidRequestAwaitingItem
		var givenName string
		var preferredName, familyName sql.NullString
		var roles string
		if err := rows.Scan(&item.RequestID, &item.ContractID, &item.EngagementID, &item.ClientID,
			&givenName, &preferredName, &familyName,
			&item.RequestedByID, &item.RequestedByName, &roles, &item.Reason, &item.CreatedAt, &item.HasOpenInvoices); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("contracts: scan void request awaiting: %w", err)
		}
		item.RequestedByRoles = strings.FieldsFunc(roles, func(c rune) bool { return c == ',' })
		item.ClientName = personname.Full(givenName, preferredName.String, familyName.String)
		item.DaysAgo = practiceDaysBetween(item.CreatedAt, now, zone)
		list = append(list, item)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("contracts: iterate void requests awaiting: %w", err)
	}
	return list, nil
}
