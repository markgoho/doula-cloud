package consultationrequest

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/staffauth"
)

// pageSize is the fixed number of requests per page, as
// engagementrequest's inbox has.
const pageSize = 30

// ListItem is the whole of one waiting request: who sent it, how to reach
// them, what they wrote, when it arrived and the day it will be deleted.
// The Overview deals with a request in its panel, so the list carries all
// the request's own page shows while it waits (#3604). Phone and message
// are absent when the person left them blank.
type ListItem struct {
	RequestID  string    `json:"requestId"`
	Name       string    `json:"name"`
	Email      string    `json:"email"`
	Phone      *string   `json:"phone,omitempty"`
	Message    *string   `json:"message,omitempty"`
	ReceivedAt time.Time `json:"receivedAt"`
	DeleteOn   time.Time `json:"deleteOn"`
	// RepliedAt and RepliedByName are set once a Staff member has recorded
	// that someone replied (#3608). The request keeps waiting and keeps its
	// deletion day.
	RepliedAt     *time.Time `json:"repliedAt,omitempty"`
	RepliedByName *string    `json:"repliedByName,omitempty"`
}

// ListResponse is the standard cursor-pagination envelope.
type ListResponse struct {
	Items      []ListItem `json:"items"`
	NextCursor *string    `json:"nextCursor,omitempty"`
	HasMore    bool       `json:"hasMore"`
}

// ListHandler lists the requests still waiting, the one that will be
// deleted soonest first: this is a queue of requests to answer, not a
// feed, and the oldest has the least time left. Decided and expired
// requests never appear. With unreplied=true, the ones a Staff member has
// recorded a reply to are left out too, which is what the Overview reads so
// that a page of replied requests cannot hide a newer one nobody has
// answered. Owner and Admin only, declared at the mount.
func ListHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		page, ok := pagecursor.Fetch(w, r, "This page of the list can't be found. Load the list again.", pageSize,
			func(after *pagecursor.Cursor) ([]ListItem, error) {
				return listWaiting(r.Context(), c.Tx, c.PracticeID, r.URL.Query().Get("unreplied") == "true", after)
			},
			func(v ListItem) (time.Time, string) { return v.ReceivedAt, v.RequestID })
		if !ok {
			return
		}
		w.JSON(http.StatusOK, ListResponse{Items: page.Items, HasMore: page.HasMore, NextCursor: page.Next})
	})
}

func listWaiting(ctx context.Context, tx *sql.Tx, practiceID string, unrepliedOnly bool, after *pagecursor.Cursor) ([]ListItem, error) {
	query := `SELECT r.id, r.name, r.email, r.phone, r.message, r.received_at, r.replied_at, rs.name
	            FROM consultation_requests r
	            LEFT JOIN staff rs ON rs.id = r.replied_by_staff_id
	           WHERE r.practice_id = $1 AND r.state = 'waiting'`
	args := []any{practiceID}
	if unrepliedOnly {
		query += ` AND r.replied_at IS NULL`
	}
	if after != nil {
		query += ` AND (r.received_at, r.id) > ($2, $3) ORDER BY r.received_at, r.id LIMIT $4`
		args = append(args, after.At, after.ID, pageSize+1)
	} else {
		query += ` ORDER BY r.received_at, r.id LIMIT $2`
		args = append(args, pageSize+1)
	}

	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("consultationrequest: list waiting: %w", err)
	}
	defer func() { _ = rows.Close() }()

	list := []ListItem{}
	for rows.Next() {
		var (
			item           ListItem
			phone, message sql.NullString
			repliedAt      sql.NullTime
			repliedByName  sql.NullString
		)
		if err := rows.Scan(&item.RequestID, &item.Name, &item.Email, &phone, &message, &item.ReceivedAt, &repliedAt, &repliedByName); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("consultationrequest: scan waiting: %w", err)
		}
		item.Phone, item.Message = ptr(phone), ptr(message)
		item.DeleteOn = item.ReceivedAt.Add(RetentionPeriod)
		if repliedAt.Valid {
			item.RepliedAt = &repliedAt.Time
			by := staffNameOrDeparted(repliedByName)
			item.RepliedByName = &by
		}
		list = append(list, item)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("consultationrequest: iterate waiting: %w", err)
	}
	return list, nil
}
