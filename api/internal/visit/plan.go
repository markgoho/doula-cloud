package visit

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"sync"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
)

const (
	fieldScheduledAt    = "scheduledAt"
	fieldScheduledEndAt = "scheduledEndAt"
)

// Plan is when a Visit is meant to start and end (#3935). It is not when the
// Visit did start or how long it lasted: those are TimingHandler's. A nil
// Start is a Visit with no day yet, which has no End either.
type Plan struct {
	Start *time.Time
	End   *time.Time
}

// refusal is a check's answer, returned rather than written so that a request
// for several Visits can say which of them it is about. field is empty where
// the refusal is about no one field.
type refusal struct {
	status  int
	message string
	field   string
}

func (rf *refusal) write(w http.ResponseWriter) {
	if rf.field == "" {
		apierr.WriteError(w, rf.message, rf.status)
		return
	}
	apierr.WriteFieldError(w, rf.status, apierr.CodeForStatus(rf.status), rf.field, rf.message)
}

// parsePlan is readPlan for a request about one Visit, writing the refusal
// itself.
func parsePlan(w http.ResponseWriter, r *http.Request, c staffauth.Call, rawStart, rawEnd *string) (Plan, bool) {
	plan, refused, err := readPlan(practiceZone(r.Context(), c), rawStart, rawEnd)
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return Plan{}, false
	}
	if refused != nil {
		refused.write(w)
		return Plan{}, false
	}
	return plan, true
}

// practiceZone reads the Practice's zone the first time it is asked for it,
// and once.
func practiceZone(ctx context.Context, c staffauth.Call) func() (*time.Location, error) {
	return sync.OnceValues(func() (*time.Location, error) {
		zone, err := practicetimezone.Load(ctx, c.Tx, c.PracticeID)
		if err != nil {
			return nil, fmt.Errorf("visit: load Practice zone: %w", err)
		}
		return zone, nil
	})
}

// readPlan reads a Plan off a request. An End is after its Start and no later
// than the same clock time the next day in the Practice's zone, which is 23 or
// 25 hours away twice a year (ADR-0036).
func readPlan(loadZone func() (*time.Location, error), rawStart, rawEnd *string) (Plan, *refusal, error) {
	var start *time.Time
	if rawStart != nil {
		parsed, ok := parseInstant(*rawStart)
		if !ok {
			return Plan{}, &refusal{status: http.StatusBadRequest, message: "The Visit's start must be an RFC3339 timestamp"}, nil
		}
		start = &parsed
	}
	if rawEnd == nil {
		return Plan{Start: start}, nil, nil
	}
	end, ok := parseInstant(*rawEnd)
	if !ok {
		return Plan{}, &refusal{status: http.StatusBadRequest, message: "The Visit's end must be an RFC3339 timestamp"}, nil
	}
	if start == nil {
		return Plan{}, badEnd("Enter the day and time of the Visit before its end time"), nil
	}
	if !end.After(*start) {
		return Plan{}, badEnd("Enter an end time after the Visit starts"), nil
	}
	zone, err := loadZone()
	if err != nil {
		return Plan{}, nil, err
	}
	if end.After(start.In(zone).AddDate(0, 0, 1)) { //nolint:forbidigo // the same clock time a day later, not a day
		return Plan{}, badEnd("Enter an end time within a day of the start"), nil
	}
	return Plan{Start: start, End: &end}, nil, nil
}

func parseInstant(raw string) (time.Time, bool) {
	at, err := time.Parse(time.RFC3339, raw)
	return at, err == nil
}

func badEnd(message string) *refusal {
	return &refusal{status: http.StatusBadRequest, message: message, field: fieldScheduledEndAt}
}

// Overlap is a Visit the Doula already holds during a Plan. It names no
// Client: the caller may be a contractor who has no reach to that Engagement.
// VisitIndex is set where the request adds several Visits: which of them
// overlaps, counted from 0. The Visit it overlaps may be another of them.
type Overlap struct {
	VisitIndex     *int       `json:"visitIndex,omitempty"`
	StaffID        string     `json:"staffId"`
	StaffName      string     `json:"staffName"`
	ScheduledAt    time.Time  `json:"scheduledAt"`
	ScheduledEndAt *time.Time `json:"scheduledEndAt,omitempty"`
}

// OverlapResponse is the 409 a write that gives a Doula two Visits at once
// answers with, before anything is saved. The same request with allowOverlap
// goes through. A 409 for another reason carries no Overlaps.
type OverlapResponse struct {
	apierr.APIError
	Overlaps []Overlap `json:"overlaps,omitempty"`
}

// findOverlaps lists the Visits staffID holds at this Practice during plan,
// soonest first, leaving out exceptVisitID. A Visit with no planned end counts
// as its start alone, so it overlaps one it starts during or starts with and
// no other. One waiting for a new Doula is not counted (off_engagement.go).
func findOverlaps(ctx context.Context, tx *sql.Tx, practiceID, staffID string, plan Plan, exceptVisitID string) ([]Overlap, error) {
	if plan.Start == nil {
		return nil, nil
	}
	rows, err := tx.QueryContext(ctx, `SELECT s.id, s.name, v.scheduled_at, v.scheduled_end_at
		  FROM visits v
		  JOIN engagements e ON e.id = v.engagement_id
		  JOIN staff s ON s.id = v.staff_id
		 WHERE e.practice_id = $1 AND v.staff_id = $2 AND v.id IS DISTINCT FROM $3::uuid
		   AND v.scheduled_at > $4::timestamptz - interval '25 hours'
		   AND v.scheduled_at <= COALESCE($5::timestamptz, $4::timestamptz)
		   AND (v.scheduled_at = $4
		        OR (v.scheduled_at > $4 AND v.scheduled_at < $5)
		        OR (v.scheduled_at < $4 AND v.scheduled_end_at > $4))
		   AND NOT `+offEngagementBefore+`$6`+offEngagementAfter+`
		 ORDER BY v.scheduled_at, v.id`,
		practiceID, staffID, nullableID(exceptVisitID), *plan.Start, plan.End, clock.Now(ctx))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("visit: find overlaps: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var found []Overlap
	for rows.Next() {
		var o Overlap
		if err := rows.Scan(&o.StaffID, &o.StaffName, &o.ScheduledAt, &o.ScheduledEndAt); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("visit: scan overlap: %w", err)
		}
		found = append(found, o)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("visit: iterate overlaps: %w", err)
	}
	return found, nil
}

// warnOfOverlap answers the 409 when plan gives staffID two Visits at once and
// the caller has not allowed it. overlaps says a write that may continue does
// so over one, for its Activity entry.
func warnOfOverlap(w http.ResponseWriter, r *http.Request, c staffauth.Call, staffID string, plan Plan, exceptVisitID string, isAllowed bool) (overlaps, ok bool) {
	found, err := findOverlaps(r.Context(), c.Tx, c.PracticeID, staffID, plan, exceptVisitID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false, false
	}
	if len(found) > 0 && !isAllowed {
		writeOverlaps(w, found)
		return false, false
	}
	return len(found) > 0, true
}

func writeOverlaps(w http.ResponseWriter, found []Overlap) {
	apierr.WriteJSON(w, http.StatusConflict, OverlapResponse{
		Code:     apierr.CodeVisitOverlap,
		Message:  found[0].StaffName + " already has a Visit then",
		Overlaps: found,
	})
}

func withOverlap(diff map[string]any, overlaps bool) map[string]any {
	if overlaps {
		diff[activity.DiffKeyOverlapAllowed] = true
	}
	return diff
}
