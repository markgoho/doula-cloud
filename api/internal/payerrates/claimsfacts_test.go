package payerrates_test

import (
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/payerrates"
)

const (
	healthfirst   = "mmc-ny-healthfirst"
	hip           = "mmc-ny-hip"
	lastOrderDay  = "2027-06-09"
	dayAfterOrder = "2027-06-10"
)

func newYork(t *testing.T) payerrates.Payer {
	t.Helper()
	payer, ok := payerrates.Must().Medicaid("NY")
	if !ok {
		t.Fatal("no New York payer")
	}
	return payer
}

func TestNewYorkNamesItsClearinghouseIdsForEligibilityAndClaims(t *testing.T) {
	ids := newYork(t).Clearinghouse

	if ids == nil || ids.Eligibility != "MCDNY" || ids.Claims != "MCDNY" {
		t.Errorf("Clearinghouse = %+v, want MCDNY for eligibility and claims", ids)
	}
}

func TestEveryPayerWithAClearinghouseIdSaysWhatItNeedsAnEnrollmentFor(t *testing.T) {
	for _, p := range payerrates.Must().Payers {
		if p.Clearinghouse == nil {
			continue
		}
		s := p.Clearinghouse.TransactionSupport
		if s.EligibilityCheck == "" || s.ClaimStatus == "" || s.ProfessionalClaimSubmission == "" || s.ClaimPayment == "" {
			t.Errorf("%s leaves a transaction out: %+v", p.ID, s)
		}
	}
}

func TestAPayerWhoseSupportIsNotKnownNeedsTheEnrollment(t *testing.T) {
	for support, want := range map[payerrates.Support]bool{
		"": true, payerrates.EnrollmentRequired: true, payerrates.Supported: false, payerrates.NotSupported: false,
	} {
		if got := support.NeedsEnrollment(); got != want {
			t.Errorf("%q needs an enrollment = %v, want %v", support, got, want)
		}
	}
}

func TestEachNewYorkManagedCarePlanFollowsTheProgramAndPublishesNoRate(t *testing.T) {
	file := payerrates.Must()
	program := newYork(t)

	var plans []payerrates.Payer
	for _, payer := range file.Payers {
		if payer.Kind == payerrates.KindManagedCare && payer.Jurisdiction == "NY" {
			plans = append(plans, payer)
		}
	}

	if len(plans) != 12 {
		t.Fatalf("%d New York Managed Care plans, want the twelve the research lists", len(plans))
	}
	for _, plan := range plans {
		if plan.Program != program.ID || file.ProgramOf(plan).ID != program.ID {
			t.Errorf("%s follows %q, want %s", plan.ID, plan.Program, program.ID)
		}
		if plan.Status != payerrates.StatusRateNotPublished {
			t.Errorf("%s status = %q", plan.ID, plan.Status)
		}
		if plan.Clearinghouse == nil || plan.Clearinghouse.Eligibility == "" || plan.Clearinghouse.Claims == "" {
			t.Errorf("%s names no Stedi payer ids: %+v", plan.ID, plan.Clearinghouse)
		}
		perinatal, ok := plan.Service("perinatal")
		if !ok {
			t.Fatalf("%s has no perinatal service", plan.ID)
		}
		if _, found := perinatal.RateOn("nyc", "2026-12-15"); found {
			t.Errorf("%s has a rate it does not publish", plan.ID)
		}
		if minutes, ok := perinatal.MinimumMinutes(); !ok || minutes != 30 {
			t.Errorf("%s perinatal minimum = %d, %v", plan.ID, minutes, ok)
		}
		if plan.Retention == nil || plan.Retention.Years != 10 || len(plan.Retention.From) == 0 || plan.Retention.From[0].Event != payerrates.FromService {
			t.Errorf("%s retention = %+v, want ten years from the date of service", plan.ID, plan.Retention)
		}
	}
	if file.ProgramOf(program).ID != program.ID {
		t.Error("a payer that follows no program is not its own program")
	}
	if medicaid, _ := file.Medicaid("NY"); medicaid.Kind != payerrates.KindMedicaid {
		t.Error("Medicaid(NY) returned a Managed Care plan")
	}
}

func TestAManagedCarePlanAnswersEveryLookupTheProgramDoesExceptItsDeadlines(t *testing.T) {
	plan := mustPayer(t, "mmc-ny-fidelis")
	program := newYork(t)

	_, covered := plan.StandingOrderOn("2026-12-15")
	if _, early := plan.StandingOrderOn("2024-06-09"); !covered || early {
		t.Error("a plan does not follow the program's standing order")
	}
	if plan.RegionFor("11201") != "nyc" || plan.RegionFor("14604") != "rest-of-state" {
		t.Error("a plan does not follow the program's region rule")
	}
	if program.BillingProvider == nil || !program.BillingProvider.GroupAffiliation || !program.BillingProvider.IndividualOwnServicesOnly ||
		plan.BillingProvider != program.BillingProvider {
		t.Error("a plan does not follow the program's rules for who bills")
	}
	if len(plan.NotCovered) != len(program.NotCovered) || len(plan.Unmodeled) != len(program.Unmodeled) {
		t.Error("a plan does not follow the program's not-covered list and unmodeled limits")
	}
	if s := program.CertificationStatement; s == nil || s.Group == nil || s.ServiceDate == nil || s.Eligibility == nil || plan.CertificationStatement != nil {
		t.Error("the Certification Statement is New York fee-for-service's, and no plan's")
	}
	if plan.Filing == nil || plan.Filing.FinalMonths != 0 || plan.Filing.CorrectionTries != 0 || plan.Filing.Binding() != nil || program.Filing.Binding() != program.Filing {
		t.Errorf("a plan's deadlines are the program's, or stop a Claim its contract decides: %+v", plan.Filing)
	}
	if plan.LateClaims != nil || plan.LateReview != nil {
		t.Error("a plan took New York fee-for-service's rules for a late claim")
	}
	if plan.AfterDenial != nil {
		t.Errorf("a plan has a rule for a denied claim the file does not state: %+v", plan.AfterDenial)
	}
	if program.WithdrawToChangeDoula == nil || plan.WithdrawToChangeDoula != nil {
		t.Error("withdrawing a paid claim to change its doula is New York fee-for-service's rule, and no plan's")
	}
	if program.AfterDenial == nil || program.AfterDenial.Send != payerrates.SendOriginal {
		t.Errorf("New York takes a denied claim as %+v, want a new original", program.AfterDenial)
	}
}

