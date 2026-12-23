package practicetimezone

import (
	"context"
	"database/sql"
	"time"

	"doula-cloud/api/internal/clock"
)

// Day is a calendar day, YYYY-MM-DD, so two of them compare as text.
type Day string

// DayOf is the day the instant at falls on in zone, which Load read.
func DayOf(at time.Time, zone *time.Location) Day {
	return Day(at.In(zone).Format(time.DateOnly)) //nolint:forbidigo // the one place an instant becomes a day
}

// Today is the day it is now for practiceID.
func Today(ctx context.Context, tx *sql.Tx, practiceID string) (Day, error) {
	return On(ctx, tx, practiceID, clock.Now(ctx))
}

// On is the day the instant at falls on for practiceID.
func On(ctx context.Context, tx *sql.Tx, practiceID string, at time.Time) (Day, error) {
	zone, err := Load(ctx, tx, practiceID)
	if err != nil {
		return "", err
	}
	return DayOf(at, zone), nil
}

// Time is d at UTC midnight, the shape a `date` column scans into.
func (d Day) Time() time.Time {
	t, _ := time.Parse(time.DateOnly, string(d))
	return t
}

// Start is the instant d begins in zone. Where a zone's clock jumps at
// midnight, time.Date picks an instant within an hour of it.
func (d Day) Start(zone *time.Location) time.Time {
	year, month, day := d.Time().Date()
	return time.Date(year, month, day, 0, 0, 0, 0, zone)
}

// AddDays is the day n days after d.
func (d Day) AddDays(n int) Day {
	return Day(d.Time().AddDate(0, 0, n).Format(time.DateOnly))
}

// DaysSince is how many calendar days d is after earlier.
func (d Day) DaysSince(earlier Day) int {
	return int(d.Time().Sub(earlier.Time()) / (24 * time.Hour))
}
