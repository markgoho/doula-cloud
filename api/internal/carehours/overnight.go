package carehours

import "time"

// Kind is which of a Contract's two rates a Visit's hours fall under.
type Kind string

// Daytime and Overnight are the kinds a Contract with an overnight rate tells
// apart. AnyTime is every hour of a Contract that does not.
const (
	Daytime   Kind = "daytime"
	Overnight Kind = "overnight"
	AnyTime   Kind = "any"
)

const overnightHour = 3

// KindOf is the one rule for which kind a Visit is (ADR-0084): overnight when
// it was still going on at 3:00 AM on the Practice's clock. The whole Visit
// counts at one kind.
func KindOf(start time.Time, minutes int64, zone *time.Location) Kind {
	local := start.In(zone) //nolint:forbidigo // the 3:00 AM after a start is a clock time, not a day
	at := time.Date(local.Year(), local.Month(), local.Day(), overnightHour, 0, 0, 0, zone)
	if at.Before(start) {
		at = time.Date(local.Year(), local.Month(), local.Day()+1, overnightHour, 0, 0, 0, zone)
	}
	if at.Before(start.Add(time.Duration(minutes) * time.Minute)) {
		return Overnight
	}
	return Daytime
}

// Balance is the hours of one Kind that were bought or included, used, left
// and over. Left and over are never negative, and one of them is always zero.
type Balance struct {
	Kind          Kind  `json:"kind"`
	BoughtMinutes int64 `json:"boughtMinutes"`
	UsedMinutes   int64 `json:"usedMinutes"`
	LeftMinutes   int64 `json:"leftMinutes"`
	OverMinutes   int64 `json:"overMinutes"`
}

// NewBalance is bought against used.
func NewBalance(kind Kind, bought, used int64) Balance {
	return Balance{Kind: kind, BoughtMinutes: bought, UsedMinutes: used, LeftMinutes: max(bought-used, 0), OverMinutes: max(used-bought, 0)}
}

// WorthLeft is what b's hours left are worth at centsPerHour: the price of
// what was bought less the price of what was used, so the two parts add up to
// what the Contract charged.
func (b Balance) WorthLeft(centsPerHour int64) int64 {
	return max(Price(b.BoughtMinutes, centsPerHour)-Price(b.UsedMinutes, centsPerHour), 0)
}
