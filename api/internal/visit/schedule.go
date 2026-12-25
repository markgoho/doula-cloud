package visit

import (
	"context"
	"net/http"
	"reflect"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/devicetime"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/visitrequest"
)

// ScheduleRequest carries the Visit's new scheduled instant. ScheduledAt
// nil (an explicit `null` or the key absent) clears it -- a sibling of
// ReassignRequest's single-field shape, and the same tri-state
// readPlan already gives CreateHandler. A *string, not a
// *time.Time, for the same "keep readPlan's own 400 message"
// reason CreateRequest's own field is.
//
// The body states the whole plan: a ScheduledEndAt left out clears the end, as
// a ScheduledAt left out clears the day (#3935).
type ScheduleRequest struct {
	ScheduledAt    *string `json:"scheduledAt"`
	ScheduledEndAt *string `json:"scheduledEndAt"`
	AllowOverlap   bool    `json:"allowOverlap"`
	Was
}

// ScheduleResponse confirms a Visit's scheduled instant after the write.
// ScheduledAt is *time.Time, matching list.Visit and CreateResponse.
type ScheduleResponse struct {
	VisitID        string     `json:"visitId"`
	ScheduledAt    *time.Time `json:"scheduledAt,omitzero"`
	ScheduledEndAt *time.Time `json:"scheduledEndAt,omitzero"`
	// ClientEmailed is whether the Client is emailed about it (#4757).
	ClientEmailed bool `json:"clientEmailed"`
}

