// Package carehours is postpartum care counted in hours: what a Practice's
// rate card says about it, what a Contract holds, and the price of it.
package carehours

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"doula-cloud/api/internal/money"
)

// The limits a request is held to.
const (
	StepMinutes     = 15
	MaxMinutes      = 600_000
	MaxHourlyCents  = 10_000_000
	minutesInAnHour = 60
)

// Price is minutes at centsPerHour, to the nearest cent, half a cent up. It
// is the one rounding rule: a Contract's price is the sum of one Price for
// each of its rates, over all its minutes at that rate.
func Price(minutes, centsPerHour int64) int64 {
	return (minutes*centsPerHour + minutesInAnHour/2) / minutesInAnHour
}

// Hours is what a Contract holds. No HourlyCents means the hours come with a
// birth and have no rate; no OvernightHourlyCents means the Contract does not
// tell daytime from overnight.
type Hours struct {
	Minutes              *int64
	OvernightMinutes     *int64
	HourlyCents          *int64
	OvernightHourlyCents *int64
}

// ByTheHour reports whether the hours make the Contract's price.
func (h Hours) ByTheHour() bool { return h.HourlyCents != nil }

// Price is the price of h, zero when it has no rate.
func (h Hours) Price() int64 {
	return priceOf(h.Minutes, h.HourlyCents) + priceOf(h.OvernightMinutes, h.OvernightHourlyCents)
}

func priceOf(minutes, centsPerHour *int64) int64 {
	if minutes == nil || centsPerHour == nil {
		return 0
	}
	return Price(*minutes, *centsPerHour)
}

// Equal reports whether h and other hold the same hours and rates.
func (h Hours) Equal(other Hours) bool {
	return h.SameMinutes(other) && h.SameRates(other)
}

// SameMinutes reports whether h and other hold the same hours.
func (h Hours) SameMinutes(other Hours) bool {
	return Same(h.Minutes, other.Minutes) && Same(h.OvernightMinutes, other.OvernightMinutes)
}

// SameRates reports whether h and other hold the same rates.
func (h Hours) SameRates(other Hours) bool {
	return Same(h.HourlyCents, other.HourlyCents) && Same(h.OvernightHourlyCents, other.OvernightHourlyCents)
}

// Same reports whether a and b are both nil or the same number.
func Same(a, b *int64) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

// Term is one line a Contract states about its hours.
type Term struct {
	Label string `json:"label"`
	Value string `json:"value"`
}

// Terms are the lines the Staff page, the portal page and the Signed PDF
// all print, in order. withRates false leaves the rates out.
func (h Hours) Terms(withRates bool) []Term {
	line := func(label string, minutes, centsPerHour *int64) []Term {
		return hoursLine(label, minutes, centsPerHour, withRates)
	}
	switch {
	case !h.ByTheHour():
		return line("Postpartum hours included", h.Minutes, nil)
	case h.OvernightHourlyCents == nil:
		return line("Postpartum hours", h.Minutes, h.HourlyCents)
	default:
		return append(line("Postpartum hours, daytime", h.Minutes, h.HourlyCents),
			line("Postpartum hours, overnight", h.OvernightMinutes, h.OvernightHourlyCents)...)
	}
}

// AddedTerms are the lines for hours added to a Contract (#4284), as the
// Client reads them and the signed record prints them. They do not name the
// care. withRates false leaves the rates out.
func (h Hours) AddedTerms(withRates bool) []Term {
	if h.OvernightHourlyCents == nil {
		return hoursLine("Hours", h.Minutes, h.HourlyCents, withRates)
	}
	return append(hoursLine("Hours, daytime", h.Minutes, h.HourlyCents, withRates),
		hoursLine("Hours, overnight", h.OvernightMinutes, h.OvernightHourlyCents, withRates)...)
}

