package offer

import (
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/familypick"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/staffauth"
)

const picksWaitingPageSize = 30

// FamilyPicksWaitingResponse is one page of the Clients whose pick of a Doula
// needs an Owner or an Admin.
type FamilyPicksWaitingResponse struct {
	Items      []familypick.Waiting `json:"items"`
	NextCursor *string              `json:"nextCursor,omitempty"`
	HasMore    bool                 `json:"hasMore"`
}

// FamilyPicksWaitingHandler serves the Overview's picks that need somebody
// (#4367). The mount holds it to an Owner or an Admin.
func FamilyPicksWaitingHandler() apierr.Endpoint[FamilyPicksWaitingResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[FamilyPicksWaitingResponse], r *http.Request, c staffauth.Call) {
		var afterAt *time.Time
		var afterID *string
		if raw := r.URL.Query().Get("cursor"); raw != "" {
			after, err := pagecursor.Decode(raw)
			if err != nil {
				apierr.WriteError(w, "That page of picks cannot be found. Load the list again.", http.StatusBadRequest)
				return
			}
			afterAt, afterID = &after.At, &after.ID
		}
		items, err := familypick.List(r.Context(), c.Tx, c.PracticeID, afterAt, afterID, picksWaitingPageSize+1)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		items, next, hasMore := pagecursor.Cut(items, picksWaitingPageSize, func(v familypick.Waiting) (time.Time, string) {
			return v.OpenedAt, v.ID
		})
		w.JSON(http.StatusOK, FamilyPicksWaitingResponse{Items: items, HasMore: hasMore, NextCursor: next})
	})
}
