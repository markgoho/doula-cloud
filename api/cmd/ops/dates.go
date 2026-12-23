package main

import (
	"time"

	"doula-cloud/api/internal/ianazone"
	"doula-cloud/api/internal/practicetimezone"
)

const longDateLayout = "January 2, 2006"

var businessZone = mustLoadZone("America/New_York")

func mustLoadZone(name string) *time.Location {
	loc, err := ianazone.Parse(name)
	if err != nil {
		// coverage:ignore reason: the zone is embedded by time/tzdata, so it always loads
		panic(err)
	}
	return loc
}

func businessDay(at time.Time) string {
	return practicetimezone.DayOf(at, businessZone).Time().Format(longDateLayout)
}

func businessToday(now time.Time) time.Time {
	return practicetimezone.DayOf(now, businessZone).Start(businessZone)
}
