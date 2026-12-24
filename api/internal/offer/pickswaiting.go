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
		afterAt, afterID, ok := timeCursor(w, r, "That page of picks cannot be found. Load the list again.")
		if !ok {
			return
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

// timeCursor reads the optional ?cursor= of a list keyed on an instant and an
// id, writing refusal as a 400 on a malformed one.
func timeCursor(w http.ResponseWriter, r *http.Request, refusal string) (at *time.Time, id *string, ok bool) {
	raw := r.URL.Query().Get("cursor")
	if raw == "" {
		return nil, nil, true
	}
	after, err := pagecursor.Decode(raw)
	if err != nil {
		apierr.WriteError(w, refusal, http.StatusBadRequest)
		return nil, nil, false
	}
	return &after.At, &after.ID, true
}
