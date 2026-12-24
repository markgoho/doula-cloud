package carehours_test

import (
	"slices"
	"testing"

	"doula-cloud/api/internal/carehours"
)

const (
	overnightLabel = "Postpartum hours, overnight"
	overnightHours = "8 hours"
)

func TestPrice_RoundsToTheNearestCentHalfUp(t *testing.T) {
	for _, tc := range []struct {
		name                 string
		minutes, cents, want int64
	}{
		{"whole hours", 1200, 4500, 90000},
		{"a half hour", 570, 5500, 52250},
		{"a quarter of a cent goes down", 15, 4501, 1125},
		{"half a cent goes up", 30, 4501, 2251},
		{"three quarters of a cent goes up", 45, 4501, 3376},
		{"no hours", 0, 4500, 0},
		{"the most hours at the highest rate", carehours.MaxMinutes, carehours.MaxHourlyCents, 100_000_000_000},
	} {
		if got := carehours.Price(tc.minutes, tc.cents); got != tc.want {
			t.Errorf("%s: Price(%d, %d) = %d, want %d", tc.name, tc.minutes, tc.cents, got, tc.want)
		}
	}
}

func TestHours_PriceRoundsEachRateOnItsOwn(t *testing.T) {
	split := carehours.Hours{Minutes: new(int64(30)), HourlyCents: new(int64(4501)), OvernightMinutes: new(int64(30)), OvernightHourlyCents: new(int64(5501))}
	if got := split.Price(); got != 2251+2751 {
		t.Errorf("Price() = %d, want each half cent up", got)
	}
	if got := (carehours.Hours{Minutes: new(int64(720))}).Price(); got != 0 {
		t.Errorf("Price() of hours included with a birth = %d, want 0", got)
	}
}

func TestWords(t *testing.T) {
	for minutes, want := range map[int64]string{60: "1 hour", 1200: "20 hours", 570: "9.5 hours", 615: "10.25 hours", 45: "0.75 hours"} {
		if got := carehours.Words(minutes); got != want {
			t.Errorf("Words(%d) = %q, want %q", minutes, got, want)
		}
	}
}

func TestLength_IsExactToTheMinute(t *testing.T) {
	for minutes, want := range map[int64]string{
		60: "1 hour", 570: "9.5 hours", 45: "45 minutes", 1: "1 minute", 61: "1 hour 1 minute", 100: "1 hour 40 minutes", 170: "2 hours 50 minutes",
	} {
		if got := carehours.Length(minutes); got != want {
			t.Errorf("Length(%d) = %q, want %q", minutes, got, want)
		}
	}
}

func TestHours_Terms(t *testing.T) {
	for _, tc := range []struct {
		name       string
		hours      carehours.Hours
		with, bare []carehours.Term
	}{
		{"none", carehours.Hours{}, nil, nil},
		{
			"included with a birth",
			carehours.Hours{Minutes: new(int64(720))},
			[]carehours.Term{{Label: "Postpartum hours included", Value: "12 hours"}},
			[]carehours.Term{{Label: "Postpartum hours included", Value: "12 hours"}},
		},
		{
			"one hourly rate",
			carehours.Hours{Minutes: new(int64(1200)), HourlyCents: new(int64(4500))},
			[]carehours.Term{{Label: "Postpartum hours", Value: "20 hours at $45.00 an hour"}},
			[]carehours.Term{{Label: "Postpartum hours", Value: "20 hours"}},
		},
		{
			"two rates",
			carehours.Hours{Minutes: new(int64(1440)), HourlyCents: new(int64(4500)), OvernightMinutes: new(int64(480)), OvernightHourlyCents: new(int64(5500))},
			[]carehours.Term{{Label: "Postpartum hours, daytime", Value: "24 hours at $45.00 an hour"}, {Label: overnightLabel, Value: "8 hours at $55.00 an hour"}},
			[]carehours.Term{{Label: "Postpartum hours, daytime", Value: "24 hours"}, {Label: overnightLabel, Value: overnightHours}},
		},
		{
			"overnight hours only",
			carehours.Hours{Minutes: new(int64(0)), HourlyCents: new(int64(4500)), OvernightMinutes: new(int64(480)), OvernightHourlyCents: new(int64(5500))},
			[]carehours.Term{{Label: overnightLabel, Value: "8 hours at $55.00 an hour"}},
			[]carehours.Term{{Label: overnightLabel, Value: overnightHours}},
		},
	} {
		if got := tc.hours.Terms(true); !slices.Equal(got, tc.with) {
			t.Errorf("%s: Terms(true) = %v, want %v", tc.name, got, tc.with)
		}
		if got := tc.hours.Terms(false); !slices.Equal(got, tc.bare) {
			t.Errorf("%s: Terms(false) = %v, want %v", tc.name, got, tc.bare)
		}
	}
}

func TestHours_AddedTermsDoNotNameTheCare(t *testing.T) {
	one := carehours.Hours{Minutes: new(int64(600)), HourlyCents: new(int64(4500))}
	if got, want := one.AddedTerms(true), []carehours.Term{{Label: "Hours", Value: "10 hours at $45.00 an hour"}}; !slices.Equal(got, want) {
		t.Errorf("one rate = %v, want %v", got, want)
	}
	two := one
	two.OvernightMinutes, two.OvernightHourlyCents = new(int64(480)), new(int64(5500))
	if got, want := two.AddedTerms(false), []carehours.Term{{Label: "Hours, daytime", Value: "10 hours"}, {Label: "Hours, overnight", Value: overnightHours}}; !slices.Equal(got, want) {
		t.Errorf("two rates = %v, want %v", got, want)
	}
}

func TestHours_Equal(t *testing.T) {
	base := carehours.Hours{Minutes: new(int64(60)), HourlyCents: new(int64(4500))}
	for _, tc := range []struct {
		name  string
		other carehours.Hours
		want  bool
	}{
		{"the same numbers", carehours.Hours{Minutes: new(int64(60)), HourlyCents: new(int64(4500))}, true},
		{"other hours", carehours.Hours{Minutes: new(int64(75)), HourlyCents: new(int64(4500))}, false},
		{"another rate", carehours.Hours{Minutes: new(int64(60)), HourlyCents: new(int64(5000))}, false},
		{"no rate", carehours.Hours{Minutes: new(int64(60))}, false},
	} {
		if got := base.Equal(tc.other); got != tc.want {
			t.Errorf("%s: Equal = %t, want %t", tc.name, got, tc.want)
		}
	}
}

func TestLimits(t *testing.T) {
	for minutes, want := range map[int64]bool{15: true, 600_000: true, 0: false, -15: false, 20: false, 600_015: false} {
		if got := carehours.ValidMinutes(minutes); got != want {
			t.Errorf("ValidMinutes(%d) = %t, want %t", minutes, got, want)
		}
	}
	for cents, want := range map[int64]bool{100: true, 10_000_000: true, 99: false, 10_000_001: false} {
		if got := carehours.ValidRate(cents); got != want {
			t.Errorf("ValidRate(%d) = %t, want %t", cents, got, want)
		}
	}
}
