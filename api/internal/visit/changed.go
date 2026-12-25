package visit

import (
	"context"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/devicetime"
)

// ChangedResponse is the 409 a change made with no signal answers with when
// somebody else has changed the same field since (ADR-0059): nothing is saved,
// and Now is what the field holds. The same request with that as its `was` goes
// through.
type ChangedResponse struct {
	apierr.APIError
	Now *Values `json:"now,omitempty"`
}

// Values is what the fields a held change is about hold; the others are absent.
type Values struct {
	Notes           *string    `json:"notes,omitempty"`
	StartedAt       *time.Time `json:"startedAt,omitempty"`
	DurationMinutes *int       `json:"durationMinutes,omitempty"`
	Type            *Type      `json:"type,omitempty"`
	Place           *Place     `json:"place,omitempty"`
	ScheduledAt     *time.Time `json:"scheduledAt,omitempty"`
	ScheduledEndAt  *time.Time `json:"scheduledEndAt,omitempty"`
}

// Was is what the screen showed when a change was made. It is read only for a
// change that was held on a device: one sent as it was made saves over whatever
// is there, as it always has.
type Was struct {
	Was *Values `json:"was"`
}

// changedSince answers the 409 when another write changed the field between the
// screen the change was made on and now. A field that already holds what is being
// saved is no conflict: the first try may have landed and its answer been lost.
func (in Was) changedSince(ctx context.Context, w http.ResponseWriter, now Values, isSaved bool, same func(a, b Values) bool) bool {
	if devicetime.From(ctx) == nil || in.Was == nil || isSaved || same(*in.Was, now) {
		return false
	}
	apierr.WriteJSON(w, http.StatusConflict, ChangedResponse{
		Code:    apierr.CodeChangedSince,
		Message: "This changed while you were offline",
		Now:     &now,
	})
	return true
}

// sameNotes counts notes nobody has written as empty ones.
func sameNotes(a, b Values) bool { return textOf(a.Notes) == textOf(b.Notes) }

func textOf(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}
