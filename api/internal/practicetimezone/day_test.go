package practicetimezone_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/ianazone"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/testdb"
)

const (
	march14 = "2027-03-14"
	march15 = "2027-03-15"
	spring  = "2027-03-14T05:00:00Z"
)

func TestDayOf(t *testing.T) {
	cases := []struct {
		at, zone, day, start string
	}{
		{"2027-03-14T04:30:00Z", seededZone, "2027-03-13", "2027-03-13T05:00:00Z"},
		{spring, seededZone, march14, spring},
		{"2027-03-15T03:59:59Z", seededZone, march14, spring},
		{"2027-03-15T04:00:00Z", seededZone, march15, "2027-03-15T04:00:00Z"},
		{"2027-11-07T03:59:59Z", seededZone, "2027-11-06", "2027-11-06T04:00:00Z"},
		{"2027-11-07T04:30:00Z", seededZone, "2027-11-07", "2027-11-07T04:00:00Z"},
		{"2027-11-08T04:30:00Z", seededZone, "2027-11-07", "2027-11-07T04:00:00Z"},
		{"2027-11-08T05:00:00Z", seededZone, "2027-11-08", "2027-11-08T05:00:00Z"},
		{"2027-03-14T10:00:00Z", "Pacific/Kiritimati", march15, "2027-03-14T10:00:00Z"},
		{"2027-03-14T09:59:59Z", "Pacific/Kiritimati", march14, "2027-03-13T10:00:00Z"},
		{"2027-03-14T10:59:59Z", "Pacific/Pago_Pago", "2027-03-13", "2027-03-13T11:00:00Z"},
	}
	for _, c := range cases {
		t.Run(c.zone+" "+c.at, func(t *testing.T) {
			zone, err := ianazone.Parse(c.zone)
			if err != nil {
				t.Fatal(err)
			}
			at, err := time.Parse(time.RFC3339, c.at)
			if err != nil {
				t.Fatal(err)
			}
			day := practicetimezone.DayOf(at, zone)
			if string(day) != c.day {
				t.Errorf("DayOf = %s, want %s", day, c.day)
			}
			if got := day.Start(zone).UTC().Format(time.RFC3339); got != c.start {
				t.Errorf("Start = %s, want %s", got, c.start)
			}
		})
	}
}

func TestDayArithmetic(t *testing.T) {
	day := practicetimezone.Day("2027-03-13")
	if got := day.AddDays(2); got != march15 {
		t.Errorf("AddDays = %s, want 2027-03-15", got)
	}
	if got := day.AddDays(2).DaysSince(day); got != 2 {
		t.Errorf("DaysSince = %d, want 2", got)
	}
	if got := day.Time().Format(time.RFC3339); got != "2027-03-13T00:00:00Z" {
		t.Errorf("Time = %s, want UTC midnight", got)
	}
}

func TestToday_ReadsTheRequestsClockInThePracticesZone(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Far Zone Practice")
	testdb.SetPracticeTimezone(t, db, practiceID, "Pacific/Kiritimati")
	ctx := clock.Into(t.Context(), func() time.Time { return time.Date(2027, 3, 14, 10, 0, 0, 0, time.UTC) })

	day, err := practicetimezone.Today(ctx, db.BeginAs(t, testdb.Practice(practiceID)), practiceID)

	if err != nil || day != march15 {
		t.Fatalf("Today = %q, %v; want 2027-03-15", day, err)
	}
}

func TestToday_RefusesAZoneThatWillNotLoad(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Unloadable Zone Practice")
	testdb.SetPracticeTimezone(t, db, practiceID, "Nowhere/Atlantis")

	day, err := practicetimezone.Today(t.Context(), db.BeginAs(t, testdb.Practice(practiceID)), practiceID)

	if err == nil || day != "" {
		t.Fatalf("Today = %q, %v; want a refusal", day, err)
	}
}
