package visit

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"net/http"
	"reflect"
	"slices"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
)

// Place is the kind of place a Visit happened in, or how it was held where
// nobody met in person. What a payer calls it is the rates file's to say.
type Place string

// The places a Visit can have. A Visit by video or phone also says whether the
// Client was at home, because a payer asks.
const (
	PlaceHome                Place = "home"
	PlaceOffice              Place = "office"
	PlaceHospital            Place = "hospital"
	PlaceHospitalNotAdmitted Place = "hospital_not_admitted"
	PlaceBirthCenter         Place = "birth_center"
	PlaceElsewhere           Place = "elsewhere"
	PlaceVideoHome           Place = "video_home"
	PlaceVideoAway           Place = "video_away"
	PlacePhoneHome           Place = "phone_home"
	PlacePhoneAway           Place = "phone_away"
)

// Places is every Place, in the order the Visit form asks.
func Places() []Place {
	return []Place{
		PlaceHome, PlaceOffice, PlaceHospital, PlaceHospitalNotAdmitted, PlaceBirthCenter, PlaceElsewhere,
		PlaceVideoHome, PlaceVideoAway, PlacePhoneHome, PlacePhoneAway,
	}
}

// PlaceRequest carries where a Visit happened. An explicit null clears it, and
// a body that leaves it out is refused.
type PlaceRequest struct {
	Place jsontext.Value `json:"place"`
	Was
}

// PlaceResponse confirms where a Visit happened after the write.
type PlaceResponse struct {
	VisitID string `json:"visitId"`
	Place   *Place `json:"place,omitempty"`
}

func parsePlace(raw string) (Place, bool) {
	var p Place
	if err := json.Unmarshal([]byte(raw), &p); err != nil {
		return "", false
	}
	return p, slices.Contains(Places(), p)
}

func samePlace(a, b *Place) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

// PlaceHandler records where a Visit happened (#3865). Anyone who may write the
// Visit's notes may set it. Setting the place already there writes nothing and
// records nothing (ADR-0059). Must be mounted behind staffauth.Middleware.
func PlaceHandler() apierr.Endpoint[PlaceResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[PlaceResponse], r *http.Request, c staffauth.Call) {
		visitID := c.ID("visitId")
		var req PlaceRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		place, ok := parseTimingField(req.Place, parsePlace)
		if !ok || !place.present {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "place", "Choose where the Visit happened")
			return
		}
		var before *Place
		if !lockVisit(w, r, c.Tx, `SELECT place FROM visits WHERE id = $1 AND engagement_id = $2 FOR UPDATE`, visitID, c.EngagementID, &before) {
			return
		}
		isSaved := samePlace(before, place.value)
		if req.changedSince(r.Context(), w, Values{Place: before}, isSaved, func(a, b Values) bool { return samePlace(a.Place, b.Place) }) {
			return
		}
		if !isSaved {
			if _, err := c.Tx.ExecContext(r.Context(), `UPDATE visits SET place = $1 WHERE id = $2 AND engagement_id = $3`,
				place.value, visitID, c.EngagementID); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			if !recordVisitActivity(w, r, c, c.EngagementID, visitID, activity.ActionVisitPlaceSet, map[string]any{
				"placeBefore": before, "placeAfter": place.value,
			}) {
				// coverage:ignore reason: recordVisitActivity only reports false on a DB write failure, not exercised by unit tests
				return
			}
		}
		w.JSON(http.StatusOK, PlaceResponse{VisitID: visitID, Place: place.value})
	}, staffauth.PathID("visit", "visitId"), staffauth.Engagement()).Also(reflect.TypeFor[ChangedResponse]())
}
