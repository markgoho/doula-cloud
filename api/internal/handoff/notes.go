package handoff

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/staffauth"
)

const (
	bodyMaxChars  = 2000
	pageSize      = 30
	msgBodyNeeded = "Write something in the note before you save it."
	msgNotFound   = "engagement not found"
)

// Note is one handoff note. It is never changed or removed.
type Note struct {
	ID         string    `json:"id"`
	Body       string    `json:"body"`
	AuthorName string    `json:"authorName"`
	AuthorID   string    `json:"authorId"`
	CreatedAt  time.Time `json:"createdAt"`
}

// ListResponse is one page of an Engagement's handoff notes, newest first.
type ListResponse struct {
	Items      []Note  `json:"items"`
	NextCursor *string `json:"nextCursor,omitempty"`
	HasMore    bool    `json:"hasMore"`
}

// CreateRequest is the note's words.
type CreateRequest struct {
	Body string `json:"body"`
}

func msgBodyTooLong(chars int) string {
	return fmt.Sprintf("A handoff note can be up to %d characters. Yours is %d over, so shorten it and save again.", bodyMaxChars, chars-bodyMaxChars)
}

// ListHandler reads an Engagement's handoff notes, thirty a page.
func ListHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		after, ok := pagecursor.FromQuery(w, r, decodeCursor, pagecursor.MsgInvalidCursor)
		if !ok {
			return
		}
		page, err := readPage(r.Context(), c, after)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, page)
	}, staffauth.EngagementReach(msgNotFound))
}

// CreateHandler leaves a handoff note on an Engagement. Whoever reaches the
// Engagement may, the rule a Visit's notes follow (ADR-0008).
func CreateHandler() apierr.Endpoint[Note] {
	return staffauth.HandlerOf(func(w apierr.Reply[Note], r *http.Request, c staffauth.Call) {
		if !clientstanding.ActAddHandoffNote.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
			return
		}
		var req CreateRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		body := strings.TrimSpace(req.Body)
		if body == "" {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "body", msgBodyNeeded)
			return
		}
		if chars := utf8.RuneCountInString(body); chars > bodyMaxChars {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "body", msgBodyTooLong(chars))
			return
		}
		note, err := addNote(r.Context(), c, body)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusCreated, note)
	}, staffauth.EngagementReach(msgNotFound))
}

func addNote(ctx context.Context, c staffauth.Call, body string) (Note, error) {
	now := clock.Now(ctx).UTC().Truncate(time.Microsecond)
	note := Note{Body: body, AuthorID: c.StaffID, CreatedAt: now}
	if err := c.Tx.QueryRowContext(ctx,
		`WITH added AS (
		     INSERT INTO engagement_handoff_notes (practice_id, engagement_id, author_staff_id, body, created_at)
		     VALUES ($1, $2, $3, $4, $5) RETURNING id
		 )
		 SELECT added.id, s.name FROM added, staff s WHERE s.id = $3`,
		c.PracticeID, c.EngagementID, c.StaffID, body, now,
	).Scan(&note.ID, &note.AuthorName); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Note{}, fmt.Errorf("handoff: add note: %w", err)
	}
	if err := activity.Record(ctx, c.Tx, activity.Entry{
		PracticeID:  c.PracticeID,
		SubjectKind: activity.SubjectEngagement,
		SubjectID:   c.EngagementID,
		Action:      string(activity.ActionHandoffNoteAdded),
		Diff:        jsontext.Value("{}"),
		Actor:       activity.StaffActor(c.StaffID),
		CreatedAt:   now,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Note{}, fmt.Errorf("handoff: record activity: %w", err)
	}
	return note, nil
}

func decodeCursor(s string) (pagecursor.Cursor, error) {
	cur, err := pagecursor.Decode(s)
	if err != nil {
		return cur, fmt.Errorf("handoff: cursor: %w", err)
	}
	if _, err := uuid.Parse(cur.ID); err != nil {
		return cur, fmt.Errorf("handoff: cursor: %w", err)
	}
	return cur, nil
}

func readPage(ctx context.Context, c staffauth.Call, after *pagecursor.Cursor) (ListResponse, error) {
	var afterAt, afterID any
	if after != nil {
		afterAt, afterID = after.At, after.ID
	}
	rows, err := c.Tx.QueryContext(ctx,
		`SELECT n.id, n.body, n.author_staff_id, s.name, n.created_at
		   FROM engagement_handoff_notes n LEFT JOIN staff s ON s.id = n.author_staff_id
		  WHERE n.practice_id = $1 AND n.engagement_id = $2
		    AND ($3::timestamptz IS NULL OR (n.created_at, n.id) < ($3::timestamptz, $4::uuid))
		  ORDER BY n.created_at DESC, n.id DESC LIMIT $5`,
		c.PracticeID, c.EngagementID, afterAt, afterID, pageSize+1)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return ListResponse{}, fmt.Errorf("handoff: read notes: %w", err)
	}
	defer func() { _ = rows.Close() }()

	page := ListResponse{Items: []Note{}}
	for rows.Next() {
		var n Note
		var name sql.NullString
		if err := rows.Scan(&n.ID, &n.Body, &n.AuthorID, &name, &n.CreatedAt); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return ListResponse{}, fmt.Errorf("handoff: scan note: %w", err)
		}
		n.AuthorName = activity.DepartedStaffName
		if name.Valid {
			n.AuthorName = name.String
		}
		page.Items = append(page.Items, n)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return ListResponse{}, fmt.Errorf("handoff: iterate notes: %w", err)
	}
	if len(page.Items) > pageSize {
		page.Items = page.Items[:pageSize]
		page.HasMore = true
		last := page.Items[pageSize-1]
		next := pagecursor.Encode(last.CreatedAt, last.ID)
		page.NextCursor = &next
	}
	return page, nil
}
