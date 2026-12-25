package dayperiod_test

import (
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"testing"
	"time"

	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/dayperiod"
)

const firstOfOctober = "2026-10-01"

func TestParse(t *testing.T) {
	for name, tc := range map[string]struct {
		from, to string
		refusal  string
		set      bool
	}{
		"none":            {},
		"one day only":    {from: firstOfOctober, refusal: "Send both paidFrom and paidTo, or neither."},
		"bad from":        {from: "10/01/2026", to: "2026-10-02", refusal: "Use a date like 2026-10-31 for paidFrom."},
		"bad to":          {from: firstOfOctober, to: "soon", refusal: "Use a date like 2026-10-31 for paidTo."},
		"to before from":  {from: "2026-10-02", to: firstOfOctober, refusal: "Use a paidTo that is not before paidFrom."},
		"a single day":    {from: firstOfOctober, to: firstOfOctober, set: true},
		"a longer period": {from: firstOfOctober, to: "2026-10-31", set: true},
	} {
		t.Run(name, func(t *testing.T) {
			w := httptest.NewRecorder()
			p, ok := dayperiod.Parse(w, dayperiod.Paid, tc.from, tc.to)
			if ok != (tc.refusal == "") || p.Set() != tc.set {
				t.Fatalf("ok = %v, set = %v, want refusal %q, set %v", ok, p.Set(), tc.refusal, tc.set)
			}
			if ok {
				return
			}
			got := apierrtest.Decode(t, w.Result())
			if w.Code != http.StatusBadRequest || got.Message != tc.refusal {
				t.Fatalf("refusal = %d %q, want 400 %q", w.Code, got.Message, tc.refusal)
			}
		})
	}
}

func TestClauses(t *testing.T) {
	zone, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	var bound []any
	bind := func(v any) string {
		bound = append(bound, v)
		return "$" + strconv.Itoa(len(bound))
	}
	var none dayperiod.Period
	if none.InstantClause("c.sent_at", zone, bind)+none.DayClause("paid_day", bind) != "" || len(bound) != 0 {
		t.Fatal("no period should add no clause and bind nothing")
	}

	p, _ := dayperiod.Parse(httptest.NewRecorder(), dayperiod.Sent, "2026-11-01", "2026-11-01")
	if got, want := p.InstantClause("c.sent_at", zone, bind), " AND c.sent_at >= $1 AND c.sent_at < $2"; got != want {
		t.Fatalf("instant clause = %q, want %q", got, want)
	}
	// The clocks go back on that day, so it is 25 hours long.
	if got := bound[1].(time.Time).Sub(bound[0].(time.Time)); got != 25*time.Hour {
		t.Fatalf("the day is %v long, want 25h", got)
	}

	bound = nil
	if got, want := p.DayClause("paid_day", bind), " AND paid_day BETWEEN $1::date AND $2::date"; got != want || !slices.Equal(bound, []any{"2026-11-01", "2026-11-01"}) {
		t.Fatalf("day clause = %q with %v, want %q with both days", got, bound, want)
	}
}
