package oncall

import (
	"cmp"
	"context"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

// The sentences the bulk act says that a single gap's form does not.
const (
	MsgBirthsChanged        = "The births on call changed since you checked. Check them again."
	MsgNoBirthsChosen       = "There are no births to record this time on."
	MsgIdempotencyKeyNeeded = "Send an Idempotency-Key header with the request."
	MsgStartsAtMalformed    = "The From day and time is not a real one. Enter it again."
	MsgEndsAtMalformed      = "The Until day and time is not a real one. Enter it again."
	fieldBirths             = "births"
)

// GapTime is a run of time, from StartsAt until EndsAt.
type GapTime struct {
	StartsAt time.Time `json:"startsAt"`
	EndsAt   time.Time `json:"endsAt"`
}

// GapPreviewBirth is one birth a time of a Doula's meets, with who else on the
// birth can cover it. Times is what the act would record there: her own days
// on the birth, less what ExistingGaps already hold. It is empty where they
// hold all of it, and more than one run where they sit in its middle.
type GapPreviewBirth struct {
	EngagementID string           `json:"engagementId"`
	ClientName   string           `json:"clientName"`
	Times        []GapTime        `json:"times"`
	CoverOptions []StaffReference `json:"coverOptions"`
	ExistingGaps []Gap            `json:"existingGaps"`
}

// GapPreview is every birth a time meets for one Doula.
type GapPreview struct {
	Births []GapPreviewBirth `json:"births"`
}

// BulkGapRequest is the body of the act that records one time on every
// birth it meets. Births names each birth to write on and who covers it.
type BulkGapRequest struct {
	StaffID  string         `json:"staffId"`
	StartsAt *time.Time     `json:"startsAt"`
	EndsAt   *time.Time     `json:"endsAt"`
	Reason   *string        `json:"reason"`
	Births   []BulkGapBirth `json:"births"`
}

// BulkGapBirth is one birth the act writes a gap on.
type BulkGapBirth struct {
	EngagementID    string  `json:"engagementId"`
	CoveringStaffID *string `json:"coveringStaffId"`
}

// BulkGapResponse is the gaps the act wrote, in the request's order: one per
// birth, or one per run of time where a gap already there splits it.
type BulkGapResponse struct {
	Gaps []Gap `json:"gaps"`
}

// gapHit is a birth a time meets: the Engagement, the time cut to the
// Doula's own days on it, her gaps already in force over that cut, and the
// runs of it they leave. A time that meets several of her stretches is one
// run, from the first to the last.
type gapHit struct {
	engagement engagementOnCall
	cut        GapTime
	existing   []Gap
	times      []GapTime
}

// timesLeft is the runs of whole that no gap in taken holds. taken is in order
// of its start, as liveGapsSelect reads it.
func timesLeft(whole GapTime, taken []Gap) []GapTime {
	left := []GapTime{}
	from := whole.StartsAt
	for _, g := range taken {
		if g.StartsAt.After(from) {
			left = append(left, GapTime{StartsAt: from, EndsAt: g.StartsAt})
		}
		from = later(from, g.EndsAt)
	}
	if from.Before(whole.EndsAt) {
		left = append(left, GapTime{StartsAt: from, EndsAt: whole.EndsAt})
	}
	return left
}

// hitBirths finds the live births staffID holds a granted Attachment on
// whose days she is on call for meet [startsAt, endsAt). The read is by
// her Attachment, in the query (ADR-0008 Reach), so it holds only her own
// Engagements. Her days are her stretches, or the whole window without
// any, and the time is cut to them so a backup's evening before her days
// begin raises nothing.
func hitBirths(call staffauth.Call, r *http.Request, settings practiceSettings, staffID string, startsAt, endsAt time.Time) ([]gapHit, error) {
	engagements, err := loadEngagements(r.Context(), call.Tx, call.PracticeID, settings, engagementsFilter{attachedStaffID: staffID})
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	var hits []gapHit
	var ids []string
	for _, e := range engagements {
		if e.window == nil {
			continue
		}
		i := slices.IndexFunc(e.doulas, func(d attachedDoula) bool { return d.staffID == staffID })
		met := meeting(e.window.Held(e.doulas[i].stretches), daysOf(startsAt, endsAt, settings.clock))
		if len(met) == 0 {
			continue
		}
		from, to := Window{Start: met[0].Start, End: met[len(met)-1].End}.Bounds(settings.clock)
		cutStart, cutEnd := later(startsAt, from), earlier(endsAt, to)
		hits = append(hits, gapHit{engagement: e, cut: GapTime{StartsAt: cutStart, EndsAt: cutEnd}, existing: []Gap{}})
		ids = append(ids, e.id)
	}
	if len(hits) == 0 {
		return nil, nil
	}
	live, err := loadLiveGaps(r.Context(), call.Tx, ids, startsAt, endsAt)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	for i := range hits {
		hit := &hits[i]
		for _, g := range live[hit.engagement.id] {
			if g.StaffID == staffID && g.StartsAt.Before(hit.cut.EndsAt) && g.EndsAt.After(hit.cut.StartsAt) {
				hit.existing = append(hit.existing, g)
			}
		}
		hit.times = timesLeft(hit.cut, hit.existing)
	}
	slices.SortFunc(hits, func(a, b gapHit) int {
		return cmp.Or(strings.Compare(a.engagement.clientName, b.engagement.clientName), strings.Compare(a.engagement.id, b.engagement.id))
	})
	return hits, nil
}

// hitsOrRefuse is hitBirths with the Practice's settings read first, writing
// the refusal itself when a read fails.
func hitsOrRefuse(w http.ResponseWriter, r *http.Request, call staffauth.Call, staffID string, startsAt, endsAt time.Time) (practiceSettings, []gapHit, bool) {
	settings, err := loadPracticeSettings(r.Context(), call.Tx, call.PracticeID)
	var hits []gapHit
	if err == nil {
		hits, err = hitBirths(call, r, settings, staffID, startsAt, endsAt)
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return practiceSettings{}, nil, false
	}
	return settings, hits, true
}

func later(a, b time.Time) time.Time {
	if a.After(b) {
		return a
	}
	return b
}

func earlier(a, b time.Time) time.Time {
	if a.Before(b) {
		return a
	}
	return b
}

// refuseBulkAsk checks the Doula and the time the act is about, writing
// the refusal itself: nobody named, a colleague a Doula may not name, or a
// time that is missing or runs backward.
func refuseBulkAsk(w http.ResponseWriter, call staffauth.Call, staffID string, startsAt, endsAt *time.Time) bool {
	details := map[string]string{}
	if staffID == "" {
		details[fieldStaffID] = MsgStaffIDNeeded
	}
	if startsAt == nil {
		details[fieldStartsAt] = MsgStartsAtRequired
	}
	if endsAt == nil {
		details[fieldEndsAt] = MsgEndsAtRequired
	}
	if startsAt != nil && endsAt != nil && !endsAt.After(*startsAt) {
		details[fieldEndsAt] = MsgEndsBeforeStarts
	}
	if len(details) > 0 {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "This time could not be saved.", details)
		return true
	}
	if staffID != call.StaffID && !call.Reader.IsOwnerOrAdmin() {
		apierr.Write(w, http.StatusForbidden, apierr.CodeForbidden, MsgOnlyYourOwnGap, nil)
		return true
	}
	return false
}

