package offer

import (
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/staffauth"
)

const noDoulaPageSize = 30

// NoDoulaReason is the last thing that left work with no Doula.
type NoDoulaReason string

// The ways work comes to have no Doula, and the Overview's words for each.
const (
	ReasonNotOffered     NoDoulaReason = "not_offered"
	ReasonDeclined       NoDoulaReason = "declined"
	ReasonOfferExpired   NoDoulaReason = "offer_expired"
	ReasonOfferWithdrawn NoDoulaReason = "offer_withdrawn"
	ReasonTakenOff       NoDoulaReason = "taken_off"
	ReasonStaffRemoved   NoDoulaReason = "staff_removed"
	ReasonLoginDeleted   NoDoulaReason = "login_deleted"
	ReasonCareReopened   NoDoulaReason = "care_reopened"
)

// NoDoula is one Engagement that waits for a Doula (#2508, #2596, #4413), and
// the last thing that left it so. Name is the Doula it happened to, or the
// address an Offer went to: empty when the login is deleted, when the care was
// reopened, and when nobody was ever asked. StaffID is that Doula's, and empty
// wherever there is no Doula's name to draw. At is when the Doula or the Offer
// went, or when the Engagement began if there was neither.
type NoDoula struct {
	EngagementID string              `json:"engagementId"`
	ClientName   string              `json:"clientName"`
	Kind         engagementkind.Kind `json:"kind"`
	Reason       NoDoulaReason       `json:"reason"`
	Name         string              `json:"name"`
	StaffID      string              `json:"staffId,omitempty"`
	At           time.Time           `json:"at"`
	// sortName is the second sort key, kept for the cursor.
	sortName string
}

// NoDoulaResponse is the cursor-pagination envelope of
// docs/api-design.md section 4.
type NoDoulaResponse struct {
	Items      []NoDoula `json:"items"`
	NextCursor *string   `json:"nextCursor,omitempty"`
	HasMore    bool      `json:"hasMore"`
}

// NoDoulaHandler serves the Overview's "No Doula" (#2508, #2596, #4413): every
// Engagement client.NoDoulaExpr admits, whatever left it so, once each. None
// of it mails anybody (GLOSSARY.md's Offer entry); this is where an Owner or
// an Admin reads it, and the mount holds it to them. ?offered=true keeps the
// work somebody was asked about, the Offers page's "No answer" (#4360).
//
// Newest first, then by Client name: care that began in the same instant,
// such as records brought in together, has only random ids to tell it apart,
// so an id alone would put it in another order in every copy of the data.
func NoDoulaHandler() apierr.Endpoint[NoDoulaResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[NoDoulaResponse], r *http.Request, c staffauth.Call) {
		if pagecursor.RefuseInURL(w, r, "/no-doula-yet/list") {
			return
		}
		serveNoDoula(w, r, c, "", r.URL.Query().Get("offered") == "true")
	})
}

// NoDoulaListRequest is the body of NoDoulaListHandler: the GET's own
// ?offered=true, and the cursor it refuses.
type NoDoulaListRequest struct {
	Cursor  string `json:"cursor"`
	Offered bool   `json:"offered"`
}

// NoDoulaListHandler is NoDoulaHandler with its cursor in a request body: the
// cursor holds a Client's name, and a URL is logged (#4011). It writes
// nothing. The mount holds it to an Owner or an Admin.
func NoDoulaListHandler() apierr.Endpoint[NoDoulaResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[NoDoulaResponse], r *http.Request, c staffauth.Call) {
		var req NoDoulaListRequest
		if apierr.DecodeJSON(w, r, &req) {
			serveNoDoula(w, r, c, req.Cursor, req.Offered)
		}
	})
}

func serveNoDoula(w apierr.Reply[NoDoulaResponse], r *http.Request, c staffauth.Call, cursor string, offeredOnly bool) {
	page, ok := pagecursor.FetchKeyedFrom(w, cursor, "That page of the No Doula list can't be found. Load the list again.", noDoulaOrder, noDoulaPageSize,
		decodeNoDoulaCursor,
		func(after *noDoulaAfter) ([]NoDoula, error) {
			return listNoDoula(r, c.Tx, c.PracticeID, after, offeredOnly)
		},
		func(v NoDoula) ([]string, string) {
			return []string{pagecursor.TimeKey(v.At), v.sortName}, v.EngagementID
		})
	if ok {
		w.JSON(http.StatusOK, NoDoulaResponse{Items: page.Items, HasMore: page.HasMore, NextCursor: page.Next})
	}
}

// noDoulaOrder is the name this list's cursor is bound to.
const noDoulaOrder = "no-doula"

// noDoulaAfter is the row a cursor ends on: its three sort keys.
type noDoulaAfter struct {
	at       time.Time
	name, id string
}

func decodeNoDoulaCursor(raw string) (noDoulaAfter, error) {
	c, err := pagecursor.DecodeKeyed(raw, noDoulaOrder)
	if err != nil {
		return noDoulaAfter{}, fmt.Errorf("offer: no doula cursor: %w", err)
	}
	if len(c.Keys) != 2 {
		return noDoulaAfter{}, errors.New("offer: no doula cursor: wrong key count")
	}
	at, err := pagecursor.ParseTimeKey(c.Keys[0])
	if err != nil {
		return noDoulaAfter{}, fmt.Errorf("offer: no doula cursor: %w", err)
	}
	return noDoulaAfter{at: at, name: c.Keys[1], id: c.ID}, nil
}

