package visitrequest

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
)

// Lock takes the waiting request requestID on engagementID for the rest of
// the transaction, so two people answering at once take turns and the second
// meets ErrNotWaiting. ErrNotFound is a request that is not on this
// Engagement at all.
func Lock(ctx context.Context, tx *sql.Tx, engagementID, requestID string) error {
	var state string
	err := tx.QueryRowContext(ctx,
		`SELECT state::text FROM visit_requests WHERE id = $1 AND engagement_id = $2 FOR UPDATE`,
		requestID, engagementID,
	).Scan(&state)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("visitrequest: lock request: %w", err)
	}
	if state != StateWaiting {
		return ErrNotWaiting
	}
	return nil
}

// WriteRefusal answers the error Lock returned: ErrNotFound with 404,
// ErrNotWaiting with the 409 a screen keys on, and anything else, a database
// failure, with a 500.
func WriteRefusal(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		apierr.WriteError(w, MsgNotFound, http.StatusNotFound)
	case errors.Is(err, ErrNotWaiting):
		apierr.Write(w, http.StatusConflict, apierr.CodeVisitRequestNotWaiting, MsgStaffGone, nil)
	default:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
	}
}

// Answer ends the locked request as answered by the Visit visitID that
// staffID has just added, records who did it and queues the Client's
// Practice Notification. Call Lock first, in the same transaction.
func Answer(ctx context.Context, tx *sql.Tx, practiceID, engagementID, requestID, staffID, visitID string) error {
	now := clock.Now(ctx)
	if _, err := tx.ExecContext(ctx,
		`UPDATE visit_requests
		    SET state = 'added', ended_at = $2, ended_by_staff_id = $3, visit_id = $4
		  WHERE id = $1 AND state = 'waiting'`,
		requestID, now, staffID, visitID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("visitrequest: answer request: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO visit_request_notice_outbox (practice_id, request_id, triggered_by_staff_id, next_attempt_at, created_at)
		 VALUES ($1, $2, $3, $4, $4)
		 ON CONFLICT (request_id) WHERE status = 'pending' DO NOTHING`,
		practiceID, requestID, staffID, now,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("visitrequest: queue client notice: %w", err)
	}
	return record(ctx, tx, practiceID, engagementID, requestID, activity.ActionVisitRequestAnswered,
		activity.StaffActor(staffID), activity.About(activity.DiffKeyVisitID, visitID))
}

// QueueAdded queues the Client's one Practice Notification that staffID added
// visitIDs to engagementID in one act (#3936), however many there are.
func QueueAdded(ctx context.Context, tx *sql.Tx, practiceID, engagementID, staffID string, visitIDs []string) error {
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO visit_request_notice_outbox (practice_id, engagement_id, visit_ids, triggered_by_staff_id, next_attempt_at, created_at)
		 VALUES ($1, $2, $3::uuid[], $4, $5, $5)`,
		practiceID, engagementID, visitIDs, staffID, clock.Now(ctx),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("visitrequest: queue client notice of several visits: %w", err)
	}
	return nil
}

// Close ends the locked request without a Visit, because staffID replied to
// it with the Message messageID. Call Lock first, in the same transaction.
func Close(ctx context.Context, tx *sql.Tx, practiceID, engagementID, requestID, staffID, messageID string) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE visit_requests
		    SET state = 'closed', ended_at = $2, ended_by_staff_id = $3, closing_message_id = $4
		  WHERE id = $1 AND state = 'waiting'`,
		requestID, clock.Now(ctx), staffID, messageID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("visitrequest: close request: %w", err)
	}
	return record(ctx, tx, practiceID, engagementID, requestID, activity.ActionVisitRequestClosed, activity.StaffActor(staffID))
}

// CloseOnCompletion closes the Engagement's waiting request, if any, when
// care is completed: nothing is left to answer. It is not an Act on the
// Client's record, as completing is not.
func CloseOnCompletion(ctx context.Context, tx *sql.Tx, practiceID, engagementID, staffID string) error {
	var requestID string
	err := tx.QueryRowContext(ctx,
		`UPDATE visit_requests SET state = 'closed', ended_at = $2, ended_by_staff_id = $3
		  WHERE engagement_id = $1 AND state = 'waiting'
		  RETURNING id`,
		engagementID, clock.Now(ctx), staffID,
	).Scan(&requestID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("visitrequest: close request on completion: %w", err)
	}
	return record(ctx, tx, practiceID, engagementID, requestID, activity.ActionVisitRequestClosed, activity.StaffActor(staffID))
}
