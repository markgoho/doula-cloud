package payerrates_test

import (
	"encoding/json/v2"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/payerrates"
)

const (
	anyVisit   = "visit"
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
		`"per":"pregnancy"`, `"per":"year"`, `"per":"day"`, `"per":"days","length":280`, `"per":"months","length":9`,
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
	for _, limit := range []string{`"max":0`, `"maxCents":-1`, `"max":4,"maxCents":100`} {
		if _, err := payerrates.Parse([]byte(limited("", pool(limit+`,"per":"pregnancy"`)))); err == nil {
			t.Errorf("Parse took a pool with %s", limit)
		}
	}
	if _, err := payerrates.Parse([]byte(limited("", pool(`"maxCents":80000,"per":"pregnancy"`)))); err != nil {
		t.Errorf("a pool of dollars: %v", err)
	}
}

func TestParse_TakesAnUnmodeledLimitFromAPageItsRatesCameFrom(t *testing.T) {
	data := strings.Replace(limited("", ""), `"sources":[]`, `"unmodeled":[{"text":"x","source":"u","because":"b"}],"sources":[{"url":"u","title":"t","checked":"2026-12-23"}]`, 1)
	if _, err := payerrates.Parse([]byte(data)); err != nil {
		t.Error(err)
	}
	if _, err := payerrates.Parse([]byte(strings.Replace(data, `"source":"u"`, `"source":"v"`, 1))); err == nil {
		t.Error("Parse took an unmodeled limit from a page the payer does not list")
	}
	if _, err := payerrates.Parse([]byte(strings.Replace(data, `,"because":"b"`, "", 1))); err == nil {
		t.Error("Parse took an unmodeled limit that does not say why it is not counted")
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
	const eightADay = `[{"kind":"count","max":8,"per":"day"}]`
	for _, c := range []struct{ state, service, want string }{
		{"AZ", births, `[{"kind":"count","max":1,"per":"months","length":9}]`},
		{"CO", prenatal, `[{"kind":"count","max":12,"per":"pregnancy"}]`},
		{"CO", postpartum, `[{"kind":"count","max":12,"per":"pregnancy"}]`},
		{"CO", births, `[` + once + `]`},
		{"IL", prenatal, eightADay},
		{"IL", "prenatal-group", eightADay},
		{"IL", postpartum, `[{"kind":"count","max":16,"per":"day"}]`},
		{"IL", "postpartum-group", eightADay},
		{"IL", "loss", eightADay},
		{"KS", births, `[` + once + `,{"kind":"count","max":1,"per":"days","length":280}]`},
		{"MI", anyVisit, `[{"kind":"count","max":12,"per":"pregnancy"},{"kind":"count","max":1,"per":"day"},{"kind":"minimum-minutes","min":20}]`},
		{"MI", births, `[` + once + `]`},
		{"MT", prenatal, `[{"kind":"count","max":36,"per":"months","length":12}]`},
		{"MT", postpartum, `[{"kind":"count","max":12,"per":"months","length":12}]`},
		{"MT", births, `[{"kind":"count","max":1,"per":"months","length":12}]`},
		{"MO", prenatal, `[{"kind":"count","max":6,"per":"pregnancy"},{"kind":"minimum-minutes","min":60}]`},
		{"MO", postpartum, `[{"kind":"count","max":6,"per":"pregnancy"},{"kind":"minimum-minutes","min":60}]`},
		{"MO", "lactation", `[{"kind":"count","max":2,"per":"pregnancy"},{"kind":"minimum-minutes","min":30}]`},
		{"MO", "navigation", `[{"kind":"count","max":10,"per":"pregnancy"},{"kind":"minimum-minutes","min":15}]`},
		{"NM", "support", `[{"kind":"count","max":36,"per":"year"},{"kind":"count","max":8,"per":"day"}]`},
		{"NM", "counseling", `[{"kind":"count","max":36,"per":"year"},{"kind":"count","max":8,"per":"day"}]`},
		{"NM", births, `[` + once + `]`},
		{"NV", anyVisit, `[{"kind":"count","max":4,"per":"pregnancy"},{"kind":"count","max":1,"per":"day"}]`},
		{"OK", anyVisit, `[{"kind":"count","max":8,"per":"pregnancy"},{"kind":"minimum-minutes","min":60}]`},
		{"OR", "visit-only", `[{"kind":"count","max":4,"per":"pregnancy"}]`},
		{"OR", "birth-only", `[` + once + `]`},
		{"PA", prenatal, `[{"kind":"count","max":12,"per":"year"},{"kind":"minimum-minutes","min":30}]`},
		{"PA", postpartum, `[{"kind":"count","max":12,"per":"year"},{"kind":"minimum-minutes","min":30}]`},
		{"PA", births, `[` + once + `]`},
		{"PA", "other", `[{"kind":"count","max":2,"per":"year"},{"kind":"minimum-minutes","min":30}]`},
		{"RI", prenatal, `[{"kind":"count","max":3,"per":"pregnancy"},{"kind":"minimum-minutes","min":60}]`},
		{"RI", "postnatal", `[{"kind":"count","max":7,"per":"pregnancy"},{"kind":"minimum-minutes","min":60}]`},
		{"WA", "intake", `[` + once + `,{"kind":"minimum-minutes","min":120}]`},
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

func TestAStatesServiceCarriesTheCodesItsSourcePrints(t *testing.T) {
	for _, c := range []struct{ state, service, want string }{
		{"CA", "initial", "Z1032 XP"},
		{"CA", anyVisit, "Z1034 XP"},
		{"CA", "vaginal", "59409 XP"},
		{"CA", "vbac", "59612 XP"},
		{"CA", "cesarean", "59620 XP"},
		{"CA", "miscarriage", "T1033 XP"},
		{"CA", "abortion", "59840 XP"},
		{"CA", "extended", "T1032 XP"},
		{"CA", "additional", "Z1038 XP"},
		{"DE", postpartum, "T1032 HD"},
		{"DE", "incentive", "T5999 HD"},
		{"NJ", "first-prenatal", "99600 HD U7"},
		{"NJ", prenatal, "99600 HD"},
		{"NJ", postpartum, "99199 HD"},
		{"NJ", "enhanced-prenatal", "99600 HD 22"},
		{"NJ", "enhanced-postpartum", "99199 HD 22"},
		{"NJ", births, "59409 or 59514 with HD"},
		{"NJ", "incentive", "99199 HD U8"},
		{"NV", anyVisit, "S9445 U1"},
		{"NV", births, "59409, 59514, 59612 or 59620 with U1"},
		{"RI", births, "59400 or 59510"},
	} {
		payer, _ := payerrates.Must().Medicaid(c.state)
		service, _ := payer.Service(c.service)
		if got := service.Code(); got != c.want {
			t.Errorf("%s %s = %q, want %q", c.state, c.service, got, c.want)
		}
	}
}

func TestNewJerseyKeepsTheStatePlansBirthRate(t *testing.T) {
	newJersey, _ := payerrates.Must().Medicaid("NJ")
	birth, _ := newJersey.Service(births)
	if rate, _ := birth.RateOn("all", "2022-07-01"); rate.Cents != 50000 {
		t.Errorf("New Jersey pays %d cents for a birth, want the State Plan's $500 and not the older newsletter's $235", rate.Cents)
	}
}

func TestAStatePaysFromTheFirstDayItsSourceGives(t *testing.T) {
	for _, c := range []struct{ state, dayBefore, first string }{
		{"IL", "2024-01-31", "2024-02-01"},
		{"KS", "2024-06-30", "2024-07-01"},
	} {
		payer, _ := payerrates.Must().Medicaid(c.state)
		for _, service := range payer.Services {
			if _, ok := service.RateOn("all", c.dayBefore); ok {
				t.Errorf("%s %s has a rate before coverage started", c.state, service.ID)
			}
			if _, ok := service.RateOn("all", c.first); !ok {
				t.Errorf("%s %s has no rate on the first day of coverage", c.state, service.ID)
			}
		}
	}
}

func TestNewYorkPaysForOnePerinatalVisitADayAndEveryLimitIsCounted(t *testing.T) {
	newYork, _ := payerrates.Must().Medicaid("NY")
	if len(newYork.Unmodeled) != 0 {
		t.Errorf("New York's unmodeled limits = %+v, want none, so no Claim warns of one", newYork.Unmodeled)
	}
	if got := limitsText(t, "NY", "perinatal"); got != `[{"kind":"count","max":8,"per":"pregnancy"},{"kind":"count","max":1,"per":"day"},{"kind":"minimum-minutes","min":30}]` {
		t.Errorf("perinatal limits = %s", got)
	}
	if got := limitsText(t, "NY", births); got != `[{"kind":"count","max":1,"per":"pregnancy"}]` {
		t.Errorf("birth limits = %s", got)
	}
}

func TestAStatesDollarCapIsAPool(t *testing.T) {
	for _, c := range []struct {
		state    string
		cents    int
		services string
	}{
		{"MA", 80000, "visit long-visit"},
		{"RI", 150000, "prenatal birth postnatal"},
		{"SD", 180000, "support birth"},
	} {
		payer, _ := payerrates.Must().Medicaid(c.state)
		if !slices.ContainsFunc(payer.Pools, func(p payerrates.Pool) bool {
			return p.MaxCents == c.cents && p.Per == payerrates.PerPregnancy && strings.Join(p.ServiceIDs, " ") == c.services
		}) {
			t.Errorf("%s's pools = %+v, want %d cents over %s", c.state, payer.Pools, c.cents, c.services)
		}
	}
}

func TestALimitTheFileCannotCountIsSaid(t *testing.T) {
	for state, words := range map[string]string{"AZ": "up to 2 hours", "DE": "5 more visits after the birth", "NJ": "or 12 visits and the birth", "NV": "one more after a dental service", "OR": "2 before the birth and 2 after", "WA": "6 of the 80 units"} {
		payer, _ := payerrates.Must().Medicaid(state)
		if !slices.ContainsFunc(payer.Unmodeled, func(u payerrates.Unmodeled) bool { return strings.Contains(u.Text, words) }) {
			t.Errorf("%s's unmodeled limits = %+v, want one that says %q", state, payer.Unmodeled, words)
		}
	}
}

func TestEveryPayerAClaimCanGoToHasOnlyLimitsTheCheckCounts(t *testing.T) {
	file := payerrates.Must()
	sendable := 0
	for _, payer := range file.Payers {
		if payer.Clearinghouse == nil {
			if file.Billable(payer) {
				t.Errorf("%s has no clearinghouse id and is billable", payer.ID)
			}
			continue
		}
		sendable++
		if !file.Billable(payer) {
			t.Errorf("%s has a clearinghouse id and a limit checkLimits does not count. Teach the check to count it, then Billable to allow it", payer.ID)
		}
	}
	if newYork := 13; sendable < newYork {
		t.Errorf("%d payers have a clearinghouse id, want New York's %d at least", sendable, newYork)
	}
}

// sendable is a payer with everything a Claim needs, its first service the
// visits, so only its limits can stop one.
func sendable(p payerrates.Payer) payerrates.Payer {
	p.Clearinghouse = &payerrates.Clearinghouse{Claims: "x"}
	p.Diagnoses, p.BilledFirst = &payerrates.Diagnoses{Pregnancy: "Z32.2", Postpartum: "Z32.3"}, &payerrates.Sourced{}
	p.Services = slices.Clone(p.Services)
	p.Services[0].ID = "perinatal"
	p.Services = append(p.Services, payerrates.Service{ID: "birth", Codes: []string{"T2"}, Unit: births})
	return p
}

func TestAPayerThatHasNotSaidWhatAClaimNeedsIsNotBillable(t *testing.T) {
	for name, without := range map[string]func(*payerrates.Payer){
		"a clearinghouse id":         func(p *payerrates.Payer) { p.Clearinghouse = nil },
		"its diagnosis codes":        func(p *payerrates.Payer) { p.Diagnoses = nil },
		"whether it is billed first": func(p *payerrates.Payer) { p.BilledFirst = nil },
		"a code for the birth":       func(p *payerrates.Payer) { p.Services[1].Codes = nil },
		"a service for the visits":   func(p *payerrates.Payer) { p.Services = p.Services[1:] },
	} {
		payer := sendable(payerrates.Payer{ID: "a", Services: []payerrates.Service{{Codes: []string{"T1"}, Unit: "visit"}}})
		file := payerrates.File{Payers: []payerrates.Payer{payer}}
		if !file.Billable(payer) {
			t.Fatal("a payer with everything a Claim needs is not billable")
		}
		if without(&payer); file.Billable(payer) {
			t.Errorf("a payer without %s is billable", name)
		}
	}
}

func TestAPayerWithALimitTheCheckDoesNotCountIsNotBillable(t *testing.T) {
	for name, c := range map[string]struct {
		limits, pools, unit string
		want                bool
	}{
		"nothing capped":               {"", "", "", true},
		"a pregnancy and minutes":      {`{"kind":"count","max":8,"per":"pregnancy"},{"kind":"minimum-minutes","min":30}`, "", "", true},
		"a birth in a pregnancy":       {`{"kind":"count","max":1,"per":"pregnancy"}`, "", births, true},
		"a year":                       {`{"kind":"count","max":8,"per":"year"}`, "", "", false},
		"a day":                        {`{"kind":"count","max":8,"per":"day"}`, "", "", true},
		"units of time in a day":       {`{"kind":"count","max":8,"per":"day"}`, "", "15-minute", false},
		"9 months":                     {`{"kind":"count","max":1,"per":"months","length":9}`, "", births, false},
		"280 days":                     {`{"kind":"count","max":1,"per":"days","length":280}`, "", births, false},
		"units of time in a pregnancy": {`{"kind":"count","max":48,"per":"pregnancy"}`, "", "15-minute", false},
		"a pool":                       {"", pool(`"max":7,"per":"pregnancy"`), "", false},
		"a pool of dollars":            {"", pool(`"maxCents":80000,"per":"pregnancy"`), "", false},
	} {
		data := limited(c.limits, c.pools)
		if c.unit != "" {
			data = strings.Replace(data, `"unit":"visit"`, `"unit":"`+c.unit+`"`, 1)
		}
		file, err := payerrates.Parse([]byte(data))
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		payer := sendable(file.Payers[0])
		if got := file.Billable(payer); got != c.want {
			t.Errorf("%s: billable = %t, want %t", name, got, c.want)
		}
	}
}

func TestAPlanIsNotBillableWhereItsProgramHasAPool(t *testing.T) {
	program := payerrates.Payer{ID: "program", Pools: []payerrates.Pool{{Max: 7}}}
	plan := sendable(payerrates.Payer{ID: "plan", Program: "program", Services: []payerrates.Service{{Codes: []string{"T1"}}}})
	if !(payerrates.File{Payers: []payerrates.Payer{plan}}).Billable(plan) {
		t.Error("the plan alone is not billable")
	}
	if (payerrates.File{Payers: []payerrates.Payer{program, plan}}).Billable(plan) {
		t.Error("a plan whose program shares a cap is billable")
	}
}

func TestAPayerWithAKindOfLimitNobodyTaughtTheCheckIsNotBillable(t *testing.T) {
	unknown := payerrates.Service{Codes: []string{"T1"}, Unit: births, Limits: []payerrates.Limit{{Kind: "maximum-miles", Per: payerrates.PerPregnancy}}}
	payer := sendable(payerrates.Payer{ID: "a", Services: []payerrates.Service{unknown}})
	if (payerrates.File{Payers: []payerrates.Payer{payer}}).Billable(payer) {
		t.Error("a payer with a kind of limit the check does not know is billable")
	}
}
