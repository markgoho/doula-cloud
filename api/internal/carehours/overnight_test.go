package carehours_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/carehours"
)

func TestKindOf(t *testing.T) {
	zone, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	for _, tt := range []struct {
		name    string
		start   string
		minutes int64
		want    carehours.Kind
	}{
		{"11pm to 7am", "2026-12-01 23:00", 480, carehours.Overnight},
		{"1am to 7am", "2026-12-02 01:00", 360, carehours.Overnight},
		{"3am to 4am", "2026-12-02 03:00", 60, carehours.Overnight},
		{"7pm to 12:15am", "2026-12-01 19:00", 315, carehours.Daytime},
		{"11pm to 3am", "2026-12-01 23:00", 240, carehours.Daytime},
		{"5am to 9am", "2026-12-02 05:00", 240, carehours.Daytime},
		{"9am to 1pm", "2026-12-02 09:00", 240, carehours.Daytime},
		{"9am for a whole day", "2026-12-02 09:00", 1440, carehours.Overnight},
		{"11pm for 3 hours, clocks forward", "2026-03-07 23:00", 180, carehours.Daytime},
		{"11pm for 3.5 hours, clocks forward", "2026-03-07 23:00", 210, carehours.Overnight},
		{"11pm for 4.5 hours, clocks back", "2026-10-31 23:00", 270, carehours.Daytime},
		{"11pm for 5.5 hours, clocks back", "2026-10-31 23:00", 330, carehours.Overnight},
	} {
		t.Run(tt.name, func(t *testing.T) {
			start, err := time.ParseInLocation("2006-01-02 15:04", tt.start, zone)
			if err != nil {
				t.Fatal(err)
			}
			if got := carehours.KindOf(start.UTC(), tt.minutes, zone); got != tt.want {
				t.Errorf("KindOf = %s, want %s", got, tt.want)
			}
		})
	}
}

func TestBalance(t *testing.T) {
	left := carehours.NewBalance(carehours.Daytime, 1440, 870)
	if left.LeftMinutes != 570 || left.OverMinutes != 0 || left.WorthLeft(4500) != 42750 {
		t.Errorf("balance = %+v worth %d, want 570 left worth 42750", left, left.WorthLeft(4500))
	}
	over := carehours.NewBalance(carehours.Overnight, 480, 600)
	if over.LeftMinutes != 0 || over.OverMinutes != 120 || over.WorthLeft(5500) != 0 {
		t.Errorf("balance = %+v worth %d, want 120 over worth nothing", over, over.WorthLeft(5500))
	}
}
