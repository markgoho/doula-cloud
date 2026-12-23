package payerrates_test

import (
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/payerrates"
)

func TestEmbeddedFileParses(t *testing.T) {
	file, err := payerrates.Load()
	if err != nil {
		t.Fatalf("Load() = %v", err)
	}
	if len(file.Payers) == 0 {
		t.Fatal("the embedded file lists no payer")
	}
	if payerrates.Must().Payers[0].ID != file.Payers[0].ID {
		t.Error("Must() disagrees with Load()")
	}
}

func TestEveryJurisdictionIsRecheckedBeforeItsDateHasPassed(t *testing.T) {
	today := time.Now().UTC().Format(time.DateOnly)

	past := payerrates.Must().PastRecheck(today)

	if len(past) > 0 {
		t.Errorf("past their recheckBy on %s, reread each against its sources and move the date: %s", today, strings.Join(past, ", "))
	}
}

func TestPastRecheckListsOnlyThePayersPastTheirDate(t *testing.T) {
	file := payerrates.File{Payers: []payerrates.Payer{
		{ID: "late", RecheckBy: "2026-12-31"},
		{ID: "day-before", RecheckBy: "2027-01-01"},
		{ID: "last-day", RecheckBy: "2027-01-02"},
	}}

	got := file.PastRecheck("2027-01-02")

	if strings.Join(got, ",") != "late,day-before" {
		t.Errorf("PastRecheck = %v, want late and day-before", got)
	}
}

func TestSupersededRateStaysAndTheLookupReturnsTheRowInForce(t *testing.T) {
	colorado, ok := payerrates.Must().Medicaid("CO")
	if !ok {
		t.Fatal("no Colorado payer")
	}
	birth, ok := colorado.Service("birth")
	if !ok {
		t.Fatal("no Colorado birth service")
	}

	cases := []struct {
		date  string
		cents int
		found bool
	}{
		{"2025-06-30", 0, false},
		{"2025-07-01", 91_440, true},
		{"2026-06-30", 91_440, true},
		{"2026-07-01", 88_200, true},
		{"2030-01-01", 88_200, true},
	}
	for _, c := range cases {
		rate, found := birth.RateOn("all", c.date)
		if found != c.found || rate.Cents != c.cents {
			t.Errorf("RateOn(all, %s) = %d, %v; want %d, %v", c.date, rate.Cents, found, c.cents, c.found)
		}
	}
	if _, found := birth.RateOn("nowhere", "2026-12-15"); found {
		t.Error("a region the payer does not price by has a rate")
	}
	if len(birth.Rates) != 2 || birth.Rates[0].EffectiveTo != "2026-06-30" {
		t.Errorf("the superseded rate is not kept with its effectiveTo: %+v", birth.Rates)
	}
}

func TestNewYorkPricesByRegion(t *testing.T) {
	newYork, ok := payerrates.Must().Medicaid("NY")
	if !ok {
		t.Fatal("no New York payer")
	}
	birth, _ := newYork.Service("birth")

	city, _ := birth.RateOn("nyc", "2026-12-15")
	rest, _ := birth.RateOn("rest-of-state", "2026-12-15")

	if city.Cents != 75_000 || rest.Cents != 67_500 {
		t.Errorf("birth = %d and %d, want 75000 and 67500", city.Cents, rest.Cents)
	}
	if birth.Limits[0].Max != 1 || birth.Limits[0].Kind != payerrates.KindCount || birth.Limits[0].Per != payerrates.PerPregnancy {
		t.Errorf("birth limit = %+v", birth.Limits[0])
	}
}

func TestLookupsReportWhatIsNotThere(t *testing.T) {
	file := payerrates.Must()

	if _, ok := file.Payer("nope"); ok {
		t.Error("Payer found a payer that is not there")
	}
	if _, ok := file.Medicaid("ZZ"); ok {
		t.Error("Medicaid found a jurisdiction that is not there")
	}
	if _, ok := file.Payer(payerrates.SuperbillPayerID); !ok {
		t.Error("the superbill payer is not in the file")
	}
	newYork, _ := file.Medicaid("NY")
	if _, ok := newYork.Service("nope"); ok {
		t.Error("Service found a service that is not there")
	}
}

func TestCodeReadsTheWayAPersonSaysIt(t *testing.T) {
	cases := []struct {
		name    string
		service payerrates.Service
		want    string
	}{
		{"none", payerrates.Service{}, ""},
		{"one", payerrates.Service{Codes: []string{"T1032"}}, "T1032"},
		{"one with modifiers", payerrates.Service{Codes: []string{"99199"}, Modifiers: []string{"HD", "U8"}}, "99199 HD U8"},
		{"two", payerrates.Service{Codes: []string{"59409", "59514"}, Modifiers: []string{"HD"}}, "59409 or 59514 with HD"},
		{"four", payerrates.Service{Codes: []string{"59409", "59514", "59612", "59620"}}, "59409, 59514, 59612 or 59620"},
	}
	for _, c := range cases {
		if got := c.service.Code(); got != c.want {
			t.Errorf("%s: Code() = %q, want %q", c.name, got, c.want)
		}
	}
}