func TestNewYorkRegionRuleSeparatesTheCityFromTheRestOfTheState(t *testing.T) {
	payer := newYork(t)
	cases := map[string][]string{
		"nyc":           {"10001", "10451", "11201", "11201-1234", " 11372 ", "10301", "11697", "11004", "11005", "10466", "10470", "10475", "11363", "11422", "11691", "11693", "10116", "11690"},
		"rest-of-state": {"14604", "11501", "11001", "11040", "11559", "11580", "11096", "11020", "10550", "10704", "10705", "10803", "11003", "12207"},
		"":              {"", "Brooklyn", "1120", "ABCDE"},
	}

	for want, places := range cases {
		for _, place := range places {
			if got := payer.RegionFor(place); got != want {
				t.Errorf("RegionFor(%q) = %q, want %q", place, got, want)
			}
		}
	}
	if got := mustPayer(t, "medicaid-az").RegionFor("Maricopa"); got != "all" {
		t.Errorf("a payer with one region and no rule: RegionFor = %q, want all", got)
	}
	if got := (payerrates.Payer{}).RegionFor("x"); got != "" {
		t.Errorf("a payer with no regions: RegionFor = %q, want empty", got)
	}
}

// 11249 took effect on 2011-07-01 (USPS). 11437 is not in the state's 2007 file.
func TestAZIPCreatedAfter2007InTheCityIsPaidTheCityRate(t *testing.T) {
	payer := newYork(t)
	perinatal, _ := payer.Service("perinatal")
	birth, _ := payer.Service("birth")

	for _, zip := range []string{"11249", "11437"} {
		visitRate, _ := perinatal.RateOn(payer.RegionFor(zip), "2026-12-22")
		birthRate, _ := birth.RateOn(payer.RegionFor(zip), "2026-12-22")
		if visitRate.Cents != 9_375 || birthRate.Cents != 75_000 {
			t.Errorf("%s = %d a visit and %d a birth, want 9375 and 75000", zip, visitRate.Cents, birthRate.Cents)
		}
	}
}

func mustPayer(t *testing.T, id string) payerrates.Payer {
	t.Helper()
	payer, ok := payerrates.Must().Payer(id)
	if !ok {
		t.Fatalf("no payer %s", id)
	}
	return payer
}

func TestOnlyNewYorkMedicaidHasEMedNYsResubmissionLimit(t *testing.T) {
	for _, p := range payerrates.Must().Payers {
		if p.ID != "medicaid-ny" && p.Filing != nil && p.Filing.PayerAccepts != nil {
			t.Errorf("%s states how many corrections it accepts: %+v", p.ID, p.Filing.PayerAccepts)
		}
	}
}

func TestNewYorkFilingDeadlinesCountFromTheDateOfServiceAndTheNotice(t *testing.T) {
	filing := newYork(t).Filing
	if filing == nil || filing.TimelyDays != 90 || filing.CorrectionDays != 60 || filing.CorrectionTries != 2 || filing.PayerAccepts == nil || filing.PayerAccepts.Corrections != 4 || filing.FinalMonths != 24 {
		t.Fatalf("Filing = %+v", filing)
	}

	if got, ok := filing.TimelyBy("2026-12-01"); !ok || got != "2027-03-01" {
		t.Errorf("TimelyBy = %q, %v", got, ok)
	}
	if got, ok := filing.FinalBy("2026-12-01"); !ok || got != "2028-12-01" {
		t.Errorf("FinalBy = %q, %v", got, ok)
	}
	if got, ok := filing.CorrectBy("2027-01-10", ""); !ok || got != "2027-03-11" {
		t.Errorf("CorrectBy = %q, %v", got, ok)
	}
	for from, want := range map[string]string{"2024-02-29": "2026-02-28", "2026-02-28": "2028-02-28", "2026-08-31": "2028-08-31"} {
		if got, _ := filing.FinalBy(from); got != want {
			t.Errorf("FinalBy(%s) = %q, want %q", from, got, want)
		}
	}
	if got, _ := filing.TimelyBy("2028-01-15"); got != "2028-04-14" {
		t.Errorf("TimelyBy across a leap day = %q", got)
	}
	if _, ok := filing.TimelyBy("soon"); ok {
		t.Error("TimelyBy accepted a date that is not a date")
	}
	if _, ok := filing.FinalBy("soon"); ok {
		t.Error("FinalBy accepted a date that is not a date")
	}
	if _, ok := filing.CorrectBy("soon", ""); ok {
		t.Error("CorrectBy accepted a date that is not a date")
	}
	if _, ok := (&payerrates.Filing{}).TimelyBy("2026-12-01"); ok {
		t.Error("a Filing that names no window still gave a deadline")
	}
	var silent *payerrates.Filing
	if _, ok := silent.TimelyBy("2026-12-01"); ok {
		t.Error("no Filing still gave a deadline")
	}
	if _, ok := silent.CorrectBy("2026-12-01", ""); ok {
		t.Error("no Filing still gave a correction deadline")
	}
	if _, ok := silent.FinalBy("2026-12-01"); ok {
		t.Error("no Filing still gave a final deadline")
	}
}

func lateReason(fields string) string {
	return `"lateClaims":{"timelinessCode":"29","recordsYears":6,"source":"https://s.example","reasons":[{` + fields + `,"source":"https://s.example"}]}`
}

