package practicetimezone

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/ianazone"
)

// OnCallClock decides what an on-call day is for one Practice. An on-call
// day runs from the Practice's changeover time to the same time the next
// day, so with a changeover at 8:00 AM, 2:00 AM on Tuesday is still Monday.
// The clock on the wall decides, never a count of hours, so a night the
// clocks change is still one night. onCallDayOf in app/src/lib/onCallClock.ts
// is the same rule, held to the same testdata.
type OnCallClock struct {
	zone         *time.Location
	hour, minute int
}

const changeoverLayout = "15:04"

// NewOnCallClock is the on-call clock for zone with a changeover at
// changesAt, which is HH:MM on a 24-hour clock.
func NewOnCallClock(zone *time.Location, changesAt string) (OnCallClock, error) {
	at, err := time.Parse(changeoverLayout, changesAt)
	if err != nil || len(changesAt) != len(changeoverLayout) {
		return OnCallClock{}, fmt.Errorf("practicetimezone: %q is not a changeover time", changesAt)
	}
	return OnCallClock{zone: zone, hour: at.Hour(), minute: at.Minute()}, nil
}

// LoadOnCallClock reads practiceID's own on-call clock.
func LoadOnCallClock(ctx context.Context, tx *sql.Tx, practiceID string) (OnCallClock, error) {
	var zoneName, changesAt string
	if err := tx.QueryRowContext(ctx,
		`SELECT timezone, to_char(on_call_changes_at, 'HH24:MI') FROM practices WHERE id = $1`, practiceID,
	).Scan(&zoneName, &changesAt); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return OnCallClock{}, fmt.Errorf("practicetimezone: read on-call changeover: %w", err)
	}
	zone, err := ianazone.Parse(zoneName)
	if err != nil {
		// coverage:ignore reason: practices.timezone is only ever written through ianazone.Parse
		return OnCallClock{}, fmt.Errorf("practicetimezone: load practice timezone: %w", err)
	}
	return NewOnCallClock(zone, changesAt)
}

// ChangesAt is the changeover time as HH:MM.
func (c OnCallClock) ChangesAt() string {
	return fmt.Sprintf("%02d:%02d", c.hour, c.minute)
}

func (c OnCallClock) isBeforeChangeover(at time.Time) bool {
	wall := at.In(c.zone) //nolint:forbidigo // the clock time, to set against the changeover
	return wall.Hour()*60+wall.Minute() < c.hour*60+c.minute
}

// DayOf is the on-call day the instant at falls in.
func (c OnCallClock) DayOf(at time.Time) Day {
	day := DayOf(at, c.zone)
	if c.isBeforeChangeover(at) {
		return day.AddDays(-1)
	}
	return day
}

// Start is the instant on-call day d begins. Where the clocks skip the
// changeover time that day, it is the instant they skip it.
func (c OnCallClock) Start(d Day) time.Time {
	year, month, day := d.Time().Date()
	start := time.Date(year, month, day, c.hour, c.minute, 0, 0, c.zone)
	if start.Hour() == c.hour && start.Minute() == c.minute {
		return start
	}
	from, to := start.ZoneBounds()
	if c.isBeforeChangeover(start) {
		return to
	}
	return from
}

// End is the instant on-call day d ends, which is when the next begins.
func (c OnCallClock) End(d Day) time.Time {
	return c.Start(d.AddDays(1))
}

// SQLOnCallDay is DayOf in SQL: the on-call day of the timestamptz expression
// at, for the practices row under the alias practice.
func SQLOnCallDay(at, practice string) string {
	return fmt.Sprintf(`((%[1]s) AT TIME ZONE %[2]s.timezone - %[2]s.on_call_changes_at::interval)::date`, at, practice)
}
