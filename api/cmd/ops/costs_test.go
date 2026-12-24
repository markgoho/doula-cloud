package main

import (
	"context"
	"encoding/json/v2"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/testdb"
)

const (
	october        = "2026-10"
	costsUnitPath  = "/api/costs/unit"
	costsLinesPath = "/api/costs/lines"
	exampleMail    = "Example Mail"
	fieldAmount    = "amountCents"
	fieldKind      = "kind"
	fieldMonth     = "month"
	fieldVendor    = "vendor"
	fieldNote      = "note"
)

type fakeSpend struct {
	cents      int64
	err        error
	start, end time.Time
}

func (f *fakeSpend) SpendCents(_ context.Context, start, end time.Time) (int64, error) {
	f.start, f.end = start, end
	return f.cents, f.err
}

type fakeFees struct {
	cents      int64
	err        error
	start, end time.Time
}

func (f *fakeFees) FeeCents(_ context.Context, start, end time.Time) (int64, error) {
	f.start, f.end = start, end
	return f.cents, f.err
}

type costsStack struct {
	*opsStack
	spend *fakeSpend
	fees  *fakeFees
}

func newCostsStack(t *testing.T, spend *fakeSpend) *costsStack {
	t.Helper()
	return newCostsStackWith(t, spend, &fakeFees{})
}

func newCostsStackWith(t *testing.T, spend *fakeSpend, fees *fakeFees) *costsStack {
	t.Helper()
	s := &costsStack{spend: spend, fees: fees}
	deps := Deps{FeedbackRepo: testFeedbackRepo}
	if spend != nil {
		deps.GCPSpend = spend
	}
	if fees != nil {
		deps.StripeFees = fees
	}
	s.opsStack = stackWith(t, deps)
	return s
}

func (s *opsStack) lot(practiceID, origin string, quantity, priceCents int, at time.Time) string {
	s.t.Helper()
	var id string
	var err error
	switch origin {
	case "purchase":
		err = s.db.Admin.QueryRowContext(s.t.Context(),
			`INSERT INTO credit_ledger (practice_id, origin, quantity, unit_price_cents, tax_cents, stripe_payment_intent_id, created_at)
			 VALUES ($1, 'purchase', $2, $3, 0, 'pi_' || gen_random_uuid(), $4) RETURNING id`, practiceID, quantity, priceCents, at).Scan(&id)
	case "founding_grant":
		err = s.db.Admin.QueryRowContext(s.t.Context(),
			`INSERT INTO credit_ledger (practice_id, origin, quantity, operator_act_id, created_at)
			 VALUES ($1, 'founding_grant', $2, $3, $4) RETURNING id`, practiceID, quantity, testdb.SeedOperatorAct(s.t, s.db, "Mark Goho"), at).Scan(&id)
	default:
		err = s.db.Admin.QueryRowContext(s.t.Context(),
			`INSERT INTO credit_ledger (practice_id, origin, quantity, created_at) VALUES ($1, $2, $3, $4) RETURNING id`,
			practiceID, origin, quantity, at).Scan(&id)
	}
	if err != nil {
		s.t.Fatalf("seed %s lot: %v", origin, err)
	}
	return id
}

func (s *opsStack) consumeFrom(practiceID, clientName, lotID string, at time.Time) {
	s.t.Helper()
	email := strings.ToLower(strings.Fields(clientName)[0]) + "@example.com"
	_, engagementID := testdb.SeedNamedEngagement(s.t, s.db, practiceID, clientName, email)
	s.exec(`INSERT INTO credit_ledger (practice_id, origin, quantity, consumed_engagement_id, consumed_at, drawn_lot_id, created_at)
	        VALUES ($1, 'consumption', -1, $2, $3, $4, $3)`, practiceID, engagementID, at, lotID)
}