func TestNewYorkSendsALateClaimOnlyWithAReasonItTakesElectronically(t *testing.T) {
	late := newYork(t).LateClaims
	for code, days := range map[string]int{"1": 30, "4": 30, "8": 30, "9": 60} {
		reason, ok := late.Electronic(code)
		if !ok || reason.Days != days || reason.Show == "" {
			t.Errorf("reason %s = %+v, %v", code, reason, ok)
		}
	}
	for _, code := range []string{"", "2", "3", "5", "6", "7", "10", "11", "11A", "15"} {
		if _, ok := late.Electronic(code); ok {
			t.Errorf("reason %q can be sent", code)
		}
	}
	for code, days := range map[string]int{"2": 30, "3": 30, "7": 30, "11A": 60, "11B": 60, "11C": 60, "15": 30} {
		if reason, ok := late.OnPaper(code, false); !ok || reason.Days != days {
			t.Errorf("paper reason %s = %+v, %v", code, reason, ok)
		}
	}
	first, _ := late.OnPaper("11A", false)
	correction, _ := late.OnPaper("11A", true)
	if first.Label == correction.Label {
		t.Errorf("box 11A reads %q for a first Claim and a correction", first.Label)
	}
	if _, ok := late.OnPaper("11B", true); ok {
		t.Error("an audit's replacement Claim is offered for a correction")
	}
	reason, _ := late.Electronic("8")
	if by, ok := reason.EndsOn("2027-05-10"); !ok || by != "2027-06-09" {
		t.Errorf("EndsOn = %q, %v", by, ok)
	}
	var silent *payerrates.LateClaims
	if _, ok := silent.Electronic("8"); ok {
		t.Error("a payer with no rule for a late claim took a reason")
	}
	if _, ok := silent.OnPaper("2", false); ok {
		t.Error("a payer with no rule for a late claim took a reason on paper")
	}
}

func TestRetentionCountsFromTheLatestDayFeeForServiceNamesAndFromServiceForManagedCare(t *testing.T) {
	ffs := newYork(t).Retention
	plan := mustPayer(t, "mmc-ny-fidelis").Retention

	const early, middle, late = "2027-01-05", "2027-02-01", "2027-06-30"
	for name, days := range map[string]payerrates.ClaimDays{
		"payment": {Service: early, Billed: middle, Payment: late},
		"billed":  {Service: early, Billed: late, Payment: middle},
		"service": {Service: late, Billed: early, Payment: middle},
		"unpaid":  {Service: early, Billed: late},
	} {
		if got, ok := ffs.Until(days); !ok || got != "2033-06-30" {
			t.Errorf("%s last: FFS Until = %q, %v, want six years from the latest day", name, got, ok)
		}
	}
	waiting := payerrates.ClaimDays{Service: early, Billed: middle, AwaitingPayment: true}
	if got, ok := plan.Until(waiting); !ok || got != "2037-01-05" {
		t.Errorf("MMC Until = %q, %v, want ten years from service", got, ok)
	}
	if _, ok := ffs.Until(waiting); ok {
		t.Error("a retention counted from a payment that has not happened gave a date")
	}
	if _, ok := ffs.Until(payerrates.ClaimDays{Service: "not a date"}); ok {
		t.Error("Until accepted a date that is not a date")
	}
	var silent *payerrates.Retention
	if _, ok := silent.Until(waiting); ok {
		t.Error("no Retention still gave a date")
	}
}

func TestPerinatalMinimumIsALimitAndTheBirthHasNone(t *testing.T) {
	payer := newYork(t)
	perinatal, _ := payer.Service("perinatal")
	birth, _ := payer.Service("birth")

	if minutes, ok := perinatal.MinimumMinutes(); !ok || minutes != 30 {
		t.Errorf("perinatal MinimumMinutes = %d, %v, want 30", minutes, ok)
	}
	if _, ok := birth.MinimumMinutes(); ok {
		t.Error("the birth has a minimum the manual does not set")
	}
}

func TestStandingOrderCoversTheRecommendationFromItsFirstDayToItsLast(t *testing.T) {
	payer := newYork(t)

	cases := map[string]bool{
		"2024-06-09": false, "2024-06-10": true, "2026-06-09": true, "2026-06-10": true, "2026-12-15": true, lastOrderDay: true, dayAfterOrder: false, "2028-01-01": false,
	}
	for date, want := range cases {
		order, ok := payer.StandingOrderOn(date)
		if ok != want || ok != (order.Source != "") {
			t.Errorf("StandingOrderOn(%s) = %+v, %v, want %v", date, order, ok, want)
		}
	}
	if order, _ := payer.StandingOrderOn("2026-12-15"); !strings.HasSuffix(order.Source, "/doula_standing_order.htm") {
		t.Errorf("the order in effect now cites %s, not the order itself", order.Source)
	}
	if _, ok := mustPayer(t, "medicaid-az").StandingOrderOn("2026-12-15"); ok {
		t.Error("a payer that records no standing order has one")
	}
}

func TestNewYorkSaysWhatAWrittenRecommendationHoldsAndItsPlansAskForTheSame(t *testing.T) {
	want := newYork(t).WrittenRecommendation
	if want == nil || len(want.Holds) != 6 || !strings.HasSuffix(want.Source, "/Doula_Policy_Guidelines.pdf") {
		t.Fatalf("written recommendation = %+v", want)
	}
	for _, plan := range payerrates.Must().Payers {
		if plan.Kind == payerrates.KindManagedCare && plan.Jurisdiction == "NY" && plan.WrittenRecommendation != want {
			t.Errorf("%s asks for %+v", plan.ID, plan.WrittenRecommendation)
		}
	}
}