// PreviewGapsHandler reads the births a time a Doula cannot be reached
// meets, before anything is saved: each with who can cover it, and the gap
// already recorded there. A Doula may ask only about herself; an Owner or
// an Admin about any Doula.
//
// Must be mounted behind staffauth.Middleware.
func PreviewGapsHandler() apierr.Endpoint[GapPreview] {
	return staffauth.HandlerOf(func(w apierr.Reply[GapPreview], r *http.Request, call staffauth.Call) {
		query := r.URL.Query()
		staffID := query.Get("staffId")
		malformed := map[string]string{}
		startsAt, ok := parseInstant(query.Get(fieldStartsAt))
		if !ok {
			malformed[fieldStartsAt] = MsgStartsAtMalformed
		}
		endsAt, ok := parseInstant(query.Get(fieldEndsAt))
		if !ok {
			malformed[fieldEndsAt] = MsgEndsAtMalformed
		}
		if len(malformed) > 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "This time could not be read.", malformed)
			return
		}
		if refuseBulkAsk(w, call, staffID, startsAt, endsAt) {
			return
		}
		_, hits, ok := hitsOrRefuse(w, r, call, staffID, *startsAt, *endsAt)
		if !ok {
			// coverage:ignore reason: hitsOrRefuse refuses only on a DB failure, not exercised by unit tests
			return
		}
		out := GapPreview{Births: []GapPreviewBirth{}}
		for _, h := range hits {
			options := []StaffReference{}
			for _, d := range h.engagement.doulas {
				if d.staffID != staffID {
					options = append(options, StaffReference{StaffID: d.staffID, Name: d.name})
				}
			}
			out.Births = append(out.Births, GapPreviewBirth{
				EngagementID: h.engagement.id,
				ClientName:   h.engagement.clientName,
				Times:        h.times,
				CoverOptions: options,
				ExistingGaps: h.existing,
			})
		}
		w.JSON(http.StatusOK, out)
	})
}

// parseInstant reads an RFC 3339 instant, or nil where there is none. ok is
// false where there is something and it is not one.
func parseInstant(s string) (at *time.Time, ok bool) {
	if s == "" {
		return nil, true
	}
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		return nil, false
	}
	return &t, true
}

// lockDoula holds back a second act about the same Doula at this Practice
// until the first commits: it locks her granted Attachments, so the second
// reads the gaps the first wrote.
func lockDoula(ctx context.Context, call staffauth.Call, staffID string) error {
	if _, err := call.Tx.ExecContext(ctx,
		`SELECT 1 FROM engagement_attachments ea
		   JOIN engagements e ON e.id = ea.engagement_id
		  WHERE ea.staff_id = $1 AND e.practice_id = $2 AND ea.state = 'granted'
		  ORDER BY ea.id
		  FOR UPDATE OF ea`,
		staffID, call.PracticeID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("oncall: lock the Doula's attachments: %w", err)
	}
	return nil
}