func TestParseRefusesWhatTheFileMustNotHold(t *testing.T) {
	cases := map[string]string{
		"not JSON":                          `{`,
		"an unknown field":                  `{"version":1,"payers":[],"extra":1}`,
		"a payer twice":                     `{"payers":[` + payer("") + `,` + payer("") + `]}`,
		"Medicaid with no jurisdiction":     `{"payers":[` + strings.Replace(payer(""), `"jurisdiction":"NY"`, `"jurisdiction":""`, 1) + `]}`,
		"a recheckBy that is not a date":    `{"payers":[` + strings.Replace(payer(""), `"2027-01-01"`, `"soon"`, 1) + `]}`,
		"a service twice":                   `{"payers":[` + payer(`{"id":"s","codes":[],"modifiers":[],"unit":"visit","limits":[],"rates":[]},{"id":"s","codes":[],"modifiers":[],"unit":"visit","limits":[],"rates":[]}`) + `]}`,
		"a pool of a service not listed":    `{"payers":[` + strings.Replace(payer(""), `"pools":[]`, `"pools":[{"id":"p","serviceIds":["x"],"max":1,"per":"year"}]`, 1) + `]}`,
		"a source read on no date":          `{"payers":[` + strings.Replace(payer(""), `"sources":[]`, `"sources":[{"url":"u","title":"t","checked":"yesterday"}]`, 1) + `]}`,
		"a rate for an unknown region":      `{"payers":[` + payer(service(`{"region":"mars","cents":1,"effectiveFrom":"2026-01-01"}`)) + `]}`,
		"a rate dated badly":                `{"payers":[` + payer(service(`{"region":"all","cents":1,"effectiveFrom":"January"}`)) + `]}`,
		"an effectiveTo dated badly":        `{"payers":[` + payer(service(`{"region":"all","cents":1,"effectiveFrom":"2026-01-01","effectiveTo":"later"}`)) + `]}`,
		"a rate that ends before it starts": `{"payers":[` + payer(service(`{"region":"all","cents":1,"effectiveFrom":"2026-02-01","effectiveTo":"2026-01-01"}`)) + `]}`,
		"two rates in force together":       `{"payers":[` + payer(service(`{"region":"all","cents":1,"effectiveFrom":"2026-01-01"},{"region":"all","cents":2,"effectiveFrom":"2026-06-01"}`)) + `]}`,
		"a region with no rate":             `{"payers":[` + strings.Replace(payer(service(`{"region":"all","cents":1,"effectiveFrom":"2026-01-01"}`)), `"regions":["all"]`, `"regions":["all","other"]`, 1) + `]}`,
	}
	for name, data := range cases {
		if _, err := payerrates.Parse([]byte(data)); err == nil {
			t.Errorf("%s: Parse accepted it", name)
		}
	}
}

func TestParseAcceptsARateThatReplacesAnother(t *testing.T) {
	data := `{"payers":[` + payer(service(`{"region":"all","cents":1,"effectiveFrom":"2025-01-01","effectiveTo":"2025-12-31"},{"region":"all","cents":2,"effectiveFrom":"2026-01-01"}`)) + `]}`

	file, err := payerrates.Parse([]byte(data))

	if err != nil {
		t.Fatalf("Parse = %v", err)
	}
	rate, _ := file.Payers[0].Services[0].RateOn("all", "2025-06-01")
	if rate.Cents != 1 {
		t.Errorf("RateOn(2025-06-01) = %d, want 1", rate.Cents)
	}
}

func service(rates string) string {
	return `{"id":"s","codes":["T1032"],"modifiers":[],"unit":"visit","limits":[],"rates":[` + rates + `]}`
}

func payer(services string) string {
	return `{"id":"a","name":"n","kind":"medicaid","jurisdiction":"NY","status":"fee-schedule","regions":["all"],"services":[` +
		services + `],"pools":[],"sources":[],"checkedOn":"2026-12-12","recheckBy":"2027-01-01"}`
}

func TestPaperNumber_TakesThePayersDigitsWithOrWithoutDashes(t *testing.T) {
	number := payerrates.PaperNumber{Digits: 16}
	for typed, want := range map[string]bool{
		"0706000033667800":   true,
		"07060-0003366780-0": true,
		"07060 0003366780 0": true,
		"070600003366780":    false,
		"07060000336678000":  false,
		"070600003366780A":   false,
		"":                   false,
	} {
		if got := number.Fits(payerrates.WithoutDashes(typed)); got != want {
			t.Errorf("Fits(%q) = %v, want %v", typed, got, want)
		}
	}
}