func TestAStandingOrderIsReadAgainBeforeItEndsAndWhenItHas(t *testing.T) {
	today := time.Now().UTC().Format(time.DateOnly)
	for _, problem := range payerrates.Must().OrdersToRead(today) {
		t.Error(problem)
	}

	for _, c := range []struct {
		name, today, checked string
		want                 bool
	}{
		{"far from its end", "2027-04-24", "2026-12-23", false},
		{"45 days before its end", "2027-04-25", "2026-12-23", true},
		{"read since then", "2027-05-20", "2027-04-25", false},
		{"14 days before its end", "2027-05-26", "2027-05-25", true},
		{"read in the last 14 days", lastOrderDay, "2027-05-26", false},
		{"ended", dayAfterOrder, lastOrderDay, true},
		{"read since it ended", "2027-09-01", dayAfterOrder, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			file, err := payerrates.Parse([]byte(strings.Replace(
				withFact(`"standingOrders":[{"from":"2025-06-10","to":"2026-06-09","source":"https://s.example"},{"from":"2026-06-10","to":"2027-06-09","source":"https://s.example"}],`+aWrittenOne),
				`"checked":"2026-12-15"`, `"checked":"`+c.checked+`"`, 1)))
			if err != nil {
				t.Fatal(err)
			}
			got := file.OrdersToRead(c.today)
			if (len(got) == 1) != c.want {
				t.Fatalf("OrdersToRead(%s) = %v, want one = %v", c.today, got, c.want)
			}
			if c.want && !strings.Contains(got[0], "https://s.example") {
				t.Errorf("%q does not name the page to read", got[0])
			}
		})
	}
}

func TestNewYorkListsTheServicesItDoesNotCover(t *testing.T) {
	covered := strings.Join(newYork(t).NotCovered, "|")

	for _, want := range []string{"Group doula services or group classes", "Childcare", "Placenta encapsulation", "Birthing ceremonies"} {
		if !strings.Contains(covered, want) {
			t.Errorf("NotCovered lacks %q", want)
		}
	}
}

func TestAsksConsentAt_IsForAPlaceTheRuleNamesAndNotForAPlan(t *testing.T) {
	payer := newYork(t)
	for code, want := range map[string]bool{"02": true, "10": true, "12": false, "99": false} {
		if got := payer.AsksConsentAt(code); got != want {
			t.Errorf("AsksConsentAt(%s) = %v, want %v", code, got, want)
		}
	}
	for _, plan := range payerrates.Must().Payers {
		if plan.Kind == payerrates.KindManagedCare && plan.AsksConsentAt("10") {
			t.Errorf("%s asks for consent to telehealth, which its own manual has to say", plan.ID)
		}
	}
}

func TestAdjustmentTableExplainsTheCommonT1032AndT1033Codes(t *testing.T) {
	file := payerrates.Must()

	for _, code := range []string{"29", "16", "18", "24", "119", "151", "B7", "4", "11"} {
		adjustment, ok := file.Adjustment(payerrates.CARC, code)
		if !ok || adjustment.Plain == "" {
			t.Errorf("no plain words for CARC %s", code)
		}
	}
	for _, code := range []string{"MA130", "N290", "N362"} {
		if _, ok := file.Adjustment(payerrates.RARC, code); !ok {
			t.Errorf("no plain words for RARC %s", code)
		}
	}
	if _, ok := file.Adjustment(payerrates.RARC, "29"); ok {
		t.Error("a CARC code answered as a RARC")
	}
	if _, ok := file.Adjustment(payerrates.CARC, "99999"); ok {
		t.Error("an unknown code was found")
	}
}

