package visit

import (
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
)

// HoursKind is whether a Visit's hours are daytime or overnight: what a Staff
// member said, else carehours.KindOf. A Visit with no date is daytime.
func HoursKind(at *time.Time, minutes int64, recordedOvernight *bool, zone *time.Location) carehours.Kind {
	switch {
	case recordedOvernight != nil && *recordedOvernight:
		return carehours.Overnight
	case recordedOvernight != nil || at == nil:
		return carehours.Daytime
	default:
		return carehours.KindOf(*at, minutes, zone)
	}
}

// SetHoursKindRequest names which hours a Visit used: daytime or overnight.
type SetHoursKindRequest struct {
	Kind carehours.Kind `json:"kind"`
}

// SetHoursKindResponse confirms which hours a Visit used after the write.
type SetHoursKindResponse struct {
	VisitID string         `json:"visitId"`
	Kind    carehours.Kind `json:"kind"`
}

// SetHoursKindHandler corrects which hours a Visit used where the overnight
// rule got it wrong (#4283). Anyone who may record the Visit's length may set
// it. Setting the kind it already has writes nothing and records nothing.
// Must be mounted behind staffauth.Middleware.
func SetHoursKindHandler() apierr.Endpoint[SetHoursKindResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[SetHoursKindResponse], r *http.Request, c staffauth.Call) {
		visitID := c.ID("visitId")
		var req SetHoursKindRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if req.Kind != carehours.Daytime && req.Kind != carehours.Overnight {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "kind", "Choose Daytime or Overnight")
			return
		}
		var at *time.Time
		var minutes int64
		var recorded *bool
		if !lockVisit(w, r, c.Tx, `SELECT COALESCE(started_at, scheduled_at), COALESCE(duration_minutes, 0), recorded_overnight
			  FROM visits WHERE id = $1 AND engagement_id = $2 FOR UPDATE`, visitID, c.EngagementID, &at, &minutes, &recorded) {
			return
		}
		zone, err := practicetimezone.Load(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if before := HoursKind(at, minutes, recorded, zone); before != req.Kind {
			if _, err := c.Tx.ExecContext(r.Context(), `UPDATE visits SET recorded_overnight = $1 WHERE id = $2 AND engagement_id = $3`,
				req.Kind == carehours.Overnight, visitID, c.EngagementID); err != nil {
				// coverage:ignore reason: DB failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			if !recordVisitActivity(w, r, c, c.EngagementID, visitID, activity.ActionVisitHoursKindSet, map[string]any{
				"hoursKindBefore": before,
				"hoursKindAfter":  req.Kind,
			}) {
				// coverage:ignore reason: recordVisitActivity only reports false on a DB write failure, not exercised by unit tests
				return
			}
		}
		w.JSON(http.StatusOK, SetHoursKindResponse{VisitID: visitID, Kind: req.Kind})
	}, staffauth.PathID("Visit", "visitId"), staffauth.Engagement())
}
