package message

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/visitrequest"
)

const closesFormField = "closesVisitRequestId"

// msgClosesFromStaffOnly is the refusal for a Client who names a request to
// close: only the Practice answers one.
const msgClosesFromStaffOnly = "Only your practice can close a request"

// lockRequestToClose checks a create-Message request that names a Visit
// Request to close, before the Message is stored: the sender is Staff, the id
// is a UUID, and the request still waits on this Engagement. A request
// someone else answered is the 409 the screen keys on, and nothing is stored.
// It writes the refusal itself and reports whether the request may go on.
func lockRequestToClose(w http.ResponseWriter, r *http.Request, tx *sql.Tx, senderType SenderType, engagementID, requestID string) bool {
	if senderType != senderTypeStaff {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, closesFormField, msgClosesFromStaffOnly)
		return false
	}
	if !staffauth.ParseUUID(w, "Visit request", requestID) {
		return false
	}
	if err := visitrequest.Lock(r.Context(), tx, engagementID, requestID); err != nil {
		visitrequest.WriteRefusal(w, err)
		return false
	}
	return true
}

// closeRequest closes the request lockRequestToClose locked, by the Message
// just stored.
func closeRequest(ctx context.Context, tx *sql.Tx, engagementID, requestID, staffID, messageID string) error {
	practiceID, err := fetchEngagementPracticeID(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("message: close request: %w", err)
	}
	if err := visitrequest.Close(ctx, tx, practiceID, engagementID, requestID, staffID, messageID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("message: close request: %w", err)
	}
	return nil
}