func TestParseRefusesClaimsFactsThatAreWrong(t *testing.T) {
	cases := map[string]string{
		"a Managed Care plan following no program":             plan(`"program":"prog"`, `"program":""`),
		"a Managed Care plan following a missing payer":        plan(`"program":"prog"`, `"program":"nope"`),
		"a Managed Care plan following a plan":                 `{"payers":[` + program() + `,` + planPayer("q", "prog") + `,` + planPayer("r", "q") + `]}`,
		"a Managed Care plan with a status that names a rate":  plan(`"status":"rate-not-published"`, `"status":"fee-schedule"`),
		"a Managed Care plan with no jurisdiction":             plan(`"jurisdiction":"NY"`, `"jurisdiction":""`),
		"a plan service the program lacks":                     plan(`"id":"s"`, `"id":"x"`),
		"a plan service with other codes":                      plan(`"codes":["T1"]`, `"codes":["T9"]`),
		"a plan service with other limits":                     plan(`"limits":[]`, `"limits":[{"kind":"count","max":3,"per":"year"}]`),
		"a Medicaid payer that follows a program":              withFact(`"program":"prog"`),
		"a plan that states what it takes from its program":    plan(`"pools":[]`, `"pools":[],"notCovered":["x"]`),
		"a limit of an unknown kind":                           withLimit(`{"kind":"vibes","max":1,"per":"year"}`),
		"a count limit with no max":                            withLimit(`{"kind":"count","per":"year"}`),
		"a minimum with no minutes":                            withLimit(`{"kind":"minimum-minutes"}`),
		"a fact sourced from a page the payer does not list":   withFact(standingOrders(`"from":"2024-06-10","to":"2025-06-09","source":"https://elsewhere.example"`)),
		"a billing provider rule with no rule":                 withFact(`"billingProvider":{"source":"https://s.example"}`),
		"a billing provider rule from an unlisted page":        withFact(`"billingProvider":{"groupAffiliation":true,"source":"https://elsewhere.example"}`),
		"a statement rule from an unlisted page":               withFact(`"certificationStatement":{"name":"N","asks":"A","years":1,"source":"https://elsewhere.example"}`),
		"a part of the statement rule from an unlisted page":   withFact(`"certificationStatement":{"name":"N","asks":"A","years":1,"source":"https://s.example","group":{"source":"https://elsewhere.example"}}`),
		"a standing order dated badly":                         withFact(standingOrders(`"from":"June","to":"2025-06-09","source":"https://s.example"`)),
		"consent to telehealth at a place the file lacks":      withFact(`"telehealthConsent":{"places":["video_home"],"tell":["a"],"by":"first-visit","minors":"alone","source":"https://s.example"}`),
		"a standing order with no last day":                    withFact(standingOrders(`"from":"2024-06-10","source":"https://s.example"`)),
		"a standing order that ends before it starts":          withFact(standingOrders(`"from":"2024-06-10","to":"2024-06-09","source":"https://s.example"`)),
		"a standing order with nothing it stands in for":       withFact(`"standingOrders":[{"from":"2024-06-10","to":"2025-06-09","source":"https://s.example"}]`),
		"a written recommendation with nothing on it":          withFact(strings.Replace(standingOrders(`"from":"2024-06-10","to":"2025-06-09","source":"https://s.example"`), `["a"]`, `[]`, 1)),
		"a plan with a written recommendation rule of its own": plan(`"pools":[]`, `"pools":[],`+aWrittenOne),
		"two standing orders in effect together": withFact(standingOrders(`"from":"2024-06-10","to":"2025-06-09","source":"https://s.example"`,
			`"from":"2025-06-09","to":"2026-06-08","source":"https://s.example"`)),
		"a retention counted from nothing":                withFact(`"retention":{"years":6,"from":[]}`),
		"a retention counted from an unknown day":         withFact(`"retention":{"years":6,"from":[{"event":"whenever","source":"https://s.example"}]}`),
		"a retention start from a page the payer omits":   withFact(`"retention":{"years":6,"from":[{"event":"billed","source":"https://elsewhere.example"}]}`),
		"a retention of no years":                         withFact(`"retention":{"years":0,"from":[{"event":"payment","source":"https://s.example"}]}`),
		"a rule for a denied claim that is neither way":   withFact(`"afterDenial":{"send":"fax","source":"https://s.example"}`),
		"a rule for a denied claim from an unlisted page": withFact(`"afterDenial":{"send":"original","source":"https://elsewhere.example"}`),
		"a rule for a wrong doula from an unlisted page":  withFact(`"withdrawToChangeDoula":{"source":"https://elsewhere.example"}`),
		"a minor's records from an unlisted page":         withFact(`"retention":{"years":6,"from":[{"event":"service","source":"https://s.example"}],"minor":{"yearsFromMajority":6,"source":"https://elsewhere.example"}}`),
		"a minor's records kept for no years":             withFact(`"retention":{"years":6,"from":[{"event":"service","source":"https://s.example"}],"minor":{"yearsFromMajority":0,"source":"https://s.example"}}`),
		"two correction windows":                          withFact(`"filing":{"correctionDays":60,"correctionServiceDays":220,"source":"https://s.example"}`),
		"a correction window from an unlisted page":       withFact(`"filing":{"correctionDays":60,"correctionSource":"https://elsewhere.example","source":"https://s.example"}`),
		"a source for a correction window not stated":     withFact(`"filing":{"timelyDays":60,"correctionSource":"https://s.example","source":"https://s.example"}`),
		"a contract over a state's own window":            withFact(`"filing":{"timelyDays":60,"contract":"first","source":"https://s.example"}`),
		"a filing window of no days":                      withFact(`"filing":{"timelyDays":0,"correctionDays":0,"correctionTries":0,"finalMonths":0,"source":"https://s.example"}`),
		"a payer's limit no higher than ours":             withFact(`"filing":{"correctionTries":2,"triesCount":"every-resend","payerAccepts":{"corrections":2,"source":"https://s.example"},"source":"https://s.example"}`),
		"a payer's limit from an unlisted page":           withFact(`"filing":{"correctionTries":2,"triesCount":"every-resend","payerAccepts":{"corrections":4,"source":"https://elsewhere.example"},"source":"https://s.example"}`),
		"late claims with no reason":                      withFact(`"lateClaims":{"timelinessCode":"29","recordsYears":6,"source":"https://s.example","reasons":[]}`),
		"a delay reason with no words":                    withFact(lateReason(`"code":"8","send":"electronic","fits":["first"],"show":"S","dateLabel":"D","days":30`)),
		"a delay reason for an unknown sending":           withFact(lateReason(`"code":"8","label":"L","send":"electronic","fits":["second"],"show":"S","dateLabel":"D","days":30`)),
		"a delay reason sent an unknown way":              withFact(lateReason(`"code":"8","label":"L","send":"fax","fits":["first"],"show":"S","dateLabel":"D","days":30`)),
		"a paper delay reason with no form or address":    withFact(lateReason(`"code":"2","label":"L","send":"paper","fits":["first"],"show":"S","dateLabel":"D","days":30`)),
		"an electronic delay reason with no days":         withFact(lateReason(`"code":"8","label":"L","send":"electronic","fits":["first"],"show":"S","dateLabel":"D"`)),
		"a delay reason that counts from nothing":         withFact(lateReason(`"code":"8","label":"L","send":"electronic","fits":["first"],"show":"S","days":30`)),
		"a review cause with no date":                     withFact(`"lateReview":{"name":"R","for":"F","needs":"N","days":60,"sendTo":["A"],"askBy":["fax"],"form":"F","formUrl":"https://s.example/f","paperDenial":"D","sendDays":60,"causes":[{"code":"c","label":"L","dateLabel":""}],"source":"https://s.example"}`),
		"a review with no address":                        withFact(`"lateReview":{"name":"R","for":"F","needs":"N","days":60,"sendTo":[],"askBy":["fax"],"form":"F","formUrl":"https://s.example/f","paperDenial":"D","sendDays":60,"causes":[{"code":"c","label":"L","dateLabel":"D"}],"source":"https://s.example"}`),
		"a clearinghouse with no claims id":               withFact(`"clearinghouse":{"eligibility":"X","claims":"","source":"https://s.example"}`),
		"a transaction support Stedi does not use":        withFact(`"clearinghouse":{"eligibility":"X","claims":"X","source":"https://s.example","transactionSupport":{"claimStatus":"MAYBE"}}`),
		"a claims id at a payer that takes no claims":     withFact(`"clearinghouse":{"eligibility":"X","claims":"X","source":"https://s.example","transactionSupport":{"professionalClaimSubmission":"NOT_SUPPORTED"}}`),
		"a region rule naming a region the payer lacks":   withFact(`"regionRule":{"default":"all","areas":[{"region":"mars","places":["12345"]}],"source":"https://s.example"}`),
		"a region rule listing a place that is not a ZIP": withFact(`"regionRule":{"default":"all","areas":[{"region":"all","places":["Kings"]}],"source":"https://s.example"}`),
		"a region rule area citing an unlisted source":    withFact(`"regionRule":{"default":"all","areas":[{"region":"all","places":["12345"],"source":"https://other.example"}],"source":"https://s.example"}`),
		"a region rule with a default the payer lacks":    withFact(`"regionRule":{"default":"mars","areas":[],"source":"https://s.example"}`),
		"an unmodeled limit with no source":               withFact(`"unmodeled":[{"text":"t","because":"b","source":""}]`),
		"a place twice":                                   withFact(`"placesOfService":[{"visit":"home","code":"12","source":"https://s.example"},{"visit":"home","code":"11","source":"https://s.example"}]`),
		"a place with no two-digit code":                  withFact(`"placesOfService":[{"visit":"home","code":"home","source":"https://s.example"}]`),
		"a place from an unlisted page":                   withFact(`"placesOfService":[{"visit":"home","code":"12","source":"https://elsewhere.example"}]`),
		"a place with a modifier that is not one":         withFact(`"placesOfService":[{"visit":"video","code":"10","modifiers":["video"],"source":"https://s.example"}]`),
		"a place refused for a service the payer lacks":   withFact(`"placesOfService":[{"visit":"video","code":"10","notFor":["birth"],"because":"b","source":"https://s.example"}]`),
		"a place with an exception to nothing refused":    withFact(`"placesOfService":[{"visit":"video","code":"10","unless":[{"id":"illness","label":"Illness"}],"source":"https://s.example"}]`),
		"a place with an exception that has no label":     withFact(`"placesOfService":[{"visit":"video","code":"10","notFor":["visit"],"because":"b","unless":[{"id":"illness"}],"source":"https://s.example"}]`),
		"a place with a reason and nothing refused":       withFact(`"placesOfService":[{"visit":"video","code":"10","because":"b","source":"https://s.example"}]`),
		"an adjustment twice":                             `{"payers":[],"adjustments":[{"kind":"carc","code":"1","plain":"a"},{"kind":"carc","code":"1","plain":"b"}]}`,
		"an adjustment with no words":                     `{"payers":[],"adjustments":[{"kind":"carc","code":"1","plain":""}]}`,
		"an adjustment of an unknown kind":                `{"payers":[],"adjustments":[{"kind":"xyz","code":"1","plain":"a"}]}`,
		"an adjustment source read on no date":            `{"payers":[],"adjustmentSources":[{"url":"u","title":"t","checked":"never"}]}`,
	}
	for name, data := range cases {
		if _, err := payerrates.Parse([]byte(data)); err == nil {
			t.Errorf("%s: Parse accepted it", name)
		}
	}
}