func hoursLine(label string, minutes, centsPerHour *int64, withRates bool) []Term {
	if minutes == nil || *minutes == 0 {
		return nil
	}
	value := Words(*minutes)
	if withRates && centsPerHour != nil {
		value += " at " + money.Dollars(*centsPerHour) + " an hour"
	}
	return []Term{{Label: label, Value: value}}
}

// Words is minutes as a person says it: "1 hour", "9.5 hours".
func Words(minutes int64) string {
	if minutes == minutesInAnHour {
		return "1 hour"
	}
	whole := strconv.FormatInt(minutes/minutesInAnHour, 10)
	hundredths := Price(minutes%minutesInAnHour, 100)
	if hundredths == 0 {
		return whole + " hours"
	}
	return whole + "." + strings.TrimRight(fmt.Sprintf("%02d", hundredths), "0") + " hours"
}

// Length is minutes to the minute, for a document that adds them up: "9.5
// hours" on a quarter of an hour, else "1 hour 40 minutes".
func Length(minutes int64) string {
	whole, rest := minutes/minutesInAnHour, minutes%minutesInAnHour
	if whole > 0 && rest%StepMinutes == 0 {
		return Words(minutes)
	}
	words := strconv.FormatInt(rest, 10) + " minutes"
	if rest == 1 {
		words = "1 minute"
	}
	if whole > 0 {
		words = Words(whole*minutesInAnHour) + " " + words
	}
	return words
}

// Card is the postpartum half of a Practice's rate card. Each part is nil
// when the Practice does not sell it.
type Card struct {
	IncludedMinutes      *int64 `json:"includedMinutes,omitzero"`
	HourlyCents          *int64 `json:"hourlyCents,omitzero"`
	OvernightHourlyCents *int64 `json:"overnightHourlyCents,omitzero"`
}

// Read reads practiceID's Card, empty when it has set none.
func Read(ctx context.Context, tx *sql.Tx, practiceID string) (Card, error) {
	var card Card
	err := tx.QueryRowContext(ctx,
		`SELECT included_minutes, hourly_cents, overnight_hourly_cents FROM practice_postpartum_hours WHERE practice_id = $1`, practiceID,
	).Scan(&card.IncludedMinutes, &card.HourlyCents, &card.OvernightHourlyCents)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Card{}, fmt.Errorf("carehours: read rate card: %w", err)
	}
	return card, nil
}

// The two holds on a rate card. A write to it waits for every Contract being
// priced from it, and a Contract being priced waits for the write, so no
// Contract keeps a price the card has left behind. Each is taken before the
// Client and the Contract are locked.
const (
	holdToPrice  = `SELECT 1 FROM practices WHERE id = $1 FOR SHARE`
	holdToChange = `SELECT 1 FROM practices WHERE id = $1 FOR NO KEY UPDATE`
)

// HoldToPrice keeps practiceID's rate card as it is for the rest of tx.
func HoldToPrice(ctx context.Context, tx *sql.Tx, practiceID string) error {
	return hold(ctx, tx, holdToPrice, practiceID)
}

// HoldToChange makes tx the only one that reads or changes practiceID's rate
// card to price a Contract.
func HoldToChange(ctx context.Context, tx *sql.Tx, practiceID string) error {
	return hold(ctx, tx, holdToChange, practiceID)
}

func hold(ctx context.Context, tx *sql.Tx, query, practiceID string) error {
	if _, err := tx.ExecContext(ctx, query, practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("carehours: hold rate card: %w", err)
	}
	return nil
}

// The refusals for a number of hours or a rate that cannot be held.
const (
	MsgHours = "Enter the hours, to the nearest quarter of an hour"
	MsgRate  = "Enter an hourly rate in dollars and cents, such as 45.00"
)

// ValidMinutes reports whether minutes is some hours, in quarter hours.
func ValidMinutes(minutes int64) bool {
	return minutes > 0 && minutes <= MaxMinutes && minutes%StepMinutes == 0
}

// ValidRate reports whether cents can be a rate per hour.
func ValidRate(cents int64) bool { return cents >= 100 && cents <= MaxHourlyCents }
