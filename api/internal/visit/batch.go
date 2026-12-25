package visit

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"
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

// MaxBatchVisits is one Visit a night for twelve weeks, the length of a
// postpartum stay. Each Visit costs a read and two writes in the one
// transaction, so the request needs an end.
const MaxBatchVisits = 7 * 12

const (
	fieldVisits  = "visits"
	fieldStaffID = "staffId"
)

// BatchRequest is the body of a POST to CreateBatchHandler (#3936): every
// Visit to add, each spelled out. It carries no pattern of days, and none is
// kept.
type BatchRequest struct {
	Visits       []BatchVisit `json:"visits"`
	AllowOverlap bool         `json:"allowOverlap"`
}

// BatchVisit is one Visit of the request. StaffID and the times mean what they
// do on CreateRequest, except that ScheduledAt must be there.
type BatchVisit struct {
	StaffID        *string `json:"staffId"`
	ScheduledAt    *string `json:"scheduledAt"`
	ScheduledEndAt *string `json:"scheduledEndAt"`
}

// BatchResponse is the Visits added, in the order the request named them, and
// who was emailed about them: each Doula once, whatever her number of Visits.
type BatchResponse struct {
	Visits           []AddedVisit `json:"visits"`
	NotifiedStaffIDs []string     `json:"notifiedStaffIds"`
	// ClientEmailed is whether the Client is emailed about them (#4757).
	ClientEmailed bool `json:"clientEmailed"`
}

// AddedVisit is one Visit CreateBatchHandler added.
type AddedVisit struct {
	VisitID        string     `json:"visitId"`
	StaffID        string     `json:"staffId"`
	ScheduledAt    time.Time  `json:"scheduledAt"`
	ScheduledEndAt *time.Time `json:"scheduledEndAt,omitzero"`
}

type plannedVisit struct {
	id       string
	who      assignee
	plan     Plan
	overlaps bool
}

// CreateBatchHandler adds several Visits to one Engagement in one transaction
// (#3936). Each passes the checks CreateHandler makes and is an ordinary Visit
// afterward.
//
// Every Visit is checked before the first is written: the middleware commits
// this transaction even when the answer is a refusal, so a refusal after a
// write would leave part of the set behind.
func CreateBatchHandler(enq tasknudge.Enqueuer) apierr.Endpoint[BatchResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[BatchResponse], r *http.Request, c staffauth.Call) {
		if !clientstanding.ActAddVisit.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
			return
		}
		var req BatchRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if n := len(req.Visits); n < 1 || n > MaxBatchVisits {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldVisits,
				fmt.Sprintf("Add from 1 to %d Visits at a time", MaxBatchVisits))
			return
		}
		visits, refused, err := planBatch(r.Context(), c, req.Visits)
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if refused != nil {
			refused.write(w)
			return
		}
		found, err := batchOverlaps(r.Context(), c, visits)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if len(found) > 0 && !req.AllowOverlap {
			writeOverlaps(w, found)
			return
		}

		canEmail, err := visitrequest.CanEmail(r.Context(), c.Tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		notified, ok := addBatch(w, r, c, visits, canEmail)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; a failed statement aborts the transaction, so nothing is kept, not exercised by unit tests
			return
		}
		if len(notified) > 0 {
			tasknudge.Register(r.Context(), tasknudge.Fire(enq, tasknudge.StaffNotice))
		}
		added := make([]AddedVisit, 0, len(visits))
		for _, v := range visits {
			added = append(added, AddedVisit{VisitID: v.id, StaffID: v.who.staffID, ScheduledAt: *v.plan.Start, ScheduledEndAt: v.plan.End})
		}
		now := clock.Now(r.Context())
		isAnyAhead := slices.ContainsFunc(visits, func(v plannedVisit) bool { return !v.plan.isOver(now) })
		w.JSON(http.StatusCreated, BatchResponse{Visits: added, NotifiedStaffIDs: notified, ClientEmailed: canEmail && isAnyAhead})
	}, staffauth.Engagement()).Also(reflect.TypeFor[OverlapResponse]())
}

