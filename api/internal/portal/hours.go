package portal

import (
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/doulacolor"
	"doula-cloud/api/internal/visithours"
)

// HoursResponse is the hours a Client's signed Contract holds and the Visits
// that used them (#4283). It carries no rate and no worth, so a Support Person
// reads it as it is, and no Visit's type, which stays Staff-only. Balances is
// empty where there are no hours.
type HoursResponse struct {
	Balances []carehours.Balance `json:"balances"`
	Ended    bool                `json:"ended"`
	Visits   []VisitHours        `json:"visits"`
}

// VisitHours is one Visit that used hours.
type VisitHours struct {
	VisitID      string           `json:"visitId"`
	At           *time.Time       `json:"at,omitempty"`
	Minutes      int64            `json:"minutes"`
	Kind         carehours.Kind   `json:"kind"`
	DoulaName    string           `json:"doulaName"`
	DoulaPicture string           `json:"doulaPicture,omitempty"`
	DoulaColor   doulacolor.Color `json:"doulaColor,omitempty"`
}

// HoursHandler reads the caller's own Engagement's hours. Must be mounted
// behind clientauth.Middleware.
func HoursHandler() apierr.Endpoint[HoursResponse] {
	return clientauth.SharedHandlerOf(func(w apierr.Reply[HoursResponse], r *http.Request, c clientauth.Call) {
		hours, err := visithours.Read(r.Context(), c.Tx, c.EngagementID, activity.StaffActorDisplayName)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		resp := HoursResponse{Balances: []carehours.Balance{}, Visits: []VisitHours{}}
		if hours != nil {
			resp.Balances, resp.Ended = hours.Balances, hours.Ended
			for _, v := range hours.Used {
				resp.Visits = append(resp.Visits, VisitHours{
					VisitID: v.ID, At: v.At, Minutes: v.Minutes, Kind: v.Kind, DoulaName: v.DoulaName, DoulaPicture: v.Picture, DoulaColor: v.Color,
				})
			}
		}
		w.JSON(http.StatusOK, resp)
	})
}