func TestParse_TakesOnlyARuleTheCodeFollows(t *testing.T) {
	const (
		s         = `"source":"https://s.example"}`
		attested  = `"birthAttestation":{` + s
		first     = `"billedFirst":{` + s
		diagnoses = `"diagnoses":{"pregnancy":"Z32.2","postpartum":"Z39.2",` + s
		statement = `"certificationStatement":{"name":"N","asks":"A","years":1,` + s
		consent   = `"placesOfService":[{"visit":"video_home","code":"10",` + s + `],"telehealthConsent":{"places":["video_home"],"tell":["a"],"by":"first-visit","minors":"alone",` + s
		filing    = `"filing":{"correctionTries":2,"triesCount":"every-resend",` + s
		review    = `"lateReview":{"name":"R","for":"F","needs":"N","days":60,"sendTo":["A"],"askBy":["mail"],"form":"F","formUrl":"https://s.example/f","paperDenial":"D","sendDays":60,"causes":[{"code":"c","label":"L","dateLabel":"D"}],` + s
	)
	written := standingOrders(`"from":"2024-06-10","to":"2025-06-09","source":"https://s.example"`)
	elsewhere := [2]string{"https://s.example", "https://elsewhere.example"}
	for name, c := range map[string]struct {
		fact    string
		refused [][2]string
	}{
		"birthAttestation":       {attested, [][2]string{elsewhere}},
		"billedFirst":            {first, [][2]string{elsewhere}},
		"diagnoses":              {diagnoses, [][2]string{elsewhere, {"Z32.2", "prenatal"}, {"Z39.2", ""}}},
		"certificationStatement": {statement, [][2]string{{`"years":1`, `"years":2`}, {`"name":"N"`, `"name":""`}, {`"asks":"A"`, `"asks":""`}}},
		"telehealthConsent":      {consent, [][2]string{{`"by":"first-visit"`, `"by":"each-visit"`}, {`"minors":"alone"`, `"minors":"with-parent"`}}},
		"filing":                 {filing, [][2]string{{`"triesCount":"every-resend",`, ""}, {"every-resend", "denials"}, {`"correctionTries":2`, `"timelyDays":90`}}},
		"lateReview":             {review, [][2]string{{`"askBy":["mail"]`, `"askBy":[]`}, {`"askBy":["mail"]`, `"askBy":["mail","portal"]`}}},
		"writtenRecommendation":  {written, [][2]string{{`"signedBy":"first-visit"`, `"signedBy":"birth"`}, {`"daysAfter":365`, `"daysAfter":0`}}},
	} {
		if _, err := payerrates.Parse([]byte(withFact(c.fact))); err != nil {
			t.Errorf("%s: %v", name, err)
		}
		for _, change := range c.refused {
			_, err := payerrates.Parse([]byte(withFact(strings.Replace(c.fact, change[0], change[1], 1))))
			if err == nil || !strings.Contains(err.Error(), name) {
				t.Errorf("%s with %q for %q: err = %v, want one about it", name, change[1], change[0], err)
			}
		}
	}
}