// seedOctober spends three Credits in October (two from a $20 purchase, one
// from a signup bonus), one in September, and four more from a Practice for
// testing, and refunds a purchased Credit, which is not a spend.
func (s *costsStack) seedOctober() {
	s.t.Helper()
	practiceID := testdb.SeedPractice(s.t, s.db, "Rooted Birth Collective")
	s.signedUp(practiceID, nyTime(time.July, 20))
	bonus := s.lot(practiceID, "signup_bonus", 3, 0, nyTime(time.July, 20))
	bought := s.lot(practiceID, "purchase", 5, 2000, nyTime(time.August, 3))
	s.consumeFrom(practiceID, "Hannah Sorensen", bought, nyTime(time.October, 4))
	s.consumeFrom(practiceID, "Camille Boyd", bought, nyTime(time.October, 31))
	s.consumeFrom(practiceID, "Nadia Haddad", bonus, nyTime(time.October, 12))
	s.consumeFrom(practiceID, "Renata Alvarez", bought, nyTime(time.September, 30))
	s.exec(`INSERT INTO credit_ledger (practice_id, origin, quantity, unit_price_cents, tax_cents, stripe_refund_id, drawn_lot_id, refund_request_key, operator_act_id, created_at)
	        VALUES ($1, 'refund', -1, 2000, 0, 're_october', $2, 'key-october', $3, $4)`,
		practiceID, bought, testdb.SeedOperatorAct(s.t, s.db, "Mark Goho"), nyTime(time.October, 15))

	testing := testdb.SeedPractice(s.t, s.db, "Proof Practice")
	s.exec(`UPDATE practices SET for_testing = true WHERE id = $1`, testing)
	s.signedUp(testing, nyTime(time.July, 20))
	proofLot := s.lot(testing, "purchase", 4, 2000, nyTime(time.August, 3))
	for _, name := range []string{"Ana Lopez", "Bea Cruz", "Cy Dunn", "Di Ellis"} {
		s.consumeFrom(testing, name, proofLot, nyTime(time.October, 9))
	}
}

func (s *costsStack) unitCost(query, cookie string) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.list(costsUnitPath+query, cookie)
}

func (s *costsStack) readUnitCost(query string) opsapi.UnitCostRead {
	s.t.Helper()
	w := s.unitCost(query, s.signedInCookie())
	if w.Code != http.StatusOK {
		s.t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	var read opsapi.UnitCostRead
	if err := json.Unmarshal(w.Body.Bytes(), &read); err != nil {
		s.t.Fatalf("decode %s: %v", w.Body, err)
	}
	return read
}

func (s *costsStack) enterLine(body map[string]any, key string) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.postKeyed(costsLinesPath, s.steppedUpCookie(), key, body)
}

func lineBody(month, vendor, kind string, cents int64) map[string]any {
	return map[string]any{fieldMonth: month, fieldVendor: vendor, fieldKind: kind, fieldAmount: cents, fieldNote: "Invoice 41"}
}

func lineOf(t *testing.T, read opsapi.UnitCostRead, vendor string) opsapi.CostLine {
	t.Helper()
	for _, l := range read.Lines {
		if l.Vendor == vendor {
			return l
		}
	}
	t.Fatalf("no line for %q in %+v", vendor, read.Lines)
	return opsapi.CostLine{}
}

func want64(t *testing.T, name string, got *int64, want int64) {
	t.Helper()
	if got == nil || *got != want {
		t.Errorf("%s = %v, want %d", name, got, want)
	}
}

func TestUnitCost_DividesTheMonthsPlatformAndOverheadLinesByTheCreditsSpent(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{cents: 3000})
	s.seedOctober()
	s.enterLine(lineBody(october, exampleMail, "platform", 1500), "key-mail")
	s.enterLine(lineBody(october, "Example Registrar", "overhead", 600), "key-registrar")

	read := s.readUnitCost("")

	if read.Month != october {
		t.Errorf("month = %s, want %s", read.Month, october)
	}
	if read.Engagements.CreditsSpent != 3 || read.Engagements.Granted != 1 {
		t.Errorf("engagements = %+v, want 3 spent and 1 granted", read.Engagements)
	}
	if read.RevenueCents != 4000 {
		t.Errorf("revenue = %d, want 4000, the two purchased Credits and a bonus at $0", read.RevenueCents)
	}
	if read.Totals.PlatformCents != 4628 || read.Totals.OverheadCents != 600 || !read.Totals.PlatformComplete {
		t.Errorf("totals = %+v, want 4628 Platform (4500 and 128 of Stripe fee on two purchased Credits), 600 Overhead, complete", read.Totals)
	}
	want64(t, "revenue per Engagement", read.PerEngagement.RevenueCents, 1333)
	want64(t, "Platform per Engagement", read.PerEngagement.PlatformCents, 1543)
	want64(t, "Overhead per Engagement", read.PerEngagement.OverheadCents, 200)

	gcp := lineOf(t, read, "GCP")
	if gcp.Source != "measured" || gcp.Kind != "platform" {
		t.Errorf("GCP line = %+v, want a measured Platform line", gcp)
	}
	want64(t, "GCP", gcp.AmountCents, 3000)
	mail := lineOf(t, read, exampleMail)
	if mail.Source != "entered" || mail.EnteredBy == nil || *mail.EnteredBy != opName || mail.Note != "Invoice 41" {
		t.Errorf("entered line = %+v, want an entered line by %s with its note", mail, opName)
	}
	if !s.spend.start.Equal(time.Date(2026, 10, 1, 0, 0, 0, 0, newYork)) || !s.spend.end.Equal(time.Date(2026, 11, 1, 0, 0, 0, 0, newYork)) {
		t.Errorf("GCP asked for %s to %s, want October in New York time", s.spend.start, s.spend.end)
	}
}

