package visit

import (
	"context"
	"net/http"
	"reflect"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/visitrequest"
)

// CreateRequest carries who the Visit is for and when it happens, both
// optional. StaffID names a colleague (#268) -- absent, null, or the
// caller's own id all mean "me", which is what a Doula logging her own
// Visit sends and is exactly what this route did before the field
// existed. It is named `staffId`, the same as ReassignRequest.StaffID, so
// the two moments of the one act take the one word.
//
// ScheduledAt is a pointer for the same absent/null/no-body reason (see
// apierr.DecodeJSONOptional). A *string here, not a *time.Time: a
// malformed value (json.Unmarshal failing straight into a time.Time)
// would otherwise surface as DecodeJSONOptional's generic "invalid
// request body" 400 rather than readPlan's own "scheduledAt must
// be an RFC3339 timestamp" -- deliberately narrower than
// CreateResponse/list.Visit's *time.Time below, which have no such
// format-message to lose.
//
// VisitRequestID, when present, answers the Client's waiting Visit Request
// on this Engagement with the Visit being added (#3685): the Visit and the
// answer are one transaction, and a request someone else just answered is a
// 409 that adds nothing.
//
// AllowOverlap adds a Visit the 409 OverlapResponse warned about (#3935).
type CreateRequest struct {
	StaffID        *string `json:"staffId"`
	ScheduledAt    *string `json:"scheduledAt"`
	ScheduledEndAt *string `json:"scheduledEndAt"`
	VisitRequestID *string `json:"visitRequestId"`
	AllowOverlap   bool    `json:"allowOverlap"`
}

// CreateResponse identifies the Visit row created. ScheduledAt is
// *time.Time, matching list.Visit's own field -- encoding/json already
// marshals it to RFC3339(Nano), so what this write echoes back is the
// exact value list.ListHandler would read for the same row, with no
// second hand-formatted copy to drift out of sync with it.
//
// NotifiedStaffIDs is who was emailed about the Visit (#2540): the Doula
// it names, unless she created it herself.
type CreateResponse struct {
	VisitID          string     `json:"visitId"`
	StaffID          string     `json:"staffId"`
	ScheduledAt      *time.Time `json:"scheduledAt,omitzero"`
	ScheduledEndAt   *time.Time `json:"scheduledEndAt,omitzero"`
	NotifiedStaffIDs []string   `json:"notifiedStaffIds"`
	// ClientEmailed is whether the Client is emailed about it (#4757).
	ClientEmailed bool `json:"clientEmailed"`
}

