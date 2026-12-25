package oncall

import (
	"cmp"
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"slices"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/staffnotice"
)

// The refusals the days write owns.
const (
	MsgDaysNotSaved   = "We couldn't save the on-call days."
	MsgNotAttached    = "This doula isn't on this birth."
	MsgDoulaNeeded    = "Choose a doula."
	MsgDoulaTwice     = "This doula is named twice."
	MsgDayNeeded      = "Enter a first day or a last day."
	MsgDayMalformed   = "Enter a date, such as 2026-10-09."
	MsgDaysOrder      = "The last day must be on or after the first day."
	MsgStretchOverlap = "These days overlap other days this doula is on call."
)

// DoulaDays is one Doula's stretches on a birth. None means she is on call
// for the whole window.
type DoulaDays struct {
	StaffID   string    `json:"staffId"`
	Stretches []Stretch `json:"stretches"`
}

// DaysRequest replaces the stretches of each Doula it names, and leaves
// every other Doula on the birth alone.
type DaysRequest struct {
	Doulas []DoulaDays `json:"doulas"`
}

// DaysResponse is the stretches as stored.
type DaysResponse struct {
	Doulas []DoulaDays `json:"doulas"`
}

// PutDaysHandler sets which days each named Doula is on call for a birth.
// All of them are saved or none is, so two Doulas who alternate are never
// left with one half of it. Owner and Admin only, declared at the mount,
// the pair that schedules. Each Doula whose days change is an entry of her
// own in the Engagement's Activity.
//
// Must be mounted behind staffauth.Middleware.
func PutDaysHandler() apierr.Endpoint[DaysResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[DaysResponse], r *http.Request, c staffauth.Call) {
		var req DaysRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if details := req.normalize(); len(details) > 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, MsgDaysNotSaved, details)
			return
		}
		attachments, err := lockAttachments(r.Context(), c, req.Doulas)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if len(attachments) != len(req.Doulas) {
			apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, MsgNotAttached, nil)
			return
		}
		for _, d := range req.Doulas {
			if err := replaceStretches(r.Context(), c, attachments[d.StaffID], d); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		w.JSON(http.StatusOK, DaysResponse{Doulas: append([]DoulaDays{}, req.Doulas...)})
	}, staffauth.EngagementID())
}

// normalize turns blank days into open ones and puts each Doula's stretches
// in order of their first day. It returns what is wrong, keyed by the place
// in the body as it was sent.
func (req DaysRequest) normalize() map[string]string {
	details := map[string]string{}
	if len(req.Doulas) == 0 {
		details["doulas"] = MsgDoulaNeeded
	}
	named := map[string]bool{}
	for i := range req.Doulas {
		d := &req.Doulas[i]
		if named[d.StaffID] {
			details[fmt.Sprintf("doulas[%d].staffId", i)] = MsgDoulaTwice
		}
		named[d.StaffID] = true
		at := func(stretch int, field string) string {
			return fmt.Sprintf("doulas[%d].stretches[%d].%s", i, stretch, field)
		}
		isSound := true
		for j := range d.Stretches {
			s := &d.Stretches[j]
			s.From, s.To = blankToNil(s.From), blankToNil(s.To)
			if field, message := s.fault(); field != "" {
				details[at(j, field)] = message
				isSound = false
			}
		}
		if !isSound {
			continue
		}
		for j := range d.Stretches {
			if slices.ContainsFunc(d.Stretches[:j], d.Stretches[j].overlaps) {
				details[at(j, paramFrom)] = MsgStretchOverlap
			}
		}
		d.Stretches = append([]Stretch{}, d.Stretches...)
		slices.SortFunc(d.Stretches, byFirstDay)
	}
	return details
}

// fault is the first thing wrong with one stretch, and the field it is in.
func (s Stretch) fault() (field, message string) {
	if s.From == nil && s.To == nil {
		return paramFrom, MsgDayNeeded
	}
	for _, day := range []struct {
		field string
		value *string
	}{{paramFrom, s.From}, {paramTo, s.To}} {
		if day.value == nil {
			continue
		}
		if _, err := time.Parse(dateLayout, *day.value); err != nil {
			return day.field, MsgDayMalformed
		}
	}
	if s.From != nil && s.To != nil && *s.To < *s.From {
		return paramTo, MsgDaysOrder
	}
	return "", ""
}

const (
	beforeEveryDay = "0000-00-00"
	afterEveryDay  = "9999-99-99"
)

func (s Stretch) opens() string {
	if s.From == nil {
		return beforeEveryDay
	}
	return *s.From
}

func byFirstDay(a, b Stretch) int { return cmp.Compare(a.opens(), b.opens()) }

