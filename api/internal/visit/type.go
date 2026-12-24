package visit

import (
	"time"

	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/practicetimezone"
)

// Type is a Visit's derived type, the closed set the wire carries.
type Type string

// The three Visit type values ADR-0015 names: prenatal before the
// Engagement's pregnancy ended, birth on that date, postpartum after.
// Exported so any future caller elsewhere in the BFF names the same
// values DeriveType returns rather than hand-copying string literals --
// the same reasoning engagement.OutcomeLiveBirth's own doc comment gives.
const (
	TypePrenatal   Type = "prenatal"
	TypeBirth      Type = "birth"
	TypePostpartum Type = "postpartum"
)

// Moment is what a Visit itself says about its type.
type Moment struct {
	// Start is when the Visit is best known to have begun: its recorded start,
	// else its scheduled instant, else when it was logged.
	Start time.Time
	// Minutes is how long it lasted, nil until recorded.
	Minutes *int
	// Recorded is the type a Staff member gave it, nil where nobody has.
	Recorded *Type
	// PlannedEnd is when it is planned to end, nil where no end was given.
	PlannedEnd *time.Time
}

// Given reports whether the care is over by now, so a billing line may state
// it (#4020): the Visit began, and its length is recorded or its planned end
// has passed. One with neither counts from its start.
func (m Moment) Given(now time.Time) bool {
	if m.Start.After(now) {
		return false
	}
	return m.Minutes != nil || m.PlannedEnd == nil || !m.PlannedEnd.After(now)
}

// StartDay is the Practice's calendar day the Visit began on.
func (m Moment) StartDay(zone *time.Location) string {
	return string(practicetimezone.DayOf(m.Start, zone))
}

// Reaches reports whether the Visit was still going on day or later. A Visit
// that ended at midnight did not reach the new day.
func (m Moment) Reaches(day string, zone *time.Location) bool {
	if m.Minutes == nil {
		return m.StartDay(zone) >= day
	}
	last := m.Start.Add(time.Duration(*m.Minutes)*time.Minute - time.Microsecond)
	return string(practicetimezone.DayOf(last, zone)) >= day
}

// ServiceDay is the day a billing line for the Visit carries: the day the
// pregnancy ended for a birth that ran into it from an earlier day, the day
// the Visit began for everything else (#3870).
func (m Moment) ServiceDay(t Type, pregnancyEndedOn *string, zone *time.Location) string {
	start := m.StartDay(zone)
	if t == TypeBirth && pregnancyEndedOn != nil && start < *pregnancyEndedOn && m.Reaches(*pregnancyEndedOn, zone) {
		return *pregnancyEndedOn
	}
	return start
}

// DeriveType is ADR-0015's Visit-type rule, and the one place it is written in
// Go (practice_list.go holds the same rule in SQL, to one table of cases). A
// type a Staff member recorded wins (#3870). Otherwise every Visit on postpartum
// work is postpartum, whatever day is recorded and also where none is: the
// Practice sold no birth there (#4629). On birth work a Visit that began
// before the day the pregnancy ended is prenatal unless it was still going on
// that day, one that began on it or ran into it is the birth, and one that
// began after it is postpartum.
//
// pregnancyEndedOn is the Engagement's own recorded pregnancy-end date
// (#293), as YYYY-MM-DD text straight off the `date` column -- nil (or
// empty) means the pregnancy has not ended as far as the product knows,
// so every Visit on that birth Engagement is prenatal. There is deliberately
// no birth-outcome parameter: postpartum care after a loss is still
// postpartum, and a bereavement Visit types as postpartum for the same
// reason any other Visit after the pivot does, with no branch on how the
// birth went.
//
// zone is the Practice's own timezone (#953, practices.timezone), never the
// reader's and never UTC: pregnancyEndedOn carries no zone, so the Practice
// says which day a Visit's instant falls on (ADR-0036). It is required, and a
// nil one panics at In rather than standing in UTC and giving the wrong day
// with nothing said about it.
func DeriveType(m Moment, kind engagementkind.Kind, pregnancyEndedOn *string, zone *time.Location) Type {
	if m.Recorded != nil {
		return *m.Recorded
	}
	if kind == engagementkind.Postpartum {
		return TypePostpartum
	}
	if pregnancyEndedOn == nil || *pregnancyEndedOn == "" {
		return TypePrenatal
	}
	switch {
	case m.StartDay(zone) > *pregnancyEndedOn:
		return TypePostpartum
	case m.Reaches(*pregnancyEndedOn, zone):
		return TypeBirth
	default:
		return TypePrenatal
	}
}
