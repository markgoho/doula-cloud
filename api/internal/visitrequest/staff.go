package visitrequest

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/staffauth"
)

// Doula is a Staff member holding a granted Attachment on the Engagement.
type Doula struct {
	StaffID string `json:"staffId"`
	Name    string `json:"name"`
}

// StaffRequest is one waiting request as a Staff member reads it: the
// Client, what she asked, and who is on the Engagement. Doulas is empty
// where no Doula holds a granted Attachment.
type StaffRequest struct {
	Request
	EngagementID string  `json:"engagementId"`
	ClientID     string  `json:"clientId"`
	ClientName   string  `json:"clientName"`
	Doulas       []Doula `json:"doulas"`
}

// ListResponse is every waiting request the caller may read, oldest first.
// One request waits per Engagement, so the list is as long as the
// Practice's Engagements that have one and is not paged.
type ListResponse struct {
	Items []StaffRequest `json:"items"`
}

// listSelect is the whole read in one statement: the Doulas are an aggregate
// over the Attachments, so a row costs no further query. $2 narrows to one
// Client, $3 to the Engagements of any of several Doulas, and $4 is set only for a contractor
// Doula who holds neither Owner nor Admin, whose reach is her granted
// Attachments (ADR-0008). A Client whose record was erased or merged is not
// listed: nothing can be added for her.
const listSelect = `SELECT ` + columns + `,
	       r.engagement_id, c.id, c.given_name, c.preferred_name, c.family_name,
	       COALESCE((SELECT json_agg(json_build_object('staffId', s.id, 'name', s.name) ORDER BY s.name, s.id)
	                   FROM engagement_attachments ea
	                   JOIN staff s ON s.id = ea.staff_id
	                  WHERE ea.engagement_id = r.engagement_id AND ea.state = 'granted'), '[]'::json)
	  FROM visit_requests r
	  JOIN engagements e ON e.id = r.engagement_id
	  JOIN clients c ON c.id = e.client_id
	 WHERE r.practice_id = $1 AND r.state = 'waiting' AND c.standing = 'live'
	   AND ($2::uuid IS NULL OR c.id = $2::uuid)
	   AND ($3::uuid[] IS NULL OR EXISTS (
	         SELECT 1 FROM engagement_attachments ea
	          WHERE ea.engagement_id = r.engagement_id AND ea.staff_id = ANY($3::uuid[]) AND ea.state = 'granted'))
	   AND ($4::uuid IS NULL OR EXISTS (
	         SELECT 1 FROM engagement_attachments ea
	          WHERE ea.engagement_id = r.engagement_id AND ea.staff_id = $4::uuid AND ea.state = 'granted'))
	 ORDER BY r.requested_at, r.id`

// ListHandler lists the waiting Visit Requests the caller may read, for the
// Practice or, with clientId, for one Client; staffId, one id or
// several joined by commas, narrows to the Engagements any of them is on. Mounted AnyStaff: the narrowing is the row
// filter, as the Schedule's is.
func ListHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		var clientID, contractorID any
		if raw := r.URL.Query().Get("clientId"); raw != "" {
			if !staffauth.ParseUUID(w, "Client", raw) {
				return
			}
			clientID = raw
		}
		staffIDs, ok := staffauth.ParseUUIDs(w, "Staff member", r.URL.Query().Get("staffId"))
		if !ok {
			return
		}
		if c.Reader.IsAmbientContractor() {
			contractorID = c.StaffID
		}
		items, err := listWaiting(r.Context(), c.Tx, c.PracticeID, clientID, staffIDs, contractorID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, ListResponse{Items: items})
	})
}

func listWaiting(ctx context.Context, tx *sql.Tx, practiceID string, clientID any, staffIDs []string, contractorID any) ([]StaffRequest, error) {
	rows, err := tx.QueryContext(ctx, listSelect, practiceID, clientID, staffIDs, contractorID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("visitrequest: list waiting: %w", err)
	}
	defer func() { _ = rows.Close() }()

	items := []StaffRequest{}
	for rows.Next() {
		var item StaffRequest
		var givenName string
		var preferredName, familyName sql.NullString
		var doulas []byte
		req, err := scanRequest(rows, &item.EngagementID, &item.ClientID, &givenName, &preferredName, &familyName, &doulas)
		if err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("visitrequest: scan waiting request: %w", err)
		}
		item.Request = req
		item.ClientName = personname.Full(givenName, preferredName.String, familyName.String)
		if err := json.Unmarshal(doulas, &item.Doulas); err != nil {
			// coverage:ignore reason: json_agg of two columns is always a JSON array of objects
			return nil, fmt.Errorf("visitrequest: read doulas: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("visitrequest: list waiting: %w", err)
	}
	return items, nil
}