// noDoulaSelect takes the page first and reads names for its rows alone,
// because every staff row read calls two visibility functions. $1 is the
// Practice, $2 is now, $3 to $5 are the row a page follows, $6 is how many
// rows, and $7 leaves out care nobody was offered. A login's deletion is an
// ending the person made themselves on a staff row no policy shows any more
// (00116): somebody only removed from the Practice is still named.
//
//nolint:gosec // built from this package's and client's own constants and a placeholder number; every value rides an argument
var noDoulaSelect = `WITH page AS (
	SELECT * FROM (
		SELECT e.id, e.client_id, e.kind::text AS kind, ` + client.NameKeyExpr + ` AS sort_name,
		       COALESCE(cause.reason, 'not_offered') AS reason, cause.staff_id, cause.invitation_id,
		       COALESCE(cause.by_themselves, false) AS by_themselves, COALESCE(cause.at, e.created_at) AS at
		  FROM engagements e
		  JOIN clients c ON c.id = e.client_id
		  LEFT JOIN LATERAL (
			(SELECT CASE ea.ended_reason WHEN 'engagement_completed' THEN 'care_reopened'
			                             WHEN 'membership_ended' THEN 'staff_removed'
			                             ELSE 'taken_off' END AS reason,
			        ea.staff_id, NULL::uuid AS invitation_id,
			        ea.ended_reason = 'membership_ended' AND ea.ended_by = ea.staff_id AS by_themselves, ea.ended_at AS at
			   FROM engagement_attachments ea
			  WHERE ea.engagement_id = e.id AND ea.origin = 'granted' AND ea.state = 'ended'
			  ORDER BY ea.ended_at DESC, ea.id DESC LIMIT 1)
			UNION ALL
			(SELECT CASE WHEN o.decided_by_kind = 'completion' THEN 'care_reopened'
			             WHEN o.state = 'declined' THEN 'declined'
			             WHEN o.state = 'withdrawn' THEN 'offer_withdrawn'
			             ELSE 'offer_expired' END,
			        o.staff_id, o.invitation_id,
			        o.state = 'withdrawn' AND o.decided_by = o.staff_id, COALESCE(o.decided_at, o.expires_at)
			   FROM engagement_offers o
			  WHERE o.engagement_id = e.id AND offer_state_at(o.state, o.expires_at, $2) IN ('declined', 'withdrawn', 'expired')
			  ORDER BY COALESCE(o.decided_at, o.expires_at) DESC, o.id DESC LIMIT 1)
			ORDER BY at DESC, reason LIMIT 1
		  ) cause ON true
		 WHERE e.practice_id = $1 AND ` + client.NoDoulaExpr("e", 2) + `
		   AND (NOT $7::boolean OR (SELECT count(*) FROM engagement_offers ao WHERE ao.engagement_id = e.id) > 0)
	) waiting
	WHERE ($3::timestamptz IS NULL OR at < $3::timestamptz OR (at = $3::timestamptz AND (sort_name, id) > ($4::text, $5::uuid)))
	ORDER BY at DESC, sort_name, id
	LIMIT $6
)
SELECT p.id, p.kind, c.given_name, c.preferred_name, c.family_name,
       CASE WHEN p.by_themselves AND s.id IS NULL THEN 'login_deleted' ELSE p.reason END,
       CASE WHEN p.reason IN ('not_offered', 'care_reopened') OR (p.by_themselves AND s.id IS NULL) THEN ''
            ELSE COALESCE(s.name, pi.address, '` + activity.DepartedStaffName + `') END,
       CASE WHEN p.reason IN ('not_offered', 'care_reopened') THEN '' ELSE COALESCE(s.id::text, '') END, p.at, p.sort_name
  FROM page p
  JOIN clients c ON c.id = p.client_id
  LEFT JOIN staff s ON s.id = p.staff_id
  LEFT JOIN practice_invitations pi ON pi.id = p.invitation_id
 ORDER BY p.at DESC, p.sort_name, p.id`

func listNoDoula(r *http.Request, tx *sql.Tx, practiceID string, after *noDoulaAfter, offeredOnly bool) ([]NoDoula, error) {
	if err := client.DisableJIT(r.Context(), tx); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("offer: list no doula: %w", err)
	}
	var afterAt, afterName, afterID any
	if after != nil {
		afterAt, afterName, afterID = after.at, after.name, after.id
	}
	rows, err := tx.QueryContext(r.Context(), noDoulaSelect,
		practiceID, clock.Now(r.Context()), afterAt, afterName, afterID, noDoulaPageSize+1, offeredOnly,
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("offer: list no doula: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := []NoDoula{}
	for rows.Next() {
		var d NoDoula
		var given string
		var preferred, family sql.NullString
		if err := rows.Scan(&d.EngagementID, &d.Kind, &given, &preferred, &family, &d.Reason, &d.Name, &d.StaffID, &d.At, &d.sortName); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("offer: scan no doula: %w", err)
		}
		d.ClientName = personname.Full(given, preferred.String, family.String)
		items = append(items, d)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("offer: iterate no doula: %w", err)
	}
	return items, nil
}