func (s Stretch) closes() string {
	if s.To == nil {
		return afterEveryDay
	}
	return *s.To
}

func (s Stretch) overlaps(other Stretch) bool {
	return s.opens() <= other.closes() && other.opens() <= s.closes()
}

func (s Stretch) same(other Stretch) bool {
	return s.opens() == other.opens() && s.closes() == other.closes()
}

// lockAttachments locks the granted Attachment each named Doula holds on the
// birth, by Staff id. A Doula who holds none is absent from the map: a
// refusal commits whatever was written before it, so every one is found
// before the first is changed.
func lockAttachments(ctx context.Context, c staffauth.Call, doulas []DoulaDays) (map[string]string, error) {
	staffIDs := make([]string, len(doulas))
	for i, d := range doulas {
		staffIDs[i] = d.StaffID
	}
	rows, err := c.Tx.QueryContext(ctx,
		`SELECT ea.staff_id, ea.id
		   FROM engagement_attachments ea
		   JOIN engagements e ON e.id = ea.engagement_id
		  WHERE ea.engagement_id = $1 AND ea.staff_id::text = ANY($2::text[]) AND e.practice_id = $3
		    AND ea.state = 'granted'
		  ORDER BY ea.id
		  FOR UPDATE OF ea`,
		c.EngagementID, staffIDs, c.PracticeID,
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("oncall: lock attachments: %w", err)
	}
	defer func() { _ = rows.Close() }()
	locked := map[string]string{}
	for rows.Next() {
		var staffID, attachmentID string
		if err := rows.Scan(&staffID, &attachmentID); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("oncall: scan attachment: %w", err)
		}
		locked[staffID] = attachmentID
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("oncall: iterate attachments: %w", err)
	}
	return locked, nil
}

// replaceStretches stores one Doula's stretches and records the change,
// writing nothing where they are the ones she has.
func replaceStretches(ctx context.Context, c staffauth.Call, attachmentID string, d DoulaDays) error {
	before, err := readStretches(ctx, c.Tx, attachmentID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if slices.EqualFunc(before, d.Stretches, Stretch.same) {
		return nil
	}
	if err := staffnotice.QueueOnCall(ctx, c.Tx, staffnotice.OnCall{
		PracticeID:       c.PracticeID,
		RecipientStaffID: d.StaffID,
		EngagementID:     c.EngagementID,
		TriggeredBy:      c.StaffID,
		DaysChange:       true,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("oncall: queue on-call days notice: %w", err)
	}
	return writeStretches(ctx, c.Tx, stretchesWrite{
		practiceID: c.PracticeID, engagementID: c.EngagementID, actorID: c.StaffID,
		attachmentID: attachmentID, staffID: d.StaffID, before: before, after: d.Stretches,
	})
}

// stretchesWrite is one Doula's stretches on a birth before and after a change
// to them, and who made it.
type stretchesWrite struct {
	practiceID, engagementID, actorID string
	attachmentID, staffID             string
	before, after                     []Stretch
}

// writeStretches replaces the stretches on an Attachment and records the change.
func writeStretches(ctx context.Context, tx *sql.Tx, s stretchesWrite) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM on_call_stretches WHERE attachment_id = $1`, s.attachmentID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("oncall: remove on-call stretches: %w", err)
	}
	first, last := make([]*string, len(s.after)), make([]*string, len(s.after))
	for i, day := range s.after {
		first[i], last[i] = day.From, day.To
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO on_call_stretches (practice_id, attachment_id, first_day, last_day)
		 SELECT $1, $2, day.first::date, day.last::date FROM unnest($3::text[], $4::text[]) AS day (first, last)`,
		s.practiceID, s.attachmentID, first, last,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("oncall: add on-call stretches: %w", err)
	}
	if err := activity.RecordOnEngagement(ctx, tx, s.practiceID, s.engagementID, activity.StaffActor(s.actorID), activity.ActionOnCallNarrowingChanged,
		map[string]any{activity.DiffKeyAttachedStaffID: s.staffID, diffBefore: s.before, diffAfter: s.after}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("oncall: record on-call days: %w", err)
	}
	return nil
}

func readStretches(ctx context.Context, tx *sql.Tx, attachmentID string) ([]Stretch, error) {
	var raw []byte
	if err := tx.QueryRowContext(ctx,
		`SELECT json_agg(json_build_object('from', first_day, 'to', last_day) ORDER BY first_day NULLS FIRST)
		   FROM on_call_stretches WHERE attachment_id = $1`, attachmentID,
	).Scan(&raw); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("oncall: read on-call stretches: %w", err)
	}
	return decodeStretches(raw)
}

func blankToNil(s *string) *string {
	if isBlank(s) {
		return nil
	}
	return s
}
