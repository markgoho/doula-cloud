package client

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
)

// msgNotYoursToAdd is what a contractor Doula reads from every write that
// would add a Client (ADR-0017).
const msgNotYoursToAdd = "You contract for this Practice, so you cannot add a Client here. Work reaches you as an Offer."

// DraftRequest is what the Add a Client form holds, unchecked: a draft is
// allowed to be wrong. Email and phone are left out of one that adds a
// Consultation Request, which holds them (#3177).
type DraftRequest struct {
	GivenName             string `json:"givenName"`
	FamilyName            string `json:"familyName"`
	PreferredName         string `json:"preferredName"`
	Email                 string `json:"email"`
	Phone                 string `json:"phone"`
	ConsultationRequestID string `json:"consultationRequestId,omitempty"`
}

// Draft is one Add a Client form its reader has not saved yet (#1715).
type Draft struct {
	ID string `json:"id"`
	DraftRequest
	// RequestName is the name on the Consultation Request, as its sender typed it.
	RequestName string    `json:"requestName,omitempty"`
	StartedAt   time.Time `json:"startedAt"`
	ChangedAt   time.Time `json:"changedAt"`
}

// DraftsResponse is every form the reader has not saved at the Practice,
// newest first. It is not paged: it is one person's own unfinished work.
type DraftsResponse struct {
	Items []Draft `json:"items"`
}

func refuseContractor(w http.ResponseWriter, c staffauth.Call) bool {
	if !c.Reader.IsAmbientContractor() {
		return false
	}
	apierr.WriteError(w, msgNotYoursToAdd, http.StatusForbidden)
	return true
}

// DraftsHandler lists the reader's own drafts. The client_drafts_own policy
// is what keeps another Staff member's out.
func DraftsHandler() apierr.Endpoint[DraftsResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[DraftsResponse], r *http.Request, c staffauth.Call) {
		if refuseContractor(w, c) {
			return
		}
		items, err := listDrafts(r.Context(), c.Tx, c.PracticeID, c.StaffID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, DraftsResponse{Items: items})
	})
}

func listDrafts(ctx context.Context, tx *sql.Tx, practiceID, staffID string) ([]Draft, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT d.id, d.given_name, d.family_name, d.preferred_name,
		        COALESCE(q.email, d.email), COALESCE(q.phone, d.phone),
		        COALESCE(d.consultation_request_id::text, ''), COALESCE(q.name, ''), d.started_at, d.changed_at
		   FROM client_drafts d LEFT JOIN consultation_requests q ON q.id = d.consultation_request_id
		  WHERE d.practice_id = $1 AND d.staff_id = $2 ORDER BY d.changed_at DESC, d.id`, practiceID, staffID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: list drafts: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := []Draft{}
	for rows.Next() {
		var d Draft
		if err := rows.Scan(&d.ID, &d.GivenName, &d.FamilyName, &d.PreferredName, &d.Email, &d.Phone,
			&d.ConsultationRequestID, &d.RequestName, &d.StartedAt, &d.ChangedAt); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return nil, fmt.Errorf("client: scan draft: %w", err)
		}
		items = append(items, d)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: list drafts: %w", err)
	}
	return items, nil
}

// SaveDraftHandler keeps what the form holds now, under the id the form gave
// itself. The one who started it and when never change.
func SaveDraftHandler() apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		if refuseContractor(w, c) {
			return
		}
		var req DraftRequest
		if !apierr.DecodeJSON(w, r, &req) || !draftOfRequest(w, r, c, &req) {
			return
		}
		if _, err := c.Tx.ExecContext(r.Context(),
			`INSERT INTO client_drafts (practice_id, staff_id, id, given_name, family_name, preferred_name, email, phone,
			                            consultation_request_id, started_at, changed_at)
			 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, '')::uuid, $10, $10)
			 ON CONFLICT (practice_id, staff_id, id) DO UPDATE
			    SET given_name = EXCLUDED.given_name, family_name = EXCLUDED.family_name,
			        preferred_name = EXCLUDED.preferred_name, email = EXCLUDED.email, phone = EXCLUDED.phone,
			        consultation_request_id = EXCLUDED.consultation_request_id, changed_at = EXCLUDED.changed_at`,
			c.PracticeID, c.StaffID, c.ID("draftId"), req.GivenName, req.FamilyName, req.PreferredName, req.Email, req.Phone,
			req.ConsultationRequestID, clock.Now(r.Context())); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}, staffauth.PathID("draft", "draftId"))
}

// draftOfRequest holds a draft of a Consultation Request to what the save
// itself asks (takeRequestContact): an Owner or an Admin, a request that
// still waits, and no copy of the request's own contact details.
func draftOfRequest(w http.ResponseWriter, r *http.Request, c staffauth.Call, req *DraftRequest) bool {
	if req.ConsultationRequestID == "" {
		return true
	}
	asked := CreateRequest{ConsultationRequestID: req.ConsultationRequestID}
	req.Email, req.Phone = "", ""
	return takeRequestContact(w, r, c, &asked)
}

// DiscardDraftHandler deletes a draft. One that is already gone is no error:
// the reader asked for it to be gone.
func DiscardDraftHandler() apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		if err := deleteDraft(r.Context(), c, c.ID("draftId")); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}, staffauth.PathID("draft", "draftId"))
}

func deleteDraft(ctx context.Context, c staffauth.Call, draftID string) error {
	_, err := c.Tx.ExecContext(ctx,
		`DELETE FROM client_drafts WHERE practice_id = $1 AND staff_id = $2 AND id = $3`, c.PracticeID, c.StaffID, draftID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("client: delete draft: %w", err)
	}
	return nil
}
