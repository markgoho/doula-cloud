// Package visitlist is the list a Client and a Doula keep for the next Visit
// (#3934). An open item names no Visit: it is on whichever Visit is next when
// the list is read. Marking it done names the Visit it was done for, where it
// stays. It is not a task list: nothing has a due date and nobody is told.
package visitlist

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
)

// MaxText is the longest an item can be; the table's CHECK says the same.
// MaxOpen is how many open items one Engagement holds.
const (
	MaxText = 200
	MaxOpen = 50
)

// The refusals a person can cause, worded for either reader.
const (
	MsgNoText     = "Enter an item"
	MsgTextLength = "Use 200 characters or fewer"
	MsgFull       = "The list is full at 50 items"
	MsgNoVisit    = "No visit is planned yet"
	MsgCareEnded  = "This care has ended"
	MsgGone       = "That item was already removed"
	MsgNotYours   = "You can change only what you added"
	MsgDone       = "That item is already done"
	MsgChanged    = "That item changed since you opened it"
)

// ComingFirst completes a query over visits v to its one next Visit: the
// soonest not over at $2, where a Visit is over once its planned end has
// passed, or its start where it has none (GLOSSARY.md, Visit; #3935).
const ComingFirst = ` AND COALESCE(v.scheduled_end_at, v.scheduled_at) >= $2
		 ORDER BY v.scheduled_at, v.id LIMIT 1`

// AddInput is the body of an add.
type AddInput struct {
	Text string `json:"text"`
}

func cleanText(w http.ResponseWriter, raw string) (string, bool) {
	text := strings.Join(strings.Fields(raw), " ")
	var msg string
	switch n := utf8.RuneCountInString(text); {
	case n == 0:
		msg = MsgNoText
	case n > MaxText:
		msg = MsgTextLength
	default:
		return text, true
	}
	apierr.WriteFieldError(w, http.StatusUnprocessableEntity, apierr.CodeInvalidArgument, "text", msg)
	return "", false
}

func internalError(w http.ResponseWriter) {
	// coverage:ignore reason: every caller reaches it only on a DB failure, which unit tests do not exercise
	apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
}

func refuse(w http.ResponseWriter, status int, code apierr.Code, message string) {
	apierr.Write(w, status, code, message, nil)
}

type standing struct {
	practiceID  string
	ended       bool
	nextVisitID string
}

func standingOf(ctx context.Context, tx *sql.Tx, engagementID string) (standing, error) {
	var s standing
	if err := tx.QueryRowContext(ctx,
		`SELECT e.practice_id, e.status = 'completed',
		        COALESCE((SELECT v.id::text FROM visits v WHERE v.engagement_id = e.id`+ComingFirst+`), '')
		   FROM engagements e WHERE e.id = $1`, engagementID, clock.Now(ctx),
	).Scan(&s.practiceID, &s.ended, &s.nextVisitID); err != nil {
		// coverage:ignore reason: the route's own gate already confirmed the Engagement
		return standing{}, fmt.Errorf("visitlist: read engagement: %w", err)
	}
	return s, nil
}

func requireOpenCare(w http.ResponseWriter, r *http.Request, tx *sql.Tx, engagementID string) (standing, bool) {
	s, err := standingOf(r.Context(), tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return s, false
	}
	if s.ended {
		refuse(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgCareEnded)
		return s, false
	}
	return s, true
}

// add writes one item for staffID, or for the Client when it is nil, and
// returns its id. It has answered the request itself when it refuses.
func add(w http.ResponseWriter, r *http.Request, tx *sql.Tx, engagementID string, staffID *string, actor activity.Actor) (itemID string, ok bool) {
	ctx := r.Context()
	s, ok := requireOpenCare(w, r, tx, engagementID)
	if !ok {
		return "", false
	}
	if s.nextVisitID == "" {
		refuse(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgNoVisit)
		return "", false
	}
	var in AddInput
	if !apierr.DecodeJSON(w, r, &in) {
		return "", false
	}
	text, ok := cleanText(w, in.Text)
	if !ok {
		return "", false
	}
	err := tx.QueryRowContext(ctx,
		`INSERT INTO visit_list_items (practice_id, engagement_id, body, added_at, added_by_staff_id)
		 SELECT $1, $2, $3, $4, $5
		  WHERE (SELECT count(*) FROM visit_list_items WHERE engagement_id = $2 AND done_at IS NULL) < $6
		 RETURNING id`,
		s.practiceID, engagementID, text, clock.Now(ctx), staffID, MaxOpen,
	).Scan(&itemID)
	if errors.Is(err, sql.ErrNoRows) {
		refuse(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgFull)
		return "", false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return "", false
	}
	return itemID, record(w, r, tx, s, engagementID, itemID, s.nextVisitID, activity.ActionVisitListItemAdded, actor)
}

// record writes the Engagement's Activity entry for an act on an item. It
// names the item and the Visit, and never the item's words. It scopes the
// transaction to the Practice, so it is a Client's act's last statement but
// for reading the answer back.
func record(w http.ResponseWriter, r *http.Request, tx *sql.Tx, s standing, engagementID, itemID, visitID string, action activity.EngagementAction, actor activity.Actor) bool {
	opts := []activity.RecordOption{activity.ScopedTo(s.practiceID), activity.About(activity.DiffKeyVisitListItemID, itemID)}
	if visitID != "" {
		opts = append(opts, activity.About(activity.DiffKeyVisitID, visitID))
	}
	if err := activity.Record(r.Context(), tx, activity.Entry{
		PracticeID:  s.practiceID,
		SubjectKind: activity.SubjectEngagement,
		SubjectID:   engagementID,
		Action:      string(action),
		Actor:       actor,
	}, opts...); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return false
	}
	return true
}

type row struct {
	id, text    string
	addedAt     time.Time
	staffID     sql.NullString
	staffName   sql.NullString
	doneAt      *time.Time
	doneBy      sql.NullString
	doneVisitID string
	given       string
	preferred   sql.NullString
	family      sql.NullString
}

const rowSelect = `SELECT i.id, i.body, i.added_at, i.added_by_staff_id::text, a.name, i.done_at, d.name, COALESCE(i.done_visit_id::text, ''),
	       c.given_name, c.preferred_name, c.family_name
	  FROM visit_list_items i
	  JOIN engagements e ON e.id = i.engagement_id
	  JOIN clients c ON c.id = e.client_id
	  LEFT JOIN staff a ON a.id = i.added_by_staff_id
	  LEFT JOIN staff d ON d.id = i.done_by_staff_id
	 WHERE i.engagement_id = $1 AND `

func readRows(ctx context.Context, tx *sql.Tx, where string, args ...any) ([]row, error) {
	rows, err := tx.QueryContext(ctx, rowSelect+where+` ORDER BY i.done_at IS NOT NULL, i.added_at, i.id`, args...)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("visitlist: read items: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var out []row
	for rows.Next() {
		var i row
		if err := rows.Scan(&i.id, &i.text, &i.addedAt, &i.staffID, &i.staffName, &i.doneAt, &i.doneBy, &i.doneVisitID,
			&i.given, &i.preferred, &i.family); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("visitlist: scan item: %w", err)
		}
		out = append(out, i)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("visitlist: read items: %w", err)
	}
	return out, nil
}

const oneItem = `i.id = $2`

func readOne(ctx context.Context, tx *sql.Tx, engagementID, itemID string) (item row, found bool, err error) {
	rows, err := readRows(ctx, tx, oneItem, engagementID, itemID)
	if err != nil || len(rows) == 0 {
		return row{}, false, err
	}
	return rows[0], true, nil
}
