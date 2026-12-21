package consultationrequest

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
)

// ReplyResponse is the request's reply mark after an act: who replied and
// when, absent once the mark is taken back.
type ReplyResponse struct {
	RequestID string     `json:"requestId"`
	RepliedAt *time.Time `json:"repliedAt,omitempty"`
}

// replyMark is who recorded a reply and when, read under the request's row
// lock.
type replyMark struct {
	byID, byName string
	at           time.Time
	isSet        bool
}

// lockReplyMark locks the waiting request the path names and reads its
// reply mark, so two Staff members pressing at once take turns and the
// second finds the first's mark. ErrNotFound and ErrNotWaiting as
// LockWaiting.
func lockReplyMark(ctx context.Context, tx *sql.Tx, practiceID, requestID string) (replyMark, error) {
	var (
		state        State
		byID, byName sql.NullString
		repliedAt    sql.NullTime
	)
	err := tx.QueryRowContext(ctx,
		`SELECT r.state::text, r.replied_by_staff_id::text, r.replied_at, s.name
		   FROM consultation_requests r
		   LEFT JOIN staff s ON s.id = r.replied_by_staff_id
		  WHERE r.id = $1 AND r.practice_id = $2
		    FOR UPDATE OF r`,
		requestID, practiceID,
	).Scan(&state, &byID, &repliedAt, &byName)
	if errors.Is(err, sql.ErrNoRows) {
		return replyMark{}, ErrNotFound
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return replyMark{}, fmt.Errorf("consultationrequest: lock reply mark: %w", err)
	}
	if state != StateWaiting {
		return replyMark{}, ErrNotWaiting
	}
	return replyMark{isSet: repliedAt.Valid, at: repliedAt.Time, byID: byID.String, byName: staffNameOrDeparted(byName)}, nil
}

// staffNameOrDeparted is a Staff member's name, or what a reader says of
// one whose login is gone.
func staffNameOrDeparted(name sql.NullString) string {
	if name.Valid {
		return name.String
	}
	return activity.DepartedStaffName
}

// DetailRepliedByName is the key of the refusal's details that names who
// replied first, so a screen can tell that refusal from any other 409.
const DetailRepliedByName = "repliedByName"

// MsgAlreadyReplied is the 409 the second of two Staff members marking one
// request as replied gets: the first is kept, and the second is told who
// it was.
func MsgAlreadyReplied(by string) string {
	return by + " already marked this request as replied"
}

// lockForReply locks the request and answers the refusal itself, so a
// caller that gets false has already written its response.
func lockForReply(w http.ResponseWriter, r *http.Request, c staffauth.Call) (replyMark, bool) {
	mark, err := lockReplyMark(r.Context(), c.Tx, c.PracticeID, c.ID("requestId"))
	if err != nil {
		if !WriteNotActionable(w, err) {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		}
		return replyMark{}, false
	}
	return mark, true
}

func failTransaction(w http.ResponseWriter, c staffauth.Call) {
	_ = c.Tx.Rollback()
	apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
}

// applyReply sets the reply mark to the caller and now, or clears it, and
// records which in the Activity trail. The caller has locked the request.
func applyReply(w http.ResponseWriter, r *http.Request, c staffauth.Call, isReplying bool) {
	requestID := c.ID("requestId")
	now := clock.Now(r.Context())
	var at, by any
	action := activity.ActionConsultationRequestReplyUndone
	resp := ReplyResponse{RequestID: requestID}
	if isReplying {
		at, by, action, resp.RepliedAt = now, c.StaffID, activity.ActionConsultationRequestReplied, &now
	}
	if _, err := c.Tx.ExecContext(r.Context(),
		`UPDATE consultation_requests SET replied_at = $3, replied_by_staff_id = $4
		  WHERE id = $1 AND practice_id = $2 AND state = 'waiting'`,
		requestID, c.PracticeID, at, by,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		failTransaction(w, c)
		return
	}
	if err := record(r.Context(), c.Tx, c.PracticeID, requestID, c.StaffID, action, struct{}{}, now); err != nil {
		failTransaction(w, c)
		return
	}
	apierr.WriteJSON(w, http.StatusOK, resp)
}

// ReplyHandler records that the caller replied to a waiting request. The
// request keeps waiting and its deletion day does not move. A second press
// by the same person changes nothing and answers the same; a press by
// another is a 409 naming the first. Owner and Admin only, declared at the
// mount.
func ReplyHandler() apierr.Endpoint[ReplyResponse] { return replyHandler(true) }

// UnreplyHandler takes the reply mark back, whoever put it there: a request
// that nobody has replied to is the state it leaves, so taking it back from
// one that has no mark changes nothing and answers the same. Owner and
// Admin only, declared at the mount.
func UnreplyHandler() apierr.Endpoint[ReplyResponse] { return replyHandler(false) }

func replyHandler(isReplying bool) apierr.Endpoint[ReplyResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ReplyResponse], r *http.Request, c staffauth.Call) {
		mark, ok := lockForReply(w, r, c)
		if !ok {
			return
		}
		switch {
		case isReplying && mark.isSet && mark.byID != c.StaffID:
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, MsgAlreadyReplied(mark.byName),
				map[string]string{DetailRepliedByName: mark.byName})
		case isReplying && mark.isSet:
			w.JSON(http.StatusOK, ReplyResponse{RequestID: c.ID("requestId"), RepliedAt: &mark.at})
		case !isReplying && !mark.isSet:
			w.JSON(http.StatusOK, ReplyResponse{RequestID: c.ID("requestId")})
		default:
			applyReply(w, r, c, isReplying)
		}
	}, staffauth.PathID("request", "requestId"))
}