func TestUnitCost_CountsTheSameCreditsSpentAsTheMonthlyCreditsRead(t *testing.T) {
	monthly := newMonthlyStack(t)
	s := &costsStack{opsStack: monthly.opsStack}

	spent := decodeMonthly(t, monthly.monthly("?month="+september, monthly.signedInCookie())).Totals[fieldSpent]
	read := s.readUnitCost("?month=" + september)

	if read.Engagements.CreditsSpent != spent {
		t.Errorf("Credits spent = %d, want the monthly read's %d", read.Engagements.CreditsSpent, spent)
	}
	if read.Engagements.Granted != spent {
		t.Errorf("granted = %d, want %d, every one drew the signup bonus", read.Engagements.Granted, spent)
	}
}

func TestUnitCost_ReadsNotConnectedWhenThereIsNoSourceAndTheRestStands(t *testing.T) {
	s := newCostsStack(t, nil)
	s.seedOctober()

	read := s.readUnitCost("?month=" + october)

	gcp := lineOf(t, read, "GCP")
	if gcp.AmountCents != nil {
		t.Errorf("GCP amount = %d, want none while not connected", *gcp.AmountCents)
	}
	if read.Totals.PlatformComplete {
		t.Error("Platform total is complete without GCP")
	}
	if read.Engagements.CreditsSpent != 3 {
		t.Errorf("Credits spent = %d, want 3 with GCP not connected", read.Engagements.CreditsSpent)
	}
}

func TestUnitCost_ReadsNotConnectedWhenTheBillingExportFails(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{err: errors.New("billing export query: 403")})
	s.seedOctober()

	read := s.readUnitCost("")

	if lineOf(t, read, "GCP").AmountCents != nil || read.Totals.PlatformComplete {
		t.Errorf("a failing export read as connected: %+v", read.Lines)
	}
	if read.Engagements.CreditsSpent != 3 {
		t.Errorf("Credits spent = %d, want 3 with the export failing", read.Engagements.CreditsSpent)
	}
}

func TestUnitCost_ShowsNoPerEngagementFigureWhenNoCreditWasSpent(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{cents: 3000})
	s.enterLine(lineBody(october, exampleMail, "overhead", 800), "key-mail")

	read := s.readUnitCost("")

	if read.Engagements.CreditsSpent != 0 || read.PerEngagement.RevenueCents != nil || read.PerEngagement.PlatformCents != nil || read.PerEngagement.OverheadCents != nil {
		t.Errorf("read = %+v, want no per-Engagement figure", read)
	}
	if read.Totals.PlatformCents != 3000 || read.Totals.OverheadCents != 800 {
		t.Errorf("totals = %+v, want the totals still shown", read.Totals)
	}
}

func TestUnitCost_RefusesTheCurrentMonthAFutureMonthAndGarbage(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{})
	cookie := s.signedInCookie()

	for _, month := range []string{"2026-11", "2027-03", "last-month", "2026-13"} {
		w := s.unitCost("?month="+month, cookie)
		if w.Code != http.StatusBadRequest {
			t.Errorf("month %s: status = %d, want 400; body %s", month, w.Code, w.Body)
		}
	}
	if s.spend.start != (time.Time{}) {
		t.Error("a refused month still asked the billing export")
	}
}

