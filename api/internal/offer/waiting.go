package offer

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/staffauth"
)

const waitingPageSize = 30

// WaitingOffer is one Offer not yet answered. StaffID is empty when it went
// to an address, which Name then holds.
type WaitingOffer struct {
	OfferID         string    `json:"offerId"`
	StaffID         string    `json:"staffId,omitempty"`
	Name            string    `json:"name"`
	ExpiresAt       time.Time `json:"expiresAt"`
	FamilyDecidesBy string    `json:"familyDecidesBy,omitempty"`
}

// WaitingWork is one Engagement with every Offer of it not yet answered, the
// soonest to run out first.
type WaitingWork struct {
	EngagementID string              `json:"engagementId"`
	ClientName   string              `json:"clientName"`
	Kind         engagementkind.Kind `json:"kind"`
	Offers       []WaitingOffer      `json:"offers"`

	soonest time.Time
}

// WaitingResponse is the cursor-pagination envelope of docs/api-design.md
// section 4. A page holds work, so one Client's Offers are never split.
type WaitingResponse struct {
	Items      []WaitingWork `json:"items"`
	NextCursor *string       `json:"nextCursor,omitempty"`
	HasMore    bool          `json:"hasMore"`
}

// WaitingHandler serves the Offers the Practice is waiting on (#4360). The
// mount holds it to an Owner or an Admin.
func WaitingHandler() apierr.Endpoint[WaitingResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[WaitingResponse], r *http.Request, c staffauth.Call) {
		var afterAt *time.Time
		var afterID *string
		if raw := r.URL.Query().Get("cursor"); raw != "" {
			after, err := pagecursor.Decode(raw)
			if err != nil {
				apierr.WriteError(w, "That page of Offers cannot be found. Load the list again.", http.StatusBadRequest)
				return
			}
			afterAt, afterID = &after.At, &after.ID
		}
		items, err := listWaiting(r.Context(), c.Tx, c.PracticeID, afterAt, afterID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		items, next, hasMore := pagecursor.Cut(items, waitingPageSize, func(v WaitingWork) (time.Time, string) {
			return v.soonest, v.EngagementID
		})
		w.JSON(http.StatusOK, WaitingResponse{Items: items, HasMore: hasMore, NextCursor: next})
	})
}

// waitingSelect takes a page of work first and reads names for its rows
// alone, as noDoulaSelect does. $1 is the Practice and $2 is now.
//
//nolint:gosec // built from activity's constant; every value rides an argument
var waitingSelect = `WITH page AS (
	SELECT * FROM (
		SELECT o.engagement_id, min(o.expires_at) AS soonest
		  FROM engagement_offers o
		  JOIN engagements e ON e.id = o.engagement_id
		  JOIN clients c ON c.id = e.client_id
		 WHERE e.practice_id = $1 AND c.standing = 'live'
		   AND offer_open_at(o.state, o.expires_at, $2)
		 GROUP BY o.engagement_id
	) work
	WHERE ($3::timestamptz IS NULL OR (soonest, engagement_id) > ($3::timestamptz, $4::uuid))
	ORDER BY soonest, engagement_id
	LIMIT $5
)
SELECT p.engagement_id, p.soonest, e.kind::text, c.given_name, c.preferred_name, c.family_name,
       o.id, COALESCE(s.id::text, ''), COALESCE(s.name, pi.address, '` + activity.DepartedStaffName + `'),
       o.expires_at, COALESCE(fp.family_decides_by::text, '')
  FROM page p
  JOIN engagements e ON e.id = p.engagement_id
  JOIN clients c ON c.id = e.client_id
  JOIN engagement_offers o ON o.engagement_id = p.engagement_id
   AND offer_open_at(o.state, o.expires_at, $2)
  LEFT JOIN family_picks fp ON fp.id = o.family_pick_id
  LEFT JOIN staff s ON s.id = o.staff_id
  LEFT JOIN practice_invitations pi ON pi.id = o.invitation_id
 ORDER BY p.soonest, p.engagement_id, o.expires_at, o.id`

func listWaiting(ctx context.Context, tx *sql.Tx, practiceID string, afterAt *time.Time, afterID *string) ([]WaitingWork, error) {
	rows, err := tx.QueryContext(ctx, waitingSelect,
		practiceID, clock.Now(ctx), afterAt, afterID, waitingPageSize+1,
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("offer: list waiting: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := []WaitingWork{}
	for rows.Next() {
		var work WaitingWork
		var o WaitingOffer
		var given string
		var preferred, family sql.NullString
		if err := rows.Scan(&work.EngagementID, &work.soonest, &work.Kind, &given, &preferred, &family,
			&o.OfferID, &o.StaffID, &o.Name, &o.ExpiresAt, &o.FamilyDecidesBy); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("offer: scan waiting: %w", err)
		}
		if last := len(items) - 1; last < 0 || items[last].EngagementID != work.EngagementID {
			work.ClientName = personname.Full(given, preferred.String, family.String)
			items = append(items, work)
		}
		items[len(items)-1].Offers = append(items[len(items)-1].Offers, o)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("offer: iterate waiting: %w", err)
	}
	return items, nil
}
