package consultationrequest

import (
	"database/sql"
	"errors"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/staffauth"
)

// SystemDecider is who a request that nobody decided says decided it: the
// 90-day sweep (ADR-0022 shows the system actor as DoulaCloud).
const SystemDecider = "DoulaCloud"

// DetailResponse is everything the request's page shows, in whatever state
// the request is in. A detail the request no longer holds is absent: a
// waiting request has all of name, email, phone and message; an added one
// has the message and no more; a dismissed or expired one holds none.
// DeleteOn is set only while the request waits. DecidedByName is the Staff
// member's name, or "DoulaCloud" for an expiry.
type DetailResponse struct {
	RequestID       string           `json:"requestId"`
	State           State            `json:"state"`
	Name            *string          `json:"name,omitempty"`
	Email           *string          `json:"email,omitempty"`
	Phone           *string          `json:"phone,omitempty"`
	Message         *string          `json:"message,omitempty"`
	ReceivedAt      time.Time        `json:"receivedAt"`
	DeleteOn        *time.Time       `json:"deleteOn,omitempty"`
	DecidedAt       *time.Time       `json:"decidedAt,omitempty"`
	DecidedByName   *string          `json:"decidedByName,omitempty"`
	RepliedAt       *time.Time       `json:"repliedAt,omitempty"`
	RepliedByName   *string          `json:"repliedByName,omitempty"`
	DismissalReason *DismissalReason `json:"dismissalReason,omitempty"`
	ClientID        *string          `json:"clientId,omitempty"`
	ClientName      *string          `json:"clientName,omitempty"`
}

// DetailHandler reads one request in any state. Owner and Admin only,
// declared at the mount. A request that was decided is a 200, not a 409:
// its page is where "who added it and when" is answered.
func DetailHandler() apierr.Endpoint[DetailResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[DetailResponse], r *http.Request, c staffauth.Call) {
		var (
			resp                                 DetailResponse
			name, email, phone, message          sql.NullString
			decidedAt                            sql.NullTime
			decidedByStaffID, decidedByName      sql.NullString
			dismissalReason, clientID            sql.NullString
			repliedAt                            sql.NullTime
			repliedByName                        sql.NullString
			givenName, preferredName, familyName sql.NullString
		)
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT r.id, r.state::text, r.name, r.email, r.phone, r.message, r.received_at,
			        r.decided_at, r.decided_by_staff_id, s.name, r.dismissal_reason::text,
			        r.client_id, cl.given_name, cl.preferred_name, cl.family_name,
			        r.replied_at, rs.name
			   FROM consultation_requests r
			   LEFT JOIN staff s ON s.id = r.decided_by_staff_id
			   LEFT JOIN staff rs ON rs.id = r.replied_by_staff_id
			   LEFT JOIN clients cl ON cl.id = r.client_id
			  WHERE r.id = $1 AND r.practice_id = $2`,
			c.ID("requestId"), c.PracticeID,
		).Scan(&resp.RequestID, &resp.State, &name, &email, &phone, &message, &resp.ReceivedAt,
			&decidedAt, &decidedByStaffID, &decidedByName, &dismissalReason,
			&clientID, &givenName, &preferredName, &familyName, &repliedAt, &repliedByName)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, MsgNotFound, http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		resp.Name, resp.Email, resp.Phone, resp.Message = ptr(name), ptr(email), ptr(phone), ptr(message)
		if dismissalReason.Valid {
			reason := DismissalReason(dismissalReason.String)
			resp.DismissalReason = &reason
		}
		if resp.State == StateWaiting {
			deleteOn := resp.ReceivedAt.Add(RetentionPeriod)
			resp.DeleteOn = &deleteOn
		}
		if decidedAt.Valid {
			resp.DecidedAt = &decidedAt.Time
			by := SystemDecider
			if decidedByStaffID.Valid {
				by = activity.DepartedStaffName
				if decidedByName.Valid {
					by = decidedByName.String
				}
			}
			resp.DecidedByName = &by
		}
		if repliedAt.Valid {
			resp.RepliedAt = &repliedAt.Time
			by := staffNameOrDeparted(repliedByName)
			resp.RepliedByName = &by
		}
		if clientID.Valid {
			resp.ClientID = &clientID.String
			full := personname.Full(givenName.String, preferredName.String, familyName.String)
			resp.ClientName = &full
		}
		w.JSON(http.StatusOK, resp)
	}, staffauth.PathID("request", "requestId"))
}

func ptr(v sql.NullString) *string {
	if !v.Valid {
		return nil
	}
	return &v.String
}