func TestPerCredit_RoundsToTheNearestCentAndIsNothingWithNoCredits(t *testing.T) {
	cases := []struct {
		total   int64
		credits int
		want    int64
	}{{4000, 3, 1333}, {5000, 3, 1667}, {-4000, 3, -1333}, {-5000, 3, -1667}, {0, 4, 0}}
	for _, c := range cases {
		got := perCredit(c.total, c.credits)
		if got == nil || *got != c.want {
			t.Errorf("perCredit(%d, %d) = %v, want %d", c.total, c.credits, got, c.want)
		}
	}
	if got := perCredit(4000, 0); got != nil {
		t.Errorf("perCredit(4000, 0) = %d, want none", *got)
	}
}

func TestUnitCost_NeedsASession(t *testing.T) {
	s := newCostsStack(t, nil)

	if w := s.unitCost("", ""); w.Code != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401", w.Code)
	}
}

func TestCostLine_RecordsTheLineAndWhoEnteredIt(t *testing.T) {
	s := newCostsStack(t, nil)
	cookie := s.steppedUpCookie()
	steppedUp := s.now
	s.now = s.now.Add(time.Minute)

	w := s.postKeyed(costsLinesPath, cookie, "key-1", lineBody(october, " "+exampleMail+" ", "platform", 1500))

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", w.Code, w.Body)
	}
	want := `{"month":"2026-10","vendor":"Example Mail","kind":"platform","source":"entered","amountCents":1500,"note":"Invoice 41","enteredBy":"Mark Goho","enteredAt":"2026-11-02T09:01:00Z"}`
	if compactJSON(t, w.Body.String()) != compactJSON(t, want) {
		t.Errorf("body = %s\nwant %s", w.Body, want)
	}
	act := s.requireAct("cost_line_recorded", wantAct{steppedUp: steppedUp, at: s.now,
		details: `{"kind": "platform", "month": "2026-10", "vendor": "Example Mail", "requestKey": "key-1", "amountCents": 1500}`})
	if n := s.count(`SELECT count(*) FROM operator_cost_lines WHERE operator_act_id = $1 AND month = '2026-10-01' AND amount_cents = 1500`, act.ID); n != 1 {
		t.Errorf("cost lines keyed to the act = %d, want 1", n)
	}
	if s.stepUpAt(cookie) != nil {
		t.Error("the step-up is not spent")
	}
}

func TestCostLine_NeedsAFreshCode(t *testing.T) {
	s := newCostsStack(t, nil)

	w := s.postKeyed(costsLinesPath, s.signedInCookie(), "key-1", lineBody(october, exampleMail, "platform", 1))

	if w.Code != http.StatusForbidden {
		t.Errorf("status = %d, want 403", w.Code)
	}
	if n := s.count(`SELECT count(*) FROM operator_cost_lines`); n != 0 {
		t.Errorf("cost lines = %d, want none", n)
	}
}

func TestCostLine_TheLatestEnteringOfAVendorIsTheFigureAndTheEarlierOneStaysOnRecord(t *testing.T) {
	s := newCostsStack(t, nil)
	s.enterLine(lineBody(october, exampleMail, "platform", 1500), "key-1")
	s.now = s.now.Add(time.Hour)
	s.enterLine(lineBody(october, "EXAMPLE MAIL", "overhead", 900), "key-2")
	s.enterLine(lineBody("2026-09", exampleMail, "platform", 7), "key-3")

	read := s.readUnitCost("?month=" + october)

	var mail []opsapi.CostLine
	for _, l := range read.Lines {
		if strings.EqualFold(l.Vendor, exampleMail) {
			mail = append(mail, l)
		}
	}
	if len(mail) != 1 || mail[0].Vendor != "EXAMPLE MAIL" || mail[0].Kind != "overhead" {
		t.Fatalf("mail lines = %+v, want only the later entering", mail)
	}
	want64(t, "mail", mail[0].AmountCents, 900)
	if n := s.count(`SELECT count(*) FROM operator_cost_lines WHERE month = '2026-10-01'`); n != 2 {
		t.Errorf("rows for the month = %d, want both enterings kept", n)
	}
}

