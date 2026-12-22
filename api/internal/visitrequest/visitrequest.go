// Package visitrequest is a Client asking for a Visit (#3685, ADR-0079): one
// or more days, optional times of day and an optional note, on one Engagement.
// It is a request and never booking. The Client asks, changes and cancels
// from the portal; Staff read what they may read of the Visits it concerns,
// and answer by adding the Visit or by replying. Answering is in the same
// transaction as the act that answers it, so visit and message call in here
// and this package imports neither.
package visitrequest

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
)

// The states a request is in. Only a waiting request is ever shown to a Client.
const (
	StateWaiting  = "waiting"
	StateAdded    = "added"
	StateClosed   = "closed"
	StateCanceled = "canceled"
)

// TimeOfDay is a part of the day a Client may name.
type TimeOfDay string

// The times of day a Client may name, in the order a screen reads them.
const (
	TimeMorning   TimeOfDay = "morning"
	TimeAfternoon TimeOfDay = "afternoon"
	TimeEvening   TimeOfDay = "evening"
)

// Limits the BFF enforces; the table's CHECKs say the same.
const (
	MaxDays     = 14
	MaxNoteRune = 500
)

// The refusals a person can cause, worded for the person who reads them.
const (
	MsgNoDays        = "Pick at least one day"
	MsgDaysOutOfSpan = "Pick days from the next 14"
	MsgBadTime       = "Pick a time of day from the list"
	MsgNoteLength    = "Use 500 characters or fewer for the note"
	MsgCareEnded     = "This care has ended"
	MsgAlreadyAsked  = "You already have a request waiting"
	MsgClientGone    = "That request was already answered"
	MsgStaffGone     = "Someone already answered that request"
	MsgNotFound      = "That request was not found"
)

// ErrNotFound is a request that is not on the Engagement named, and
// ErrNotWaiting one that no longer waits.
var (
	ErrNotFound   = errors.New("visitrequest: no such request on this engagement")
	ErrNotWaiting = errors.New("visitrequest: request is not waiting")
)

// Request is a waiting request as the Client reads it and as the Staff
// responses embed it. Days are calendar days in the Practice's zone
// (ADR-0036), ascending, as YYYY-MM-DD.
type Request struct {
	ID          string      `json:"id"`
	Days        []string    `json:"days"`
	TimesOfDay  []TimeOfDay `json:"timesOfDay"`
	Note        string      `json:"note"`
	RequestedAt time.Time   `json:"requestedAt"`
	ChangedAt   *time.Time  `json:"changedAt,omitempty"`
}

// Input is the body of an ask or a change.
type Input struct {
	Days       []string    `json:"days"`
	TimesOfDay []TimeOfDay `json:"timesOfDay"`
	Note       string      `json:"note"`
}

// clean is Input after validation: days ascending and without repeats,
// times in the screen's order, the note trimmed and nil when empty.
type clean struct {
	days  []string
	times []TimeOfDay
	note  *string
}

var timesInOrder = []TimeOfDay{TimeMorning, TimeAfternoon, TimeEvening}

// window is the days a request may name: the Practice's today and the 13 after.
func window(today time.Time) []string {
	days := make([]string, MaxDays)
	for i := range days {
		days[i] = today.AddDate(0, 0, i).Format(time.DateOnly)
	}
	return days
}

// refusal is the field a person can fix and what to tell them.
type refusal struct{ field, message string }

func (r *refusal) write(w http.ResponseWriter) {
	apierr.WriteFieldError(w, http.StatusUnprocessableEntity, apierr.CodeInvalidArgument, r.field, r.message)
}

// validate checks in against the window.
func validate(in Input, today time.Time) (clean, *refusal) {
	allowed := window(today)
	picked := map[string]bool{}
	for _, d := range in.Days {
		if !slices.Contains(allowed, d) {
			return clean{}, &refusal{"days", MsgDaysOutOfSpan}
		}
		picked[d] = true
	}
	if len(picked) == 0 {
		return clean{}, &refusal{"days", MsgNoDays}
	}
	days := make([]string, 0, len(picked))
	for _, d := range allowed {
		if picked[d] {
			days = append(days, d)
		}
	}

	pickedTimes := map[TimeOfDay]bool{}
	for _, t := range in.TimesOfDay {
		if !slices.Contains(timesInOrder, t) {
			return clean{}, &refusal{"timesOfDay", MsgBadTime}
		}
		pickedTimes[t] = true
	}
	times := make([]TimeOfDay, 0, len(pickedTimes))
	for _, t := range timesInOrder {
		if pickedTimes[t] {
			times = append(times, t)
		}
	}

	note := strings.TrimSpace(in.Note)
	if utf8.RuneCountInString(note) > MaxNoteRune {
		return clean{}, &refusal{"note", MsgNoteLength}
	}
	out := clean{days: days, times: times}
	if note != "" {
		out.note = &note
	}
	return out, nil
}

// The two array columns leave SQL as JSON and return as one.
const columns = `r.id, to_json(r.days), to_json(r.times_of_day), r.note, r.requested_at, r.changed_at`

type scanner interface{ Scan(dest ...any) error }

func scanRequest(row scanner, extra ...any) (Request, error) {
	var req Request
	var days, times []byte
	var note sql.NullString
	dest := append([]any{&req.ID, &days, &times, &note, &req.RequestedAt, &req.ChangedAt}, extra...)
	if err := row.Scan(dest...); err != nil {
		return Request{}, fmt.Errorf("visitrequest: scan request: %w", err)
	}
	if err := json.Unmarshal(days, &req.Days); err != nil {
		// coverage:ignore reason: to_json of a date array is always a JSON array of strings
		return Request{}, fmt.Errorf("visitrequest: read days: %w", err)
	}
	if err := json.Unmarshal(times, &req.TimesOfDay); err != nil {
		// coverage:ignore reason: to_json of a text array is always a JSON array of strings
		return Request{}, fmt.Errorf("visitrequest: read times of day: %w", err)
	}
	req.Note = note.String
	return req, nil
}

// record writes the Engagement ledger entry for an act on a request. The
// entry names the request and, with an option, the Visit; never what the
// Client asked.
func record(ctx context.Context, tx *sql.Tx, practiceID, engagementID, requestID string, action activity.EngagementAction, actor activity.Actor, opts ...activity.RecordOption) error {
	opts = append(opts, activity.ScopedTo(practiceID), activity.About(activity.DiffKeyVisitRequestID, requestID))
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID:  practiceID,
		SubjectKind: activity.SubjectEngagement,
		SubjectID:   engagementID,
		Action:      string(action),
		Actor:       actor,
	}, opts...); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("visitrequest: record %s: %w", action, err)
	}
	return nil
}