func TestParse_TakesOnePayerThatAsksForAStatement(t *testing.T) {
	one := strings.TrimSuffix(strings.TrimPrefix(withFact(`"certificationStatement":{"name":"N","asks":"A","years":1,"source":"https://s.example"}`), `{"payers":[`), `]}`)
	two := strings.Replace(one, `"id":"a"`, `"id":"b"`, 1)
	if _, err := payerrates.Parse([]byte(`{"payers":[` + one + `,` + two + `]}`)); err == nil || !strings.Contains(err.Error(), "a and b each ask") {
		t.Errorf("err = %v, want both payers named", err)
	}
}

func TestAPlanTakesTheProgramsRulesForALine(t *testing.T) {
	program, fidelis := newYork(t), mustPayer(t, "mmc-ny-fidelis")
	if fidelis.BirthAttestation == nil || fidelis.BilledFirst == nil || fidelis.Diagnoses == nil {
		t.Fatalf("the plan has %v, %v and %v, want the program's", fidelis.BirthAttestation, fidelis.BilledFirst, fidelis.Diagnoses)
	}
	if got := program.Diagnoses.For(false) + " " + program.Diagnoses.For(true); got != "Z32.2 Z32.3" || strings.Join(fidelis.Diagnoses.Codes(), " ") != got {
		t.Errorf("diagnoses = %s, and the plan's %v", got, fidelis.Diagnoses.Codes())
	}
	if newJersey := mustPayer(t, "medicaid-nj"); newJersey.BirthAttestation != nil || newJersey.BilledFirst != nil || newJersey.Diagnoses != nil || newJersey.CertificationStatement != nil {
		t.Errorf("New Jersey has a rule only New York states: %+v", newJersey)
	}
}

func TestAPlanTakesTheProgramsPlacesUnlessItStatesItsOwn(t *testing.T) {
	program := newYork(t)
	place, ok := program.PlaceFor("video_away")
	if !ok || place.Code != "02" || len(place.Modifiers) != 1 || place.Modifiers[0] != "95" || place.Source == "" {
		t.Errorf("New York takes a Visit by video, away from home, as %+v", place)
	}
	if got := strings.Join(program.PlaceCodes(), " "); got != "02 10 11 12 21 22 25 99" {
		t.Errorf("PlaceCodes = %s, want each code once, in order", got)
	}
	if len(mustPayer(t, "mmc-ny-fidelis").PlacesOfService) != len(program.PlacesOfService) {
		t.Error("a plan does not follow the program's places of service")
	}
	if _, ok := program.PlaceFor("the moon"); ok {
		t.Error("a place no Visit has was found")
	}
	own := `"pools":[],"claimSources":[{"url":"https://p.example","title":"t","checked":"2026-12-22"}],"placesOfService":[{"visit":"video_away","code":"02","modifiers":["GT"],"source":"https://p.example"}]`
	file, err := payerrates.Parse([]byte(plan(`"pools":[]`, own)))
	if err != nil {
		t.Fatal(err)
	}
	p, _ := file.Payer("p")
	if got, _ := p.PlaceFor("video_away"); len(got.Modifiers) != 1 || got.Modifiers[0] != "GT" {
		t.Errorf("a plan's own rule was replaced: %+v", got)
	}
}

func TestParseAcceptsAFactThatNamesASourceTheFileLists(t *testing.T) {
	data := withFact(standingOrders(`"from":"2024-06-10","to":"2025-06-09","source":"https://s.example"`))

	if _, err := payerrates.Parse([]byte(data)); err != nil {
		t.Errorf("Parse = %v", err)
	}
	if _, err := payerrates.Parse([]byte(plan(`"id":"p"`, `"id":"p"`))); err != nil {
		t.Errorf("Parse of a sound plan = %v", err)
	}
}

const aWrittenOne = `"writtenRecommendation":{"holds":["a"],"signedBy":"first-visit","daysAfter":365,"source":"https://s.example"}`

const sourceList = `"claimSources":[{"url":"https://s.example","title":"t","checked":"2026-12-15"}]`

func program() string {
	return `{"id":"prog","name":"n","kind":"medicaid","jurisdiction":"NY","status":"fee-schedule","regions":["all"],"services":[` +
		`{"id":"s","codes":["T1"],"modifiers":[],"unit":"visit","limits":[],"rates":[{"region":"all","cents":1,"effectiveFrom":"2026-01-01"}]}],` +
		`"pools":[],` + sourceList + `,"checkedOn":"2026-12-15","recheckBy":"2027-12-15"}`
}

func planPayer(id, follows string) string {
	return `{"id":"` + id + `","name":"n","kind":"managed-care","jurisdiction":"NY","program":"` + follows + `","status":"rate-not-published","regions":["all"],` +
		`"services":[{"id":"s","codes":["T1"],"modifiers":[],"unit":"visit","limits":[],"rates":[]}],"pools":[],"sources":[],"checkedOn":"2026-12-15","recheckBy":"2027-12-15"}`
}

func plan(old, replacement string) string {
	return `{"payers":[` + program() + `,` + strings.Replace(planPayer("p", "prog"), old, replacement, 1) + `]}`
}

func standingOrders(orders ...string) string {
	return `"standingOrders":[{` + strings.Join(orders, `},{`) + `}],` + aWrittenOne
}

func withFact(fact string) string {
	return `{"payers":[{"id":"a","name":"n","kind":"medicaid","jurisdiction":"NY","status":"fee-schedule","regions":["all"],"services":[],"pools":[],` +
		sourceList + `,` + fact + `,"checkedOn":"2026-12-15","recheckBy":"2027-12-15"}]}`
}

