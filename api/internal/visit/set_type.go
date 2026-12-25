package visit

import (
	"net/http"
	"reflect"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
)

// SetTypeRequest names what a Visit was: prenatal, birth or postpartum.
type SetTypeRequest struct {
	Type Type `json:"type"`
	Was
}

// SetTypeResponse confirms a Visit's type after the write.
type SetTypeResponse struct {
	VisitID string `json:"visitId"`
	Type    Type   `json:"type"`
}

// SetTypeHandler records what a Visit was where the dates say otherwise
// (#3870): a labor that began before the day of the birth, or a second Visit
// on that day. Anyone who may write the Visit's notes may set it. Setting the
// type already recorded writes nothing and records nothing. Must be mounted
// behind staffauth.Middleware.
func SetTypeHandler() apierr.Endpoint[SetTypeResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[SetTypeResponse], r *http.Request, c staffauth.Call) {
		visitID := c.ID("visitId")
		var req SetTypeRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		switch req.Type {
		case TypePrenatal, TypeBirth, TypePostpartum:
		default:
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "type", "Choose Prenatal, Birth or Postpartum")
			return
		}
		var m Moment
		var kind engagementkind.Kind
		var endedOn *string
		if !lockVisit(w, r, c.Tx, `SELECT COALESCE(v.started_at, v.scheduled_at, v.created_at), v.duration_minutes, v.recorded_type, e.kind::text, e.pregnancy_ended_on::text
			  FROM visits v JOIN engagements e ON e.id = v.engagement_id
			 WHERE v.id = $1 AND v.engagement_id = $2 FOR UPDATE OF v`, visitID, c.EngagementID, &m.Start, &m.Minutes, &m.Recorded, &kind, &endedOn) {
			return
		}
		if m.Recorded == nil || *m.Recorded != req.Type {
			zone, err := practicetimezone.Load(r.Context(), c.Tx, c.PracticeID)
			if err != nil {
				// coverage:ignore reason: DB failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			before := DeriveType(m, kind, endedOn, zone)
			if req.changedSince(r.Context(), w, Values{Type: &before}, before == req.Type, func(a, b Values) bool { return a.Type == nil || *a.Type == *b.Type }) {
				return
			}
			if !recordType(w, r, c, visitID, req.Type, before) {
				// coverage:ignore reason: recordType only reports false on a DB failure, not exercised by unit tests
				return
			}
		}
		w.JSON(http.StatusOK, SetTypeResponse{VisitID: visitID, Type: req.Type})
	}, staffauth.PathID("visit", "visitId"), staffauth.Engagement()).Also(reflect.TypeFor[ChangedResponse]())
}

func recordType(w http.ResponseWriter, r *http.Request, c staffauth.Call, visitID string, to, before Type) bool {
	if _, err := c.Tx.ExecContext(r.Context(), `UPDATE visits SET recorded_type = $1 WHERE id = $2 AND engagement_id = $3`, to, visitID, c.EngagementID); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	return recordVisitActivity(w, r, c, c.EngagementID, visitID, activity.ActionVisitTypeSet, map[string]any{
		"visitTypeBefore": before,
		"visitTypeAfter":  to,
	})
}
