package client

import (
	"testing"
	"time"
)

func TestCareGroupOf_OpensOnCallAtThePracticesStartWeek(t *testing.T) {
	day := func(date string) time.Time {
		parsed, err := time.Parse(time.DateOnly, date)
		if err != nil {
			t.Fatalf("parse %s: %v", date, err)
		}
		return parsed
	}
	today := day("2026-12-16")
	for name, c := range map[string]struct {
		sortAt    time.Time
		startWeek int
		want      CareGroup
	}{
		"due in 21 days opens at week 37":      {day("2027-01-06"), 37, careOnCall},
		"due in 22 days is a day before":       {day("2027-01-07"), 37, careLater},
		"past due stays on call":               {day("2026-12-01"), 37, careOnCall},
		"week 38 opens 14 days before":         {day("2026-12-30"), 38, careOnCall},
		"week 38, 15 days before, is later":    {day("2026-12-31"), 38, careLater},
		"week 36 opens 28 days before":         {day("2027-01-13"), 36, careOnCall},
		"a birth with no due date is ongoing":  {day("4000-01-01"), 37, careOngoing},
		"an ended pregnancy is ongoing":        {day("5009-01-01"), 37, careOngoing},
		"another open Engagement is ongoing":   {day("9000-01-01"), 37, careOngoing},
		"a pending Request is not yet in care": {day("9997-01-01"), 37, careNotYet},
		"no work yet is not yet in care":       {day("9998-01-01"), 37, careNotYet},
		"ended care is past":                   {day("9999-12-31"), 37, carePast},
	} {
		if got := careGroupOf(c.sortAt, today, c.startWeek); got != c.want {
			t.Errorf("%s: group = %q, want %q", name, got, c.want)
		}
	}
}

func TestScopeFor_PastAndNoWorkWinThenEveryoneThenCurrent(t *testing.T) {
	for name, c := range map[string]struct {
		req  ListRequest
		want string
	}{
		"default":          {ListRequest{}, scopeCurrent},
		"past":             {ListRequest{Care: string(carePast)}, scopePast},
		"past and all":     {ListRequest{Care: string(carePast), All: true}, scopePast},
		"no work":          {ListRequest{Care: careNoWork}, scopeNoWork},
		"no work and all":  {ListRequest{Care: careNoWork, All: true}, scopeNoWork},
		"all":              {ListRequest{All: true}, scopeEveryone},
		"owes narrows":     {ListRequest{Owes: true}, scopeCurrent},
		"no contract":      {ListRequest{NoContract: true}, scopeCurrent},
		"past and no work": {ListRequest{Care: carePastAndNoWork}, scopeNotInCare},
		"past and owes":    {ListRequest{Care: string(carePast), Owes: true}, scopePast},
		"all and owes":     {ListRequest{All: true, Owes: true}, scopeEveryone},
		"needs is scoped":  {ListRequest{Needs: true}, scopeCurrent},
	} {
		if got := scopeFor(c.req); got != c.want {
			t.Errorf("%s: scope = %q, want %q", name, got, c.want)
		}
	}
}