func withLimit(limit string) string {
	return `{"payers":[` + payer(`{"id":"s","codes":["T1"],"modifiers":[],"unit":"visit","limits":[`+limit+`],"rates":[]}`) + `]}`
}

func TestNewYorksReviewTakesTwoCausesWithinSixtyDays(t *testing.T) {
	review := newYork(t).LateReview
	for _, code := range []string{"state_error", "court_order"} {
		if cause, ok := review.Cause(code); !ok || cause.Label == "" || cause.DateLabel == "" {
			t.Errorf("cause %q = %+v", code, cause)
		}
	}
	if _, ok := review.Cause("weather"); ok {
		t.Error("a cause the review does not take is offered")
	}
	if by, ok := review.SendBy("2029-01-10"); !ok || by != "2029-03-11" {
		t.Errorf("send by = %q, want 60 days on", by)
	}
	if _, ok := mustPayer(t, "mmc-ny-fidelis").LateReview.Cause("court_order"); ok {
		t.Error("a plan has the state's review")
	}
}

func TestLifts_AnExceptionThePlaceNames(t *testing.T) {
	payer := newYork(t)
	for visitPlace, want := range map[string]bool{"video_home": true, "video_away": true, "hospital": false} {
		place, ok := payer.PlaceFor(visitPlace)
		if !ok {
			t.Fatalf("no place for %s", visitPlace)
		}
		if e, ok := place.Lifts("precipitous_birth"); ok != want || (ok && e.Label != "Precipitous birth") {
			t.Errorf("%s lifts = %v, %v, want %v", visitPlace, e, ok, want)
		}
	}
	if got := payer.ExceptionLabel("illness"); got != "Illness" {
		t.Errorf("label = %q", got)
	}
	if got := payer.ExceptionLabel("snow"); got != "snow" {
		t.Errorf("label of an exception no longer in the file = %q, want its id", got)
	}
}

func TestAPlansPublishedDeadlinesAreItsOwn(t *testing.T) {
	type days struct {
		timely, afterNotice, afterCare int
		contract                       payerrates.ContractWindow
	}
	want := map[string]days{
		"mmc-ny-healthplus":   {timely: 90, afterNotice: 60, contract: payerrates.ContractFirst},
		fidelis:               {timely: 90, afterNotice: 60, contract: payerrates.ContractFirst},
		healthfirst:           {timely: 180, afterCare: 180, contract: payerrates.ContractWithin},
		"mmc-ny-highmark-wny": {timely: 120, afterNotice: 90, contract: payerrates.ContractFirst},
		hip:                   {timely: 120, afterCare: 220, contract: payerrates.ContractFirst},
		"mmc-ny-metroplus":    {timely: 90, contract: payerrates.ContractFirst},
		"mmc-ny-mvp":          {timely: 180, afterNotice: 180, contract: payerrates.ContractFirst},
	}
	for _, p := range payerrates.Must().Payers {
		if p.Kind != payerrates.KindManagedCare {
			continue
		}
		var got days
		if f := p.Filing; f != nil {
			got = days{f.TimelyDays, f.CorrectionDays, f.CorrectionServiceDays, f.Contract}
		}
		if got != want[p.ID] {
			t.Errorf("%s = %+v, want %+v", p.ID, got, want[p.ID])
		}
	}
	if by, ok := mustPayer(t, hip).Filing.CorrectBy("2027-03-01", "2027-01-10"); !ok || by != "2027-08-18" {
		t.Errorf("HIP's correction window ends %q, %v, want 220 days from the care", by, ok)
	}
}

func TestOnlyThePlansThatSaySoTakeADeniedClaimAsAReplacement(t *testing.T) {
	replaced := []string{hip, "mmc-ny-uhc-community", healthfirst, "mmc-ny-mvp"}
	for _, p := range payerrates.Must().Payers {
		if p.Kind != payerrates.KindManagedCare {
			continue
		}
		if has := p.AfterDenial != nil && p.AfterDenial.Send == payerrates.SendReplacement; has != slices.Contains(replaced, p.ID) {
			t.Errorf("%s after a denial = %+v", p.ID, p.AfterDenial)
		}
	}
}

func TestAMinorsRecordsAreKeptFromTheAgeOfMajority(t *testing.T) {
	const care, tenYears, endOfTheYear, sixteen = "2027-03-10", "2037-03-10", "2037-12-31", "2010-06-01"
	for name, c := range map[string]struct {
		payer, born, first, want string
	}{
		"16 at Healthfirst":                        {healthfirst, sixteen, care, "2038-12-31"},
		"13 at Fidelis Care":                       {fidelis, "2013-09-01", care, endOfTheYear},
		"13 at MetroPlusHealth":                    {"mmc-ny-metroplus", "2013-09-01", care, endOfTheYear},
		"16 at Fidelis Care, later from the care":  {fidelis, sixteen, care, tenYears},
		"18 on the day of care":                    {healthfirst, "2009-03-10", care, tenYears},
		"17 at the first Visit and 18 at the last": {healthfirst, "2009-03-10", "2027-03-01", endOfTheYear},
		"no date of birth":                         {healthfirst, "", care, tenYears},
		"16 at a plan that asks for no more":       {hip, sixteen, care, tenYears},
	} {
		days := payerrates.ClaimDays{FirstService: c.first, Service: care, BornOn: c.born}
		if got, ok := mustPayer(t, c.payer).Retention.Until(days); !ok || got != c.want {
			t.Errorf("%s: until %q, %v, want %s", name, got, ok, c.want)
		}
	}
}

func TestHealthfirstCountsFromTheLastVisit(t *testing.T) {
	days := payerrates.ClaimDays{FirstService: "2027-03-10", Service: "2027-03-10", LastVisit: "2027-11-02"}
	for id, want := range map[string]string{healthfirst: "2037-11-02", fidelis: "2037-03-10"} {
		if got, ok := mustPayer(t, id).Retention.Until(days); !ok || got != want {
			t.Errorf("%s: until %q, %v, want %s", id, got, ok, want)
		}
	}
}
