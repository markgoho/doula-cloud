// Package dayperiod is the two days a Staff list narrows to, both included,
// in the Practice's zone: the Contracts list's by the day a Contract was sent
// (#2954), the Invoices list's by the day an Invoice was paid (#2895).
package dayperiod

import (
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
)

const dayLayout = "2006-01-02"

// Named is which day a period counts by, as its two parameters begin.
type Named string

// The periods a list takes: ?sentFrom= and ?sentTo=, ?paidFrom= and ?paidTo=.
const (
	Sent Named = "sent"
	Paid Named = "paid"
)

// Period is two days, both included, or none.
type Period struct {
	From, To string
	from, to time.Time
}

// Parse reads the two days a request named, answering 400 itself when they
// are not a period.
func Parse(w http.ResponseWriter, by Named, from, to string) (Period, bool) {
	if from == "" && to == "" {
		return Period{}, true
	}
	refuse := func(message string) (Period, bool) {
		apierr.WriteError(w, message, http.StatusBadRequest)
		return Period{}, false
	}
	if from == "" || to == "" {
		return refuse(fmt.Sprintf("Send both %[1]sFrom and %[1]sTo, or neither.", by))
	}
	first, err := time.Parse(dayLayout, from)
	if err != nil {
		return refuse(fmt.Sprintf("Use a date like 2026-10-31 for %sFrom.", by))
	}
	last, err := time.Parse(dayLayout, to)
	if err != nil {
		return refuse(fmt.Sprintf("Use a date like 2026-10-31 for %sTo.", by))
	}
	if last.Before(first) {
		return refuse(fmt.Sprintf("Use a %[1]sTo that is not before %[1]sFrom.", by))
	}
	return Period{From: from, To: to, from: first, to: last}, true
}

// Set reports whether a period was named.
func (p Period) Set() bool { return p.From != "" }

// InstantClause is the AND narrowing column, an instant, to the period
// between the Practice's midnights, or empty with none. bind takes a value
// and returns the placeholder that stands for it.
func (p Period) InstantClause(column string, zone *time.Location, bind func(any) string) string {
	if !p.Set() {
		return ""
	}
	start := time.Date(p.from.Year(), p.from.Month(), p.from.Day(), 0, 0, 0, 0, zone)
	end := time.Date(p.to.Year(), p.to.Month(), p.to.Day()+1, 0, 0, 0, 0, zone)
	return fmt.Sprintf(` AND %s >= %s AND %s < %s`, column, bind(start), column, bind(end))
}

// DayClause is InstantClause for a column that already holds a calendar day.
func (p Period) DayClause(column string, bind func(any) string) string {
	if !p.Set() {
		return ""
	}
	return fmt.Sprintf(` AND %s BETWEEN %s::date AND %s::date`, column, bind(p.From), bind(p.To))
}
