package activity_test

import (
	"encoding/json/v2"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/carehours"
)

func TestHoursDiffs_KeepRatesOutOfTheHoursEntry(t *testing.T) {
	before := carehours.Hours{Minutes: new(int64(720))}
	after := carehours.Hours{
		Minutes: new(int64(1440)), OvernightMinutes: new(int64(480)),
		HourlyCents: new(int64(4500)), OvernightHourlyCents: new(int64(5500)),
	}

	for _, tc := range []struct {
		name string
		diff any
		want string
	}{
		{"hours", activity.HoursDiffOf(before, after), `{"minutesBefore":720,"minutesAfter":1440,"overnightMinutesAfter":480}`},
		{"rates", activity.HourlyRatesOf(before, after), `{"hourlyCentsAfter":4500,"overnightHourlyCentsAfter":5500}`},
	} {
		got, err := json.Marshal(tc.diff)
		if err != nil {
			t.Fatalf("%s: marshal: %v", tc.name, err)
		}
		if string(got) != tc.want {
			t.Errorf("%s = %s, want %s", tc.name, got, tc.want)
		}
	}
}