// planBatch checks every Visit of the request, and writes nothing. A refusal
// names the first one it is about: details key "visits[1].scheduledAt" for the
// second.
func planBatch(ctx context.Context, c staffauth.Call, requested []BatchVisit) ([]plannedVisit, *refusal, error) {
	loadZone := practiceZone(ctx, c)
	decided := map[string]assignee{}
	visits := make([]plannedVisit, 0, len(requested))
	for i, v := range requested {
		plan, refused, err := readPlan(loadZone, v.ScheduledAt, v.ScheduledEndAt)
		if err != nil {
			return nil, nil, err
		}
		if refused != nil {
			return nil, inBatch(i, refused, fieldScheduledAt), nil
		}
		if plan.Start == nil {
			return nil, inBatch(i, &refusal{status: http.StatusBadRequest, message: "Enter the day and time of the Visit"}, fieldScheduledAt), nil
		}
		staffID := c.StaffID
		if v.StaffID != nil {
			parsed, ok := parseID(*v.StaffID)
			if !ok {
				return nil, inBatch(i, &refusal{status: http.StatusBadRequest, message: "Invalid staff id"}, fieldStaffID), nil
			}
			staffID = parsed
		}
		who, isDecided := decided[staffID]
		if !isDecided {
			who, refused, err = decideAssignee(ctx, c, c.EngagementID, &staffID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return nil, nil, err
			}
			if refused != nil {
				return nil, inBatch(i, refused, fieldStaffID), nil
			}
			decided[staffID] = who
		}
		visits = append(visits, plannedVisit{id: uuid.NewString(), who: who, plan: plan})
	}
	return visits, nil, nil
}

func parseID(raw string) (string, bool) {
	id, err := uuid.Parse(raw)
	return id.String(), err == nil
}

func inBatch(i int, rf *refusal, fallbackField string) *refusal {
	field := rf.field
	if field == "" {
		field = fallbackField
	}
	rf.field = fmt.Sprintf("%s[%d].%s", fieldVisits, i, field)
	return rf
}

// batchOverlaps lists, for each Visit of the set, its Doula's saved Visits at
// that time and the first earlier one of the set at that time. It marks every
// Visit that overlaps another.
func batchOverlaps(ctx context.Context, c staffauth.Call, visits []plannedVisit) ([]Overlap, error) {
	var all []Overlap
	for i := range visits {
		v := &visits[i]
		found, err := findOverlaps(ctx, c.Tx, c.PracticeID, v.who.staffID, v.plan, "")
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
		isNamed := false
		for j := range visits[:i] {
			other := &visits[j]
			if other.who.staffID != v.who.staffID || !v.plan.overlaps(other.plan) {
				continue
			}
			other.overlaps = true
			if isNamed {
				continue
			}
			isNamed = true
			name, err := staffName(ctx, c.Tx, v.who.staffID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return nil, err
			}
			found = append(found, Overlap{StaffID: v.who.staffID, StaffName: name, ScheduledAt: *other.plan.Start, ScheduledEndAt: other.plan.End})
		}
		if len(found) == 0 {
			continue
		}
		v.overlaps = true
		for k := range found {
			found[k].VisitIndex = &i
		}
		all = append(all, found...)
	}
	return all, nil
}

// overlaps is findOverlaps's rule between two Plans that each have a Start.
func (p Plan) overlaps(other Plan) bool {
	return p.Start.Equal(*other.Start) || p.holds(*other.Start) || other.holds(*p.Start)
}

func (p Plan) holds(at time.Time) bool {
	return p.End != nil && at.After(*p.Start) && at.Before(*p.End)
}

func (p Plan) isOver(now time.Time) bool {
	end := p.Start
	if p.End != nil {
		end = p.End
	}
	return !end.After(now)
}

