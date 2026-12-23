package practicetimezone_test

import (
	"encoding/json/v2"
	"os"
	"testing"
	"time"

	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/testdb"
)

const (
	newYork   = "America/New_York"
	eightAM   = "08:00"
	halfPast2 = "02:30"
)

type onCallDayCase struct {
	Name      string               `json:"name"`
	Zone      string               `json:"zone"`
	ChangesAt string               `json:"changesAt"`
	At        time.Time            `json:"at"`
	Day       practicetimezone.Day `json:"day"`
}

func onCallDayCases(t *testing.T) []onCallDayCase {
	t.Helper()
	raw, err := os.ReadFile("testdata/oncalldays.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []onCallDayCase
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	return cases
}

func onCallClock(t *testing.T, zone, changesAt string) practicetimezone.OnCallClock {
	t.Helper()
	loc, err := time.LoadLocation(zone)
	if err != nil {
		t.Fatal(err)
	}
	c, err := practicetimezone.NewOnCallClock(loc, changesAt)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func TestOnCallClock_GoAndSQLAgreeOnTheDay(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "On-Call Day Practice")
	for _, c := range onCallDayCases(t) {
		t.Run(c.Name, func(t *testing.T) {
			clock := onCallClock(t, c.Zone, c.ChangesAt)
			if got := clock.DayOf(c.At); got != c.Day {
				t.Errorf("DayOf = %s, want %s", got, c.Day)
			}
			if c.At.Before(clock.Start(c.Day)) || !c.At.Before(clock.End(c.Day)) {
				t.Errorf("%s is not in %s to %s", c.At, clock.Start(c.Day), clock.End(c.Day))
			}
			if clock.ChangesAt() != c.ChangesAt {
				t.Errorf("ChangesAt = %q, want %q", clock.ChangesAt(), c.ChangesAt)
			}

			if _, err := db.Admin.ExecContext(t.Context(),
				`UPDATE practices SET timezone = $2, on_call_changes_at = $3 WHERE id = $1`, practiceID, c.Zone, c.ChangesAt); err != nil {
				t.Fatal(err)
			}
			got := testdb.Scalar[string](t, db.Admin,
				`SELECT (`+practicetimezone.SQLOnCallDay("$2::timestamptz", "p")+`)::text FROM practices p WHERE p.id = $1`, practiceID, c.At)
			if got != string(c.Day) {
				t.Errorf("SQL day = %s, want %s", got, c.Day)
			}
		})
	}
}

func TestOnCallClock_ADayIsAsLongAsTheClocksMakeIt(t *testing.T) {
	for _, c := range []struct {
		zone, changesAt string
		day             practicetimezone.Day
		hours           float64
	}{
		{newYork, eightAM, "2026-12-14", 24},
		{newYork, eightAM, "2026-03-07", 23},
		{newYork, eightAM, "2026-10-31", 25},
		{newYork, halfPast2, "2026-03-07", 23.5},
		{"Europe/Berlin", halfPast2, "2026-03-28", 23.5},
	} {
		clock := onCallClock(t, c.zone, c.changesAt)
		start, end := clock.Start(c.day), clock.End(c.day)
		if got := end.Sub(start).Hours(); got != c.hours {
			t.Errorf("%s from %s in %s is %v hours, want %v", c.day, c.changesAt, c.zone, got, c.hours)
		}
		if first, last := clock.DayOf(start), clock.DayOf(end.Add(-time.Nanosecond)); first != c.day || last != c.day {
			t.Errorf("%s from %s in %s starts in %s and ends in %s", c.day, c.changesAt, c.zone, first, last)
		}
	}
}

func TestNewOnCallClock_RefusesWhatIsNotATime(t *testing.T) {
	for _, at := range []string{"", "8:00", "24:00", "08:60", "8 AM", "08:00:00"} {
		if _, err := practicetimezone.NewOnCallClock(time.UTC, at); err == nil {
			t.Errorf("%q was read as a changeover time", at)
		}
	}
}

func TestLoadOnCallClock_ChangesAtEightUnlessThePracticeSaysOtherwise(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Changeover Default Practice")
	tx, err := db.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback() }()
	c, err := practicetimezone.LoadOnCallClock(t.Context(), tx, practiceID)
	if err != nil {
		t.Fatal(err)
	}
	if c.ChangesAt() != eightAM {
		t.Fatalf("changes at %s, want %s", c.ChangesAt(), eightAM)
	}
}
