package consultationrequest

import (
	"database/sql"
	"errors"
	"net/http"
	"strings"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
)

// MsgAlreadyDecided is the 409 a second act on one request gets.
const MsgAlreadyDecided = "This request was already decided"

// lockActionable locks the request the path names and answers the refusal
// itself, so a caller that gets false has already written its response.
func lockActionable(w http.ResponseWriter, r *http.Request, c staffauth.Call) bool {
	if _, err := LockWaiting(r.Context(), c.Tx, c.PracticeID, c.ID("requestId")); err != nil {
		if !WriteNotActionable(w, err) {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		}
		return false
	}
	return true
}

// WriteNotActionable answers the refusal LockWaiting returned, and reports
// whether err was one: a 404 for a request that is not at this Practice,
// a 409 for one that was already decided.
func WriteNotActionable(w http.ResponseWriter, err error) bool {
	switch {
	case errors.Is(err, ErrNotFound):
		apierr.WriteError(w, MsgNotFound, http.StatusNotFound)
	case errors.Is(err, ErrNotWaiting):
		apierr.WriteError(w, MsgAlreadyDecided, http.StatusConflict)
	default:
		// coverage:ignore reason: only a DB failure reaches here, which the callers answer with their own 500
		return false
	}
	return true
}

// DismissRequest is the body of a dismissal.
type DismissRequest struct {
	Reason string `json:"reason"`
}

// DismissResponse is the request's new state.
type DismissResponse struct {
	RequestID string `json:"requestId"`
	State     string `json:"state"`
}

// dismissedDiff is the Activity row's diff for a dismissal: the reason and
// nothing the request held.
type dismissedDiff struct {
	Reason string `json:"reason"`
}

// DismissHandler dismisses a waiting request with one of the five reasons.
// It deletes the name, the contact details and the message in the same
// UPDATE that records who and when, keeps the row, and sends nobody
// anything. Owner and Admin only, declared at the mount.
func DismissHandler() http.Handler {
	return staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
		var body DismissRequest
		if !apierr.DecodeJSON(w, r, &body) {
			return
		}
		reason := strings.TrimSpace(body.Reason)
		if !IsDismissalReason(reason) {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "reason", MsgReasonNeeded)
			return
		}

		requestID := c.ID("requestId")
		if !lockActionable(w, r, c) {
			return
		}
		now := clock.Now(r.Context())
		if _, err := c.Tx.ExecContext(r.Context(),
			`UPDATE consultation_requests
			    SET state = 'dismissed', decided_at = $3, decided_by_staff_id = $4, dismissal_reason = $5,
			        details_removed_at = $3,
			        name = NULL, email = NULL, phone = NULL, message = NULL, dedupe_digest = NULL
			  WHERE id = $1 AND practice_id = $2 AND state = 'waiting'`,
			requestID, c.PracticeID, now, c.StaffID, reason,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			_ = c.Tx.Rollback()
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := record(r.Context(), c.Tx, c.PracticeID, requestID, c.StaffID,
			activity.ActionConsultationRequestDismissed, dismissedDiff{Reason: reason}, now); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			_ = c.Tx.Rollback()
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, DismissResponse{RequestID: requestID, State: StateDismissed})
	}, staffauth.PathID("request", "requestId"))
}

// LinkRequest is the body of "Use the existing Client".
type LinkRequest struct {
	ClientID string `json:"clientId"`
}

// LinkResponse is the request's new state and the Client it now belongs to.
type LinkResponse struct {
	RequestID string `json:"requestId"`
	State     string `json:"state"`
	ClientID  string `json:"clientId"`
}

// LinkHandler adds a waiting request to a Client the Practice already has,
// creating none: the duplicate page's "Use the existing Client". Owner and
// Admin only, declared at the mount.
func LinkHandler() http.Handler {
	return staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
		var body LinkRequest
		if !apierr.DecodeJSON(w, r, &body) {
			return
		}
		if !staffauth.ParseUUID(w, "client", body.ClientID) {
			return
		}

		requestID := c.ID("requestId")
		if !lockActionable(w, r, c) {
			return
		}
		var live bool
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT true FROM clients WHERE id = $1 AND practice_id = $2 AND standing = 'live' AND merged_into IS NULL`,
			body.ClientID, c.PracticeID,
		).Scan(&live)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, "Client not found", http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if err := MarkAdded(r.Context(), c.Tx, c.PracticeID, requestID, body.ClientID, c.StaffID, clock.Now(r.Context())); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			_ = c.Tx.Rollback()
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, LinkResponse{RequestID: requestID, State: StateAdded, ClientID: body.ClientID})
	}, staffauth.PathID("request", "requestId"))
}