// ScheduleHandler sets, changes or clears a Visit's plan, its scheduled_at
// (#250) and scheduled_end_at (#3935) --
// a sibling of ReassignHandler, not an extension of it: the two edit
// unrelated fields, and forcing a caller who only wants to reschedule to
// also restate who the Visit is assigned to (ReassignRequest.StaffID is
// required) would be the wrong shape for this write. Must be mounted
// behind staffauth.Middleware.
//
// Setting a scheduled instant has one effect beyond the Visit row: it can
// move the Engagement itself from 'intake' to 'active' (#895). See the
// activation call at the end of this handler.
//
// No role gate of its own (#268). Setting the date of a Visit that
// already exists is the Admin's own job -- ADR-0006 grants her the Staff
// roster precisely because "booking a Visit means picking a Doula" -- so
// gating it on the Doula role refused the one person whose job the
// glossary says this is, while the screen offered her the control anyway.
// What is left is NotesHandler's rule, which is ADR-0008's read rule:
// staffauth.AttachingWrite has already refused any caller who may not
// reach this Engagement at all. Who a Visit is *for* is a different act
// with a stricter rule -- see assignee in roles.go.
func ScheduleHandler() apierr.Endpoint[ScheduleResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ScheduleResponse], r *http.Request, c staffauth.Call) {
		engagementID, visitID := c.EngagementID, c.ID("visitId")

		var req ScheduleRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		plan, ok := parsePlan(w, r, c, req.ScheduledAt, req.ScheduledEndAt)
		if !ok {
			return
		}

		// The Visit row is locked before it is read, so scheduledAtBefore
		// below is the value the UPDATE actually overwrites. The shared
		// transaction alone does not give that: under READ COMMITTED a
		// plain SELECT takes no row lock, so two concurrent reschedules
		// could both read the same original instant, and the second
		// entry would claim a "before" the first write had already
		// replaced (#922). SELECT ... FOR UPDATE blocks on a competing
		// writer and then re-reads the row it committed, so the pair
		// recorded is always the move that actually took place -- the
		// same mechanism ReassignHandler's own locking read uses (#887),
		// needed here whichever direction the write goes, since a set, a
		// change and a clear all edit the identical column.
		//
		// engagement_id is filtered explicitly here too, on top of the
		// RLS scoping staffauth.Middleware already set up on tx, matching
		// ReassignHandler's own reasoning: a Visit can't be rescheduled
		// via an engagementId/visitId pair that don't actually belong
		// together. Its NOT FOUND is this route's 404, same as
		// ReassignHandler's own missing-Visit case.
		var previous Plan
		var staffID string
		if !lockVisit(w, r, c.Tx, `SELECT scheduled_at, scheduled_end_at, staff_id FROM visits WHERE id = $1 AND engagement_id = $2 FOR UPDATE`,
			visitID, engagementID, &previous.Start, &previous.End, &staffID) {
			return
		}
		isSaved := sameTime(previous.Start, plan.Start) && sameTime(previous.End, plan.End)
		if req.changedSince(r.Context(), w, Values{ScheduledAt: previous.Start, ScheduledEndAt: previous.End}, isSaved, func(a, b Values) bool {
			return sameTime(a.ScheduledAt, b.ScheduledAt) && sameTime(a.ScheduledEndAt, b.ScheduledEndAt)
		}) {
			return
		}
		if isSaved && devicetime.From(r.Context()) != nil {
			apierr.WriteJSON(w, http.StatusOK, ScheduleResponse{VisitID: visitID, ScheduledAt: plan.Start, ScheduledEndAt: plan.End})
			return
		}
		overlaps, ok := warnOfOverlap(w, r, c, staffID, plan, visitID, req.AllowOverlap)
		if !ok {
			return
		}

		if _, err := c.Tx.ExecContext(r.Context(),
			`UPDATE visits SET scheduled_at = $1, scheduled_end_at = $2 WHERE id = $3 AND engagement_id = $4`,
			plan.Start, plan.End, visitID, engagementID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		clientEmailed, err := tellClientOfChange(r.Context(), c, visitID, previous, plan)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !recordVisitActivity(w, r, c, engagementID, visitID, activity.ActionVisitScheduled, withClientEmailed(withOverlap(map[string]any{
			"scheduledAtBefore":    previous.Start,
			"scheduledAtAfter":     plan.Start,
			"scheduledEndAtBefore": previous.End,
			"scheduledEndAtAfter":  plan.End,
		}, overlaps), clientEmailed)) {
			// coverage:ignore reason: recordVisitActivity only reports false on a DB write failure, not exercised by unit tests
			return
		}

		// Setting an instant is the move's trigger; clearing one is the
		// opposite act and activates nothing. Both answers are
		// activateOnScheduled's, shared with CreateHandler.
		if !activateOnScheduled(w, r, c, engagementID, visitID, activity.ActionVisitScheduled, plan.Start) {
			// coverage:ignore reason: activateOnScheduled only reports false on a DB write failure, not exercised by unit tests
			return
		}

		apierr.WriteJSON(w, http.StatusOK, ScheduleResponse{
			VisitID:        visitID,
			ScheduledAt:    plan.Start,
			ScheduledEndAt: plan.End,
			ClientEmailed:  clientEmailed,
		})
	}, staffauth.PathID("Visit", "visitId"), staffauth.Engagement()).Also(reflect.TypeFor[OverlapResponse](), reflect.TypeFor[ChangedResponse]())
}

// tellClientOfChange emails the Client that a Visit still to come was moved,
// was given its first day or lost its day (#4757). A Visit that is over tells
// nobody, whichever way it is moved, and neither does one saved as it was.
func tellClientOfChange(ctx context.Context, c staffauth.Call, visitID string, before, after Plan) (bool, error) {
	now := clock.Now(ctx)
	isSame := sameTime(before.Start, after.Start) && sameTime(before.End, after.End)
	if isSame || !before.mayBeAhead(now) || !after.mayBeAhead(now) {
		return false, nil
	}
	return visitrequest.OneVisit{ //nolint:wrapcheck // visitrequest names its own failures
		PracticeID: c.PracticeID, EngagementID: c.EngagementID, StaffID: c.StaffID, VisitID: visitID,
		IsChange: before.Start != nil, IsDayCleared: after.Start == nil,
	}.Tell(ctx, c.Tx)
}

// mayBeAhead reports whether p has no day, or one that is not over at now.
func (p Plan) mayBeAhead(now time.Time) bool { return p.Start == nil || !p.isOver(now) }

func withClientEmailed(diff map[string]any, clientEmailed bool) map[string]any {
	if clientEmailed {
		diff[activity.DiffKeyClientEmailed] = true
	}
	return diff
}