// CreateHandler creates a Visit under an Engagement, assigned to the
// Staff member the body names or, with no name in it, to the caller
// herself. Must be mounted behind staffauth.Middleware.
//
// A Visit created with a scheduledAt can move the Engagement itself from
// 'intake' to 'active' (#895); one created without leaves it alone. See
// the activation call at the end of this handler.
//
// Who may do which of those two, whether a named Staff member may be
// named at all, and whether she is granted an attachment for it are all
// `resolveAssignee`'s -- the one seam the reassign path uses too, so the
// two moments of the act can never drift apart.
//
// The role decision therefore has to come *after* the body is decoded,
// which is why this handler no longer opens with a role gate. A caller
// who cannot reach the Engagement at all is already refused upstream by
// staffauth.AttachingWrite, before any of this runs.
func CreateHandler(enq tasknudge.Enqueuer) apierr.Endpoint[CreateResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[CreateResponse], r *http.Request, c staffauth.Call) {
		engagementID := c.EngagementID
		if !clientstanding.ActAddVisit.RequireForEngagement(w, r, c.Tx, engagementID) {
			return
		}

		var req CreateRequest
		if !apierr.DecodeJSONOptional(w, r, &req) {
			return
		}
		if req.StaffID != nil && !staffauth.ParseUUID(w, "Staff member", *req.StaffID) {
			return
		}
		plan, ok := parsePlan(w, r, c, req.ScheduledAt, req.ScheduledEndAt)
		if !ok {
			return
		}
		if req.VisitRequestID != nil && !staffauth.ParseUUID(w, "Visit request", *req.VisitRequestID) {
			return
		}
		staffID, grants, ok := resolveAssignee(w, r, c, engagementID, req.StaffID)
		if !ok {
			return
		}
		if req.VisitRequestID != nil {
			if err := visitrequest.Lock(r.Context(), c.Tx, engagementID, *req.VisitRequestID); err != nil {
				visitrequest.WriteRefusal(w, err)
				return
			}
		}
		overlaps, ok := warnOfOverlap(w, r, c, staffID, plan, "", req.AllowOverlap)
		if !ok {
			return
		}

		visitID := uuid.NewString()
		if _, err := c.Tx.ExecContext(r.Context(),
			`INSERT INTO visits (id, engagement_id, staff_id, scheduled_at, scheduled_end_at) VALUES ($1, $2, $3, $4, $5)`,
			visitID, engagementID, staffID, plan.Start, plan.End,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		// assignedStaffId is on every entry, not only the naming-a-colleague
		// ones: "who was this Visit put on, and by whom" is one question, and
		// an entry that answers it only sometimes cannot be read back as an
		// answer at all. The actor is the Entry's own Actor, so the two
		// together say who did it and to whom.
		clientEmailed, err := tellClientOfAdded(r.Context(), c, visitID, plan, req.VisitRequestID != nil)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !recordVisitActivity(w, r, c, engagementID, visitID, activity.ActionVisitLogged, withClientEmailed(visitLoggedDiff(staffID, plan, overlaps), clientEmailed)) {
			// coverage:ignore reason: recordVisitActivity only reports false on a DB write failure, not exercised by unit tests
			return
		}

		if req.VisitRequestID != nil {
			if err := visitrequest.Answer(r.Context(), c.Tx, c.PracticeID, engagementID, *req.VisitRequestID, c.StaffID, visitID); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		// The attachment the Visit's assignee gets is grantAssignee's rule,
		// shared with the reassign path. It runs here, after the row and
		// the activity entry, so nothing is attached on a write that
		// failed.
		putOn, ok := grantAssignee(w, r, c, engagementID, staffID, grants)
		if !ok {
			// coverage:ignore reason: grantAssignee only reports false on a DB write failure, not exercised by unit tests
			return
		}
		notified := []string{}
		queued, err := queueAssigneeNotice(r, c, visitID, staffID, putOn)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if queued {
			notified = append(notified, staffID)
			tasknudge.Register(r.Context(), tasknudge.Fire(enq, tasknudge.StaffNotice))
		}

		// A Visit created already scheduled is "the first time a Visit is
		// scheduled" just as much as a later PATCH .../schedule is, so
		// both write paths run the one shared rule; a Visit created with
		// no scheduledAt (the "log a past meeting" shape) leaves the
		// Engagement where it is.
		if !activateOnScheduled(w, r, c, engagementID, visitID, activity.ActionVisitLogged, plan.Start) {
			// coverage:ignore reason: activateOnScheduled only reports false on a DB write failure, not exercised by unit tests
			return
		}

		w.JSON(http.StatusCreated, CreateResponse{
			VisitID:          visitID,
			StaffID:          staffID,
			ScheduledAt:      plan.Start,
			ScheduledEndAt:   plan.End,
			NotifiedStaffIDs: notified,
			ClientEmailed:    clientEmailed,
		})
	}, staffauth.Engagement()).Also(reflect.TypeFor[OverlapResponse]())
}

// tellClientOfAdded emails the Client that a Visit still to come was added, as
// several added together do (#4757). One that answers their request has an
// email of its own, queued with the answer.
func tellClientOfAdded(ctx context.Context, c staffauth.Call, visitID string, plan Plan, isAnswer bool) (bool, error) {
	if isAnswer {
		return visitrequest.CanEmail(ctx, c.Tx, c.EngagementID) //nolint:wrapcheck // visitrequest names its own failures
	}
	if plan.Start == nil || plan.isOver(clock.Now(ctx)) {
		return false, nil
	}
	return visitrequest.OneVisit{ //nolint:wrapcheck // visitrequest names its own failures
		PracticeID: c.PracticeID, EngagementID: c.EngagementID, StaffID: c.StaffID, VisitID: visitID,
	}.Tell(ctx, c.Tx)
}

// visitLoggedDiff is who the Visit was put on and, when it has one, the
// plan it is booked for, so Visits added in a row can be told apart (#3105).
func visitLoggedDiff(staffID string, plan Plan, overlaps bool) map[string]any {
	return withOverlap(map[string]any{
		"assignedStaffId":                   staffID,
		activity.DiffKeyVisitScheduledAt:    plan.Start,
		activity.DiffKeyVisitScheduledEndAt: plan.End,
	}, overlaps)
}