func TestCostLine_ARetryUnderTheSameKeyIsTheSameLine(t *testing.T) {
	s := newCostsStack(t, nil)
	first := s.enterLine(lineBody(october, exampleMail, "platform", 1500), "key-1")
	s.now = s.now.Add(time.Minute)

	second := s.enterLine(lineBody(october, exampleMail, "platform", 1500), "key-1")

	if second.Code != http.StatusOK || first.Body.String() != second.Body.String() {
		t.Errorf("second = %d %s, want the first's 200 %s", second.Code, second.Body, first.Body)
	}
	if n := s.count(`SELECT count(*) FROM operator_cost_lines`); n != 1 {
		t.Errorf("cost lines = %d, want 1", n)
	}
}

func TestCostLine_AKeyReusedForADifferentLineIsRefused(t *testing.T) {
	s := newCostsStack(t, nil)
	s.enterLine(lineBody(october, exampleMail, "platform", 1500), "key-1")

	w := s.enterLine(lineBody(october, exampleMail, "platform", 1600), "key-1")

	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("status = %d, want 422; body %s", w.Code, w.Body)
	}
	if n := s.count(`SELECT count(*) FROM operator_cost_lines`); n != 1 {
		t.Errorf("cost lines = %d, want 1", n)
	}
}

func TestCostLine_NeedsAnIdempotencyKey(t *testing.T) {
	s := newCostsStack(t, nil)

	w := s.enterLine(lineBody(october, exampleMail, "platform", 1), "")

	if w.Code != http.StatusBadRequest {
		t.Errorf("status = %d, want 400", w.Code)
	}
}

func TestCostLine_RefusesWhatItCannotRecordAndNamesTheField(t *testing.T) {
	long := strings.Repeat("x", 81)
	cases := map[string]struct {
		body  map[string]any
		field string
	}{
		"no vendor":          {lineBody(october, "  ", "platform", 1), fieldVendor},
		"a vendor too long":  {lineBody(october, long, "platform", 1), fieldVendor},
		"GCP":                {lineBody(october, "gcp", "platform", 1), fieldVendor},
		"Stripe":             {lineBody(october, "Stripe", "platform", 1), fieldVendor},
		"the current month":  {lineBody("2026-11", exampleMail, "platform", 1), fieldMonth},
		"a malformed month":  {lineBody("Oct", exampleMail, "platform", 1), fieldMonth},
		"another kind":       {lineBody(october, exampleMail, "marginal", 1), fieldKind},
		"a negative amount":  {lineBody(october, exampleMail, "platform", -1), fieldAmount},
		"an enormous amount": {lineBody(october, exampleMail, "platform", maxCostLineCents+1), fieldAmount},
		"a note too long":    {map[string]any{fieldMonth: october, fieldVendor: exampleMail, fieldKind: "platform", fieldAmount: 1, fieldNote: strings.Repeat("n", 501)}, "note"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			s := newCostsStack(t, nil)

			w := s.enterLine(c.body, "key-1")

			if w.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400; body %s", w.Code, w.Body)
			}
			if _, ok := decodeError(t, w).Details[c.field]; !ok {
				t.Errorf("details = %v, want %s named", decodeError(t, w).Details, c.field)
			}
			if n := s.count(`SELECT count(*) FROM operator_cost_lines`); n != 0 {
				t.Errorf("cost lines = %d, want none", n)
			}
		})
	}
}

func TestCostLine_RefusesARequestThatNamesItsOwnOperator(t *testing.T) {
	s := newCostsStack(t, nil)
	body := lineBody(october, exampleMail, "platform", 1)
	body["operatorId"] = "someone-else"

	w := s.enterLine(body, "key-1")

	if w.Code != http.StatusBadRequest || decodeError(t, w).Message != msgCostLineOtherField {
		t.Errorf("answer = %d %s, want 400 %q", w.Code, w.Body, msgCostLineOtherField)
	}
}

func TestCostLine_AcceptsAZeroAmount(t *testing.T) {
	s := newCostsStack(t, nil)

	w := s.enterLine(lineBody(october, exampleMail, "platform", 0), "key-1")

	if w.Code != http.StatusOK {
		t.Errorf("status = %d, want 200; body %s", w.Code, w.Body)
	}
}