// RecordGapsHandler records one time a Doula cannot be reached on every
// birth it meets, in one transaction: a Coverage gap on each birth, cut to
// her own days there less what she already has there, through the same checks
// and ledger entry a single gap takes. Every birth left with nobody covering
// queues one Notification, and the worker is nudged once.
//
// The births in the body must be exactly the births the time meets now
// that her gaps do not already hold whole; anything else is a 409, so the
// person never records on a set she did not see. Nothing is written when
// any birth is refused.
//
// Must be mounted behind staffauth.Middleware and idempotency.Wrap.
func RecordGapsHandler(enq tasknudge.Enqueuer) apierr.Endpoint[BulkGapResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[BulkGapResponse], r *http.Request, call staffauth.Call) {
		if r.Header.Get("Idempotency-Key") == "" {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, MsgIdempotencyKeyNeeded, nil)
			return
		}
		var req BulkGapRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if refuseBulkAsk(w, call, req.StaffID, req.StartsAt, req.EndsAt) {
			return
		}
		if len(req.Births) == 0 {
			apierr.Write(w, http.StatusUnprocessableEntity, apierr.CodeInvalidArgument, "This time could not be saved.",
				map[string]string{fieldBirths: MsgNoBirthsChosen})
			return
		}
		if err := lockDoula(r.Context(), call, req.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		settings, hits, ok := hitsOrRefuse(w, r, call, req.StaffID, *req.StartsAt, *req.EndsAt)
		if !ok {
			// coverage:ignore reason: hitsOrRefuse refuses only on a DB failure, not exercised by unit tests
			return
		}
		writes, ok := matchWrites(hits, req.Births)
		if !ok {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgBirthsChanged, nil)
			return
		}

		facts := make([]gapFacts, len(writes))
		details := map[string]string{}
		for i, h := range writes {
			f, refused := newGapWrite(call, settings, h.engagement).check(GapRequest{
				StaffID: req.StaffID, StartsAt: &h.time.StartsAt, EndsAt: &h.time.EndsAt,
				Reason: req.Reason, CoveringStaffID: req.Births[h.index].CoveringStaffID,
			})
			for field, message := range refused {
				if field == fieldCoveringStaffID {
					field = fmt.Sprintf("%s[%d].%s", fieldBirths, h.index, fieldCoveringStaffID)
				}
				details[field] = message
			}
			facts[i] = f
		}
		if len(details) > 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "This time could not be saved.", details)
			return
		}

		out := BulkGapResponse{Gaps: []Gap{}}
		told := map[string]bool{}
		covers := map[string]*coverWrite{}
		for i, h := range writes {
			c := newGapWrite(call, settings, h.engagement)
			gapID, err := c.insertGap(r.Context(), facts[i])
			if err == nil {
				err = c.record(r.Context(), activity.ActionCoverageGapCreated, gapDiff{GapID: gapID, After: &facts[i]})
			}
			if err == nil && !told[c.engagementID] {
				told[c.engagementID], err = c.tellNobodyCovers(r.Context(), gapID, facts[i])
			}
			var g Gap
			if err == nil {
				g, err = readGap(r.Context(), call.Tx, gapID)
			}
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			out.Gaps = append(out.Gaps, g)
			if by := facts[i].CoveringStaffID; by != nil {
				if covers[*by] == nil {
					covers[*by] = &coverWrite{write: c}
				}
				covers[*by].gapIDs = append(covers[*by].gapIDs, g.ID)
			}
		}
		for staffID, cover := range covers {
			if err := cover.write.tellCover(r.Context(), staffID, cover.gapIDs...); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		if slices.Contains(slices.Collect(maps.Values(told)), true) {
			tasknudge.Register(r.Context(), tasknudge.Fire(enq, tasknudge.CoverageGap))
		}
		w.JSON(http.StatusCreated, out)
	})
}

type coverWrite struct {
	write  gapWrite
	gapIDs []string
}

// gapWriteAt is one gap the act writes: the hit it is on, its run of time, and
// the place of its birth in the request body.
type gapWriteAt struct {
	gapHit
	time  GapTime
	index int
}

// matchWrites pairs the request's births with the hits still to write on,
// in the request's order. ok is false unless the two are the same set: a
// birth named twice, a birth the time no longer meets, gaps that now hold all
// of it, or a hit the request left out.
func matchWrites(hits []gapHit, births []BulkGapBirth) ([]gapWriteAt, bool) {
	writable := map[string]gapHit{}
	for _, h := range hits {
		if len(h.times) > 0 {
			writable[h.engagement.id] = h
		}
	}
	if len(writable) != len(births) {
		return nil, false
	}
	out := make([]gapWriteAt, 0, len(births))
	for i, b := range births {
		h, found := writable[b.EngagementID]
		if !found {
			return nil, false
		}
		delete(writable, b.EngagementID)
		for _, t := range h.times {
			out = append(out, gapWriteAt{gapHit: h, time: t, index: i})
		}
	}
	return out, true
}
