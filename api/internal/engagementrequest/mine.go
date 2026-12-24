package engagementrequest

import (
	"database/sql"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/staffauth"
)

// decidedWindow is the longest an unread decision stays on the asker's own
// list (#3157). One she has read is left out at once (#4503).
const decidedWindow = 30 * 24 * time.Hour

// mineLimit bounds the asker's own list. One pending Request per Client
// and kind, plus thirty days of decisions, keeps a real Doula far below it.
const mineLimit = 100

// MineItem is one of the caller's own Requests: waiting, or approved or
// refused in the last thirty days and not yet read. The decision fields are absent while it
// waits. Reason is present only on a refusal, and IsNew only on a decision
// she has not read since it was made.
type MineItem struct {
	RequestID     string              `json:"requestId"`
	ClientID      string              `json:"clientId"`
	ClientName    string              `json:"clientName"`
	Kind          engagementkind.Kind `json:"kind"`
	State         State               `json:"state"`
	RequestedAt   time.Time           `json:"requestedAt"`
	DecidedAt     *time.Time          `json:"decidedAt,omitempty"`
	DecidedByName *string             `json:"decidedByName,omitempty"`
	Reason        *string             `json:"reason,omitempty"`
	IsNew         bool                `json:"isNew"`
}

// MineResponse is the whole list. HasMore is true only when more than
// mineLimit rows matched.
type MineResponse struct {
	Items   []MineItem `json:"items"`
	HasMore bool       `json:"hasMore"`
}

// MineHandler serves the Overview's "Your requests" block (#3157): each
// Request the caller made that is waiting, and each one decided in the last
// thirty days that she has not read (#4503), waiting first (the longest wait on top) and then the newest
// decision. It reads only rows she asked for -- requested_by is her own id
// from the session, never a parameter, so another Doula's Requests have no
// way to be asked for. Withdrawn Requests are left out: she made that
// decision herself.
//
// A contractor Doula originates nothing (ADR-0017) and is refused as the
// Start work form's own read refuses her. A read only: it records nothing,
// and neither does SeenHandler, because a Doula looking at a screen is not
// an act. Must be mounted behind staffauth.Middleware.
func MineHandler() apierr.Endpoint[MineResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[MineResponse], r *http.Request, c staffauth.Call) {
		if isContractorOriginator(c.Reader) {
			apierr.WriteError(w, msgContractorOriginates, http.StatusForbidden)
			return
		}
		since := clock.Now(r.Context()).Add(-decidedWindow)

		rows, err := c.Tx.QueryContext(r.Context(),
			`SELECT r.id, c.id, c.given_name, c.preferred_name, c.family_name, r.kind::text, r.state::text,
			        r.requested_at, r.decided_at, ds.name, r.reason,
			        r.decided_at IS NOT NULL AND (m.requests_seen_through IS NULL OR r.decided_at > m.requests_seen_through)
			   FROM engagement_requests r
			   JOIN clients c ON c.id = r.client_id
			   JOIN practice_memberships m ON m.practice_id = r.practice_id AND m.staff_id = r.requested_by
			   LEFT JOIN staff ds ON ds.id = r.decided_by
			  WHERE r.practice_id = $1 AND r.requested_by = $2 AND c.standing = 'live'
			    AND (r.state = 'pending' OR (r.state IN ('approved', 'refused') AND r.decided_at >= $3
			         AND (m.requests_seen_through IS NULL OR r.decided_at > m.requests_seen_through)))
			  ORDER BY (r.state = 'pending') DESC,
			           CASE WHEN r.state = 'pending' THEN r.requested_at END ASC,
			           r.decided_at DESC, r.id
			  LIMIT $4`,
			c.PracticeID, c.StaffID, since, mineLimit+1)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		defer func() { _ = rows.Close() }()

		resp := MineResponse{Items: []MineItem{}}
		for rows.Next() {
			var item MineItem
			var givenName string
			var preferredName, familyName, decidedBy, reason sql.NullString
			var decidedAt sql.NullTime
			if err := rows.Scan(&item.RequestID, &item.ClientID, &givenName, &preferredName, &familyName,
				&item.Kind, &item.State, &item.RequestedAt, &decidedAt, &decidedBy, &reason, &item.IsNew); err != nil {
				// coverage:ignore reason: row scan failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			item.ClientName = personname.Full(givenName, preferredName.String, familyName.String)
			if decidedAt.Valid {
				item.DecidedAt = &decidedAt.Time
			}
			if decidedBy.Valid {
				item.DecidedByName = &decidedBy.String
			}
			if reason.Valid && item.State == stateRefused {
				item.Reason = &reason.String
			}
			resp.Items = append(resp.Items, item)
		}
		if err := rows.Err(); err != nil {
			// coverage:ignore reason: row iteration failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if len(resp.Items) > mineLimit {
			resp.Items, resp.HasMore = resp.Items[:mineLimit], true
		}
		w.JSON(http.StatusOK, resp)
	})
}

// SeenBody is what the app sends once it has drawn the block: the newest
// decision it showed.
type SeenBody struct {
	Through time.Time `json:"through"`
}

// SeenHandler records that the caller has read her decided Requests up to
// Through, so none of them is marked new again (#3157). The marker only
// moves forward and never past now, so a repeat, a late retry or a clock
// that runs ahead cannot hide a decision she has not seen. It is a
// Doula's own bookkeeping, not an act on a Client: it writes no Activity
// row. Must be mounted behind staffauth.Middleware.
func SeenHandler() apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		var body SeenBody
		if !apierr.DecodeJSON(w, r, &body) {
			return
		}
		if body.Through.IsZero() {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "through", "Send the time of the newest decision you read")
			return
		}
		through := body.Through
		if now := clock.Now(r.Context()); through.After(now) {
			through = now
		}
		if _, ok := dbtx.ExecRows(r.Context(), w, c.Tx,
			`UPDATE practice_memberships
			    SET requests_seen_through = GREATEST(requests_seen_through, $1)
			  WHERE practice_id = $2 AND staff_id = $3`,
			through, c.PracticeID, c.StaffID); !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}
