package visit

import (
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"net/http"
	"reflect"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
)

const (
	minDurationMinutes = 1
	// MaxDays is the most days one Visit can last: a labor runs past a day.
	MaxDays            = 3
	maxDurationMinutes = MaxDays * 24 * 60
)

// TimingRequest carries a Visit's start time and duration. A field that is
// absent is left as it is, an explicit null clears it, so two Staff members
// who change different fields, one of them offline, both keep their change
// (ADR-0059). At least one field must be present.
type TimingRequest struct {
	StartedAt       jsontext.Value `json:"startedAt"`
	DurationMinutes jsontext.Value `json:"durationMinutes"`
	Was
}

// TimingResponse confirms a Visit's timing after the write.
type TimingResponse struct {
	VisitID         string     `json:"visitId"`
	StartedAt       *time.Time `json:"startedAt,omitempty"`
	DurationMinutes *int       `json:"durationMinutes,omitempty"`
}

type timingField[T any] struct {
	present bool
	value   *T
}

func (f timingField[T]) apply(current *T) *T {
	if f.present {
		return f.value
	}
	return current
}

func parseTimingField[T any](raw jsontext.Value, parse func(string) (T, bool)) (timingField[T], bool) {
	if len(raw) == 0 {
		return timingField[T]{}, true
	}
	if string(raw) == "null" {
		return timingField[T]{present: true}, true
	}
	v, ok := parse(string(raw))
	if !ok {
		return timingField[T]{}, false
	}
	return timingField[T]{present: true, value: &v}, true
}

func parseStartedAt(raw string) (time.Time, bool) {
	var s string
	if err := json.Unmarshal([]byte(raw), &s); err != nil {
		return time.Time{}, false
	}
	t, err := time.Parse(time.RFC3339, s)
	return t, err == nil
}

func parseDuration(raw string) (int, bool) {
	var n int
	if err := json.Unmarshal([]byte(raw), &n); err != nil {
		return 0, false
	}
	return n, n >= minDurationMinutes && n <= maxDurationMinutes
}

func sameTime(a, b *time.Time) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Equal(*b)
}

func sameInt(a, b *int) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

// TimingHandler records when a Visit started and how long it lasted. Anyone
// who may reach the Engagement may write it, the rule NotesHandler states;
// the contractor narrowing comes from AttachingWrite in mount.go. Setting a
// value already there writes nothing and records nothing, so a queued write
// replayed after the signal returns changes no history (ADR-0059). Must be
// mounted behind staffauth.Middleware.
func TimingHandler() apierr.Endpoint[TimingResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[TimingResponse], r *http.Request, c staffauth.Call) {
		engagementID, visitID := c.EngagementID, c.ID("visitId")

		var req TimingRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		startedAt, ok := parseTimingField(req.StartedAt, parseStartedAt)
		if !ok {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "startedAt", "Enter the date and time the Visit started")
			return
		}
		duration, ok := parseTimingField(req.DurationMinutes, parseDuration)
		if !ok {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "durationMinutes", "Enter how long the Visit lasted as a whole number of minutes, from 1 to 4320")
			return
		}
		if !startedAt.present && !duration.present {
			apierr.WriteError(w, "Enter when the Visit started, how long it lasted, or both", http.StatusBadRequest)
			return
		}

		var prevStarted sql.NullTime
		var prevDuration sql.NullInt32
		if !lockVisit(w, r, c.Tx, `SELECT started_at, duration_minutes FROM visits WHERE id = $1 AND engagement_id = $2 FOR UPDATE`,
			visitID, engagementID, &prevStarted, &prevDuration) {
			return
		}
		var beforeStarted *time.Time
		if prevStarted.Valid {
			beforeStarted = &prevStarted.Time
		}
		var beforeDuration *int
		if prevDuration.Valid {
			n := int(prevDuration.Int32)
			beforeDuration = &n
		}
		afterStarted := startedAt.apply(beforeStarted)
		afterDuration := duration.apply(beforeDuration)

		isSaved := sameTime(beforeStarted, afterStarted) && sameInt(beforeDuration, afterDuration)
		if req.changedSince(r.Context(), w, Values{StartedAt: beforeStarted, DurationMinutes: beforeDuration}, isSaved, func(a, b Values) bool {
			return (!startedAt.present || sameTime(a.StartedAt, b.StartedAt)) && (!duration.present || sameInt(a.DurationMinutes, b.DurationMinutes))
		}) {
			return
		}
		if !isSaved {
			if _, err := c.Tx.ExecContext(r.Context(),
				`UPDATE visits SET started_at = $1, duration_minutes = $2 WHERE id = $3 AND engagement_id = $4`,
				afterStarted, afterDuration, visitID, engagementID,
			); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			if !recordVisitActivity(w, r, c, engagementID, visitID, activity.ActionVisitTimingRecorded, map[string]any{
				"startedAtBefore":       beforeStarted,
				"startedAtAfter":        afterStarted,
				"durationMinutesBefore": beforeDuration,
				"durationMinutesAfter":  afterDuration,
			}) {
				// coverage:ignore reason: recordVisitActivity only reports false on a DB write failure, not exercised by unit tests
				return
			}
		}

		apierr.WriteJSON(w, http.StatusOK, TimingResponse{VisitID: visitID, StartedAt: afterStarted, DurationMinutes: afterDuration})
	}, staffauth.PathID("Visit", "visitId"), staffauth.Engagement()).Also(reflect.TypeFor[ChangedResponse]())
}
