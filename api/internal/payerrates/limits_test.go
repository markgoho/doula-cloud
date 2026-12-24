package payerrates_test

import (
	"encoding/json/v2"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/payerrates"
)

const (
	prenatal   = "prenatal"
	postpartum = "postpartum"
)

func limited(limits, pools string) string {
	with := payer(strings.Replace(service(`{"region":"all","cents":1,"effectiveFrom":"2026-01-01"}`), `"limits":[]`, `"limits":[`+limits+`]`, 1))
	return `{"payers":[` + strings.Replace(with, `"pools":[]`, `"pools":[`+pools+`]`, 1) + `]}`
}

func pool(limit string) string {
	return `{"id":"p","serviceIds":["s"],` + limit + `}`
}

func TestParse_TakesALimitOverDaysOrMonths(t *testing.T) {
	for _, span := range []string{
		`"per":"pregnancy"`, `"per":"year"`, `"per":"days","length":280`, `"per":"months","length":9`,
		`"per":"months","length":12,"startsAt":"first-claim"`,
	} {
		if _, err := payerrates.Parse([]byte(limited(`{"kind":"count","max":1,`+span+`}`, ""))); err != nil {
			t.Errorf("a limit with %s: %v", span, err)
		}
		if _, err := payerrates.Parse([]byte(limited("", pool(`"max":1,`+span)))); err != nil {
			t.Errorf("a pool with %s: %v", span, err)
		}
	}
}

func TestParse_RefusesASpanNobodyCanCount(t *testing.T) {
	for _, span := range []string{
		`"per":""`, `"per":"fortnight"`, `"per":"days"`, `"per":"months","length":-1`, `"per":"pregnancy","length":9`,
		`"per":"year","startsAt":"first-claim"`, `"per":"months","length":12,"startsAt":births`,
	} {
		if _, err := payerrates.Parse([]byte(limited(`{"kind":"count","max":1,`+span+`}`, ""))); err == nil {
			t.Errorf("Parse took a limit with %s", span)
		}
		if _, err := payerrates.Parse([]byte(limited("", pool(`"max":1,`+span)))); err == nil {
			t.Errorf("Parse took a pool with %s", span)
		}
	}
	if _, err := payerrates.Parse([]byte(limited("", pool(`"max":0,"per":"pregnancy"`)))); err == nil {
		t.Error("Parse took a pool with no cap")
	}
}

func TestParse_TakesAnUnmodeledLimitFromAPageItsRatesCameFrom(t *testing.T) {
	data := strings.Replace(limited("", ""), `"sources":[]`, `"unmodeled":[{"text":"x","source":"u"}],"sources":[{"url":"u","title":"t","checked":"2026-12-23"}]`, 1)
	if _, err := payerrates.Parse([]byte(data)); err != nil {
		t.Error(err)
	}
	if _, err := payerrates.Parse([]byte(strings.Replace(data, `"source":"u"`, `"source":"v"`, 1))); err == nil {
		t.Error("Parse took an unmodeled limit from a page the payer does not list")
	}
}

func limitsText(t *testing.T, state, id string) string {
	t.Helper()
	payer, _ := payerrates.Must().Medicaid(state)
	service, ok := payer.Service(id)
	if !ok {
		t.Fatalf("%s has no %s", state, id)
	}
	text, err := json.Marshal(service.Limits)
	if err != nil {
		t.Fatal(err)
	}
	return string(text)
}

func TestAStatesLimitIsOverThePeriodItsSourceStates(t *testing.T) {
	const once = `{"kind":"count","max":1,"per":"pregnancy"}`
	for _, c := range []struct{ state, service, want string }{
		{"AZ", births, `[{"kind":"count","max":1,"per":"months","length":9}]`},
		{"CO", prenatal, `[{"kind":"count","max":12,"per":"pregnancy"}]`},
		{"CO", postpartum, `[{"kind":"count","max":12,"per":"pregnancy"}]`},
		{"CO", births, `[` + once + `]`},
		{"KS", births, `[` + once + `,{"kind":"count","max":1,"per":"days","length":280}]`},
		{"MT", prenatal, `[{"kind":"count","max":36,"per":"months","length":12}]`},
		{"MT", postpartum, `[{"kind":"count","max":12,"per":"months","length":12}]`},
		{"MT", births, `[{"kind":"count","max":1,"per":"months","length":12}]`},
		{"OH", births, `[` + once + `,{"kind":"count","max":1,"per":"months","length":10}]`},
	} {
		if got := limitsText(t, c.state, c.service); got != c.want {
			t.Errorf("%s %s limits = %s, want %s", c.state, c.service, got, c.want)
		}
	}
	montana, _ := payerrates.Must().Medicaid("MT")
	want := payerrates.Pool{ID: "shared-cap", ServiceIDs: []string{prenatal, postpartum}, Max: 48, Per: payerrates.PerPregnancy}
	if len(montana.Pools) != 1 || !slices.Equal(montana.Pools[0].ServiceIDs, want.ServiceIDs) || montana.Pools[0].Max != want.Max || montana.Pools[0].Span != want.Span {
		t.Errorf("Montana's pools = %+v, want %+v", montana.Pools, want)
	}
}

func TestKansasPaysFromItsFirstDayOfCoverage(t *testing.T) {
	kansas, _ := payerrates.Must().Medicaid("KS")
	for _, service := range kansas.Services {
		if _, ok := service.RateOn("all", "2024-06-30"); ok {
			t.Errorf("%s has a rate before coverage started", service.ID)
		}
		if _, ok := service.RateOn("all", "2024-07-01"); !ok {
			t.Errorf("%s has no rate on the first day of coverage", service.ID)
		}
	}
}

func TestNewYorksLimitsAreWrittenOnALineAsTheyAlwaysWere(t *testing.T) {
	if got := limitsText(t, "NY", "perinatal"); got != `[{"kind":"count","max":8,"per":"pregnancy"},{"kind":"minimum-minutes","min":30}]` {
		t.Errorf("perinatal limits = %s", got)
	}
	if got := limitsText(t, "NY", births); got != `[{"kind":"count","max":1,"per":"pregnancy"}]` {
		t.Errorf("birth limits = %s", got)
	}
}
