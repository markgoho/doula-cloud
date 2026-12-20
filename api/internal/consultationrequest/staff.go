package consultationrequest

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"slices"
	"time"

	"doula-cloud/api/internal/activity"
)

// RetentionPeriod is how long a request that nobody decided is kept: the
// date it will be deleted is fixed at receipt and stated on both screens
// (ADR-0070, ADR-0043).
const RetentionPeriod = 90 * 24 * time.Hour

// State is what a request's state column holds (00187).
type State string

// DismissalReason is one of the five reasons a Staff member may give.
type DismissalReason string

// The states a request is in.
const (
	StateWaiting   State = "waiting"
	StateAdded     State = "added"
	StateDismissed State = "dismissed"
	StateExpired   State = "expired"
)

// The five reasons a Staff member may give for dismissing a request, the
// consultation_request_dismissal_reason enum (00187).
const (
	ReasonNotARealRequest DismissalReason = "not_a_real_request"
	ReasonDuplicate       DismissalReason = "duplicate"
	ReasonNotGoingAhead   DismissalReason = "not_going_ahead"
	ReasonCouldNotReach   DismissalReason = "could_not_reach"
	ReasonAskedToDelete   DismissalReason = "asked_to_be_deleted"
)

var dismissalReasons = []DismissalReason{
	ReasonNotARealRequest, ReasonDuplicate, ReasonNotGoingAhead, ReasonCouldNotReach, ReasonAskedToDelete,
}

// IsDismissalReason reports whether reason is one of the five.
func IsDismissalReason(reason string) bool {
	return slices.Contains(dismissalReasons, DismissalReason(reason))
}

// Messages a refusal carries, in the words the screens print.
const (
	MsgReasonNeeded      = "Choose why you are dismissing this request"
	MsgNotFound          = "Consultation request not found"
	MsgNeedsOwnerOrAdmin = "Only an Owner or an Admin can add a Consultation Request as a Client."
)

var (
	// ErrNotFound is a request that does not exist at this Practice.
	ErrNotFound = errors.New("consultationrequest: not found")
	// ErrNotWaiting is a request that was already decided or expired.
	ErrNotWaiting = errors.New("consultationrequest: not waiting")
)

// Waiting is what a request that still waits holds, read under a row
// lock so the act that follows is the only one.
type Waiting struct {
	Name  string
	Email string
	Phone string
}

// LockWaiting reads the waiting request requestID at practiceID and locks
// its row for the rest of the transaction: two acts on one request take
// turns, and the second finds it decided. ErrNotFound when no such request
// is visible at the Practice, ErrNotWaiting when it was already decided.
func LockWaiting(ctx context.Context, tx *sql.Tx, practiceID, requestID string) (Waiting, error) {
	var state State
	var name, email, phone sql.NullString
	err := tx.QueryRowContext(ctx,
		`SELECT state::text, name, email, phone
		   FROM consultation_requests
		  WHERE id = $1 AND practice_id = $2
		    FOR UPDATE`,
		requestID, practiceID,
	).Scan(&state, &name, &email, &phone)
	if errors.Is(err, sql.ErrNoRows) {
		return Waiting{}, ErrNotFound
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Waiting{}, fmt.Errorf("consultationrequest: lock request: %w", err)
	}
	if state != StateWaiting {
		return Waiting{}, ErrNotWaiting
	}
	return Waiting{Name: name.String, Email: email.String, Phone: phone.String}, nil
}

// MarkAdded records that a Staff member added the request as clientID,
// whether she created that Client or chose one already on file: the
// request's name, email and phone, which now live on the Client's record
// and nowhere else, are removed. The message stays. It writes the
// Activity row the request's page reads who and when from. The caller has
// locked the request with LockWaiting.
func MarkAdded(ctx context.Context, tx *sql.Tx, practiceID, requestID, clientID, staffID string, now time.Time) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE consultation_requests
		    SET state = 'added', decided_at = $3, decided_by_staff_id = $4, client_id = $5,
		        name = NULL, email = NULL, phone = NULL, dedupe_digest = NULL
		  WHERE id = $1 AND practice_id = $2 AND state = 'waiting'`,
		requestID, practiceID, now, staffID, clientID,
	); err != nil {
		return fmt.Errorf("consultationrequest: mark added: %w", err)
	}
	return record(ctx, tx, practiceID, requestID, staffID, activity.ActionConsultationRequestAdded, addedDiff{ClientID: clientID}, now)
}

// addedDiff is the Activity row's diff for an add: the Client the request
// became, never a detail the request held.
type addedDiff struct {
	ClientID string `json:"clientId"`
}

func record(ctx context.Context, tx *sql.Tx, practiceID, requestID, staffID string, action activity.ConsultationRequestAction, diff any, now time.Time) error {
	diffJSON, err := json.Marshal(diff)
	if err != nil {
		// coverage:ignore reason: a diff struct of strings always marshals cleanly, not exercised by unit tests
		return fmt.Errorf("consultationrequest: marshal %s diff: %w", action, err)
	}
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID:  practiceID,
		SubjectKind: activity.SubjectConsultationRequest,
		SubjectID:   requestID,
		Action:      string(action),
		Diff:        diffJSON,
		Actor:       activity.StaffActor(staffID),
		CreatedAt:   now,
	}); err != nil {
		return fmt.Errorf("consultationrequest: record %s: %w", action, err)
	}
	return nil
}