// soonestReadsFirst gives each Visit's Activity entry an id. The entries share
// one instant and every ledger reads the newest first, the highest id first
// within an instant, so the soonest Visit takes the highest.
func soonestReadsFirst(soonestFirst []plannedVisit) map[string]string {
	ids := make([]string, len(soonestFirst))
	for i := range ids {
		ids[i] = uuid.NewString()
	}
	slices.SortFunc(ids, func(a, b string) int { return strings.Compare(b, a) })
	byVisit := make(map[string]string, len(ids))
	for i, v := range soonestFirst {
		byVisit[v.id] = ids[i]
	}
	return byVisit
}

func staffName(ctx context.Context, tx *sql.Tx, staffID string) (string, error) {
	var name string
	if err := tx.QueryRowContext(ctx, `SELECT name FROM staff WHERE id = $1`, staffID).Scan(&name); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("visit: read Staff name: %w", err)
	}
	return name, nil
}

// addBatch writes the checked set: each Visit and its Activity entry, then
// once for each Doula an attachment and one email, then the Client's one
// Notification and the Engagement's move to active on the soonest Visit. It
// returns who was emailed.
func addBatch(w http.ResponseWriter, r *http.Request, c staffauth.Call, visits []plannedVisit, canEmailClient bool) (notified []string, ok bool) {
	now := clock.Now(r.Context())
	soonestFirst := slices.SortedStableFunc(slices.Values(visits), func(a, b plannedVisit) int { return a.plan.Start.Compare(*b.plan.Start) })
	entryIDs := soonestReadsFirst(soonestFirst)
	ids := make([]string, 0, len(visits))
	for _, v := range visits {
		if _, err := c.Tx.ExecContext(r.Context(),
			`INSERT INTO visits (id, engagement_id, staff_id, scheduled_at, scheduled_end_at) VALUES ($1, $2, $3, $4, $5)`,
			v.id, c.EngagementID, v.who.staffID, v.plan.Start, v.plan.End,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return nil, false
		}
		diff := visitLoggedDiff(v.who.staffID, v.plan, v.overlaps)
		if len(visits) > 1 {
			diff[activity.DiffKeyVisitsAddedTogether] = len(visits)
		}
		withClientEmailed(diff, canEmailClient && !v.plan.isOver(now))
		if !recordVisitActivityAs(w, r, c, c.EngagementID, v.id, entryIDs[v.id], activity.ActionVisitLogged, diff) {
			// coverage:ignore reason: recordVisitActivity only reports false on a DB write failure, not exercised by unit tests
			return nil, false
		}
		ids = append(ids, v.id)
	}

	ahead := map[string][]string{}
	for _, v := range soonestFirst {
		if !v.plan.isOver(now) {
			ahead[v.who.staffID] = append(ahead[v.who.staffID], v.id)
		}
	}
	notified = []string{}
	seen := map[string]bool{}
	for _, v := range soonestFirst {
		if seen[v.who.staffID] {
			continue
		}
		seen[v.who.staffID] = true
		putOn, ok := grantAssignee(w, r, c, c.EngagementID, v.who.staffID, v.who.grants)
		if !ok {
			// coverage:ignore reason: grantAssignee only reports false on a DB write failure, not exercised by unit tests
			return nil, false
		}
		toCome := ahead[v.who.staffID]
		about := v.id
		if len(toCome) > 0 {
			about = toCome[0]
		} else if !putOn {
			continue
		}
		queued, err := queueAssigneeNotice(r, c, about, v.who.staffID, putOn, toCome...)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return nil, false
		}
		if queued {
			notified = append(notified, v.who.staffID)
		}
	}

	if err := visitrequest.QueueAdded(r.Context(), c.Tx, c.PracticeID, c.EngagementID, c.StaffID, ids); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, false
	}
	first := soonestFirst[0]
	return notified, activateOnScheduled(w, r, c, c.EngagementID, first.id, activity.ActionVisitLogged, first.plan.Start)
}
