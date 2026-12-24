package contracts_test

import (
	"encoding/json/v2"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/pdftext"
	"doula-cloud/api/internal/practicerate"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	hourlyCents    = 4500
	overnightCents = 5500
	hoursAction    = "contract_hours_changed"
	repricedAction = "contract_amount_repriced"
)

const daytimeLabel = "Postpartum hours, daytime"

func postpartumCare() envOption {
	return viaScene(fixture.WithEngagement(fixture.Kind(fixture.KindPostpartum)))
}

// sellsAllWays gives the Practice a Contract Template, one postpartum price,
// both hourly rates and hours included with a birth.
func (e *env) sellsAllWays() {
	e.T.Helper()
	e.seedTemplate(mergeFieldProse)
	testdb.SeedPracticeRate(e.T, e.DB, e.Practice.ID, fixture.KindPostpartum, 180000)
	e.Exec(`INSERT INTO practice_postpartum_hours (practice_id, included_minutes, hourly_cents, overnight_hourly_cents) VALUES ($1, 720, $2, $3)`,
		e.Practice.ID, hourlyCents, overnightCents)
}

func byTheHour(minutes, overnightMinutes int64) *contracts.ContractTerms {
	return &contracts.ContractTerms{SoldBy: contracts.SoldByHour, Minutes: &minutes, OvernightMinutes: &overnightMinutes}
}

func (e *env) draftsAt(terms *contracts.ContractTerms) contracts.ContractResponse {
	e.T.Helper()
	return reqtest.Expect[contracts.ContractResponse](e.T, http.MethodPost, e.contractURL(""), http.StatusCreated, e.SignedIn,
		reqtest.JSON(contracts.PostContractRequest{Terms: terms}))
}

func (e *env) saves(as reqtest.Option, terms *contracts.ContractTerms, revision string) act {
	return e.act(http.MethodPut, e.contractURL(""), as, reqtest.JSON(contracts.PutContractRequest{
		Values: contracts.MergeFieldValues{clientNameKey: jamieName}, Terms: terms, Revision: revision,
	}))
}

func (e *env) diffOf(action string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT (diff - 'contractId')::text FROM activity WHERE subject_id = $1 AND action = $2 ORDER BY id DESC LIMIT 1`, e.Engagement.ID, action)
}

func (e *env) requireDiff(action string, want map[string]int64) {
	e.T.Helper()
	got := map[string]int64{}
	raw := e.diffOf(action)
	if err := json.Unmarshal([]byte(raw), &got); err != nil {
		e.T.Fatalf("read %s diff %s: %v", action, raw, err)
	}
	if len(got) != len(want) {
		e.T.Errorf("%s diff = %s, want %v", action, raw, want)
	}
	for key, value := range want {
		if got[key] != value {
			e.T.Errorf("%s diff = %s, want %s %d", action, raw, key, value)
		}
	}
}

func TestPostContract_ByTheHour(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), postpartumCare())
	e.sellsAllWays()

	out := e.draftsAt(byTheHour(1440, 480))

	if out.AmountCents == nil || *out.AmountCents != 152000 || out.Values[priceKey] != hoursPriceDollars {
		t.Errorf("price = %v %q, want 152000", out.AmountCents, out.Values[priceKey])
	}
	want := []carehours.Term{
		{Label: daytimeLabel, Value: "24 hours at $45.00 an hour"},
		{Label: "Postpartum hours, overnight", Value: "8 hours at $55.00 an hour"},
	}
	if !slices.Equal(out.Terms, want) || out.PostpartumHours == nil || out.PostpartumHours.Included || out.Revision == "" {
		t.Errorf("Draft = %+v, want %v and a revision", out, want)
	}
	e.requireDiff("contract_priced", map[string]int64{"amountCentsBefore": 0, "amountCentsAfter": 152000, "hourlyCentsAfter": hourlyCents, "overnightHourlyCentsAfter": overnightCents})
}

func TestPostContract_AsksHowCareIsSold(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), postpartumCare())
	e.sellsAllWays()

	refused := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.contractURL(""), http.StatusBadRequest, e.SignedIn)

	if refused.Details["soldBy"] != "Select how this care is sold" {
		t.Errorf("refusal = %+v, want the question", refused)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.contractURL(""), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{`)))
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM contracts`); n != 0 {
		t.Errorf("Contracts = %d, want none", n)
	}
}

func TestPostContract_ABirthTakesItsIncludedHours(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	e.sellsAllWays()
	testdb.SeedPracticeRate(t, e.DB, e.Practice.ID, fixture.KindBirth, 240000)

	out := reqtest.Expect[contracts.ContractResponse](t, http.MethodPost, e.contractURL(""), http.StatusCreated, e.SignedIn)

	want := []carehours.Term{{Label: "Postpartum hours included", Value: "12 hours"}}
	if !slices.Equal(out.Terms, want) || !out.PostpartumHours.Included || out.PostpartumHours.HourlyCents != nil || *out.AmountCents != 240000 {
		t.Errorf("Draft = %+v, want 12 hours included at the birth rate", out)
	}
}

// A contractor reads the hours and never the rate or the price (ADR-0008).
// requireNoMoney fails on a money field, or on a figure held by any other
// field: as a number, or as written in a text. An id or a time can hold any
// digits, so neither is read as a text.
func requireNoMoney(t *testing.T, name string, body []byte, figures []float64, written ...string) {
	t.Helper()
	var answer any
	if err := json.Unmarshal(body, &answer); err != nil {
		t.Fatalf("%s: decode: %v", name, err)
	}
	for _, figure := range figures {
		written = append(written, strconv.FormatFloat(figure, 'f', -1, 64))
	}
	for _, leak := range moneyIn("", answer, figures, written) {
		t.Errorf("%s answer carries money at %s: %s", name, leak, body)
	}
}

func moneyIn(at string, value any, figures []float64, written []string) []string {
	var leaks []string
	switch v := value.(type) {
	case map[string]any:
		for key, held := range v {
			if name := strings.ToLower(key); strings.Contains(name, "cents") || strings.Contains(name, "amount") {
				leaks = append(leaks, at+"."+key)
			}
			leaks = append(leaks, moneyIn(at+"."+key, held, figures, written)...)
		}
	case []any:
		for i, held := range v {
			leaks = append(leaks, moneyIn(fmt.Sprintf("%s[%d]", at, i), held, figures, written)...)
		}
	case float64:
		if slices.Contains(figures, v) {
			leaks = append(leaks, at)
		}
	case string:
		_, notATime := time.Parse(time.RFC3339, v)
		_, notAnID := uuid.Parse(v)
		if notATime != nil && notAnID != nil && slices.ContainsFunc(written, func(w string) bool { return strings.Contains(v, w) }) {
			leaks = append(leaks, at)
		}
	}
	return leaks
}

func TestMoneyIn_FindsALeakAndNotAnIDOrATime(t *testing.T) {
	for body, leaks := range map[string]int{
		`{"hourlyCents":1}`:           1,
		`{"rows":[{"rate":4500}]}`:    1,
		`{"prose":"$45.00 an hour"}`:  1,
		`{"values":{"price":"4500"}}`: 1,
		`{"at":"2026-12-24T01:39:57.450093Z","then":"2026-12-24T01:39:45.001234Z"}`: 0,
		`{"id":"45004500-d376-42b0-9a55-674ed89b4500"}`:                             0,
		`{"minutes":1500}`: 0,
	} {
		var answer any
		if err := json.Unmarshal([]byte(body), &answer); err != nil {
			t.Fatal(err)
		}
		if got := moneyIn("", answer, []float64{hourlyCents}, []string{"4500", "45.00"}); len(got) != leaks {
			t.Errorf("%s: leaks = %v, want %d", body, got, leaks)
		}
	}
}

func TestContract_AContractorReadsHoursAndNoRateOrPrice(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Contractor()), attachedToEngagement(), postpartumCare())
	e.sellsAllWays()

	created := e.act(http.MethodPost, e.contractURL(""), e.SignedIn, reqtest.JSON(contracts.PostContractRequest{Terms: byTheHour(1440, 480)}))()
	requireWon(t, created, http.StatusCreated)
	saved := e.saves(e.SignedIn, byTheHour(1500, 480), e.contract().Revision)()
	requireWon(t, saved, http.StatusOK)
	read := e.act(http.MethodGet, e.contractURL(""), e.SignedIn)()

	for name, answer := range map[string]raceAnswer{"new Draft": created, "save": saved, "read": read} {
		requireNoMoney(t, name, answer.body, []float64{hourlyCents, overnightCents, 152000, 156500}, "45.00", "55.00", "1,5", "an hour")
	}
	var out contracts.ContractResponse
	if err := json.Unmarshal(read.body, &out); err != nil {
		t.Fatal(err)
	}
	if want := []carehours.Term{{Label: daytimeLabel, Value: "25 hours"}, {Label: "Postpartum hours, overnight", Value: "8 hours"}}; !slices.Equal(out.Terms, want) {
		t.Errorf("Terms = %v, want %v", out.Terms, want)
	}
	if out.PostpartumHours.Minutes != 1500 || *out.PostpartumHours.OvernightMinutes != 480 {
		t.Errorf("hours = %+v, want 1500 and 480 minutes", out.PostpartumHours)
	}
	e.requireDiff(hoursAction, map[string]int64{"minutesBefore": 1440, "minutesAfter": 1500, "overnightMinutesBefore": 480, "overnightMinutesAfter": 480})
}

func TestContract_OnlyAnOwnerOrAnAdminSetsARate(t *testing.T) {
	typed := byTheHour(60, 0)
	typed.HourlyCents = new(int64(4000))
	for _, tc := range []roleCase{
		{caseOwner, []fixture.StaffOption{fixture.Owner()}, http.StatusOK},
		{caseAdmin, []fixture.StaffOption{fixture.Admin()}, http.StatusOK},
		{caseEmployedDoula, []fixture.StaffOption{fixture.Doula()}, http.StatusForbidden},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, signedInAs(tc.staff...), postpartumCare())
			e.sellsAllWays()
			revision := e.draftsAt(byTheHour(60, 0)).Revision

			if got := e.saves(e.SignedIn, typed, revision)(); got.status != tc.wantStatus {
				t.Errorf("save = %s, want %d", got, tc.wantStatus)
			}
		})
	}
}

func TestPutContract_TwoPeopleEditOneDraft(t *testing.T) {
	e := newRaceEnv(t, postpartumCare())
	e.sellsAllWays()
	revision := e.draftsAt(byTheHour(1440, 480)).Revision

	got := e.race(holdContract, e.saves(e.SignedIn, byTheHour(1200, 480), revision), e.saves(e.as, byTheHour(1440, 600), revision))

	requireWon(t, got[0], http.StatusOK)
	if got[1].status != http.StatusConflict || !strings.Contains(string(got[1].body), string(apierr.CodeContractChanged)) {
		t.Errorf("second save = %s, want 409 %s", got[1], apierr.CodeContractChanged)
	}
	out := e.contract()
	if out.PostpartumHours.Minutes != 1200 || *out.PostpartumHours.OvernightMinutes != 480 || *out.AmountCents != 134000 {
		t.Errorf("Draft = %+v, want what the first person saved", out.PostpartumHours)
	}
	e.requireActivity(hoursAction, 1)
	e.requireDiff("contract_amount_overridden", map[string]int64{"amountCentsBefore": 152000, "amountCentsAfter": 134000,
		"hourlyCentsBefore": hourlyCents, "hourlyCentsAfter": hourlyCents, "overnightHourlyCentsBefore": overnightCents, "overnightHourlyCentsAfter": overnightCents})

	t.Run("the first save again changes nothing", func(t *testing.T) {
		requireWon(t, e.saves(e.SignedIn, byTheHour(1200, 480), revision)(), http.StatusOK)
		e.requireActivity(hoursAction, 1)
	})
	t.Run("new hours need the revision they were made from", func(t *testing.T) {
		if again := e.saves(e.SignedIn, byTheHour(900, 480), "")(); again.status != http.StatusConflict {
			t.Errorf("save with no revision = %s, want 409", again)
		}
	})
	t.Run("terms that cannot be held are refused", func(t *testing.T) {
		if again := e.saves(e.SignedIn, byTheHour(7, 0), out.Revision)(); again.status != http.StatusBadRequest {
			t.Errorf("save of seven minutes = %s, want 400", again)
		}
	})
}

func TestPutContractAmount_RefusedByTheHour(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), postpartumCare())
	e.sellsAllWays()
	e.draftsAt(byTheHour(1440, 480))

	reqtest.ExpectStatus(t, http.MethodPut, e.amountURL(), http.StatusConflict, e.SignedIn, amounting(99900))

	if out := e.contract(); *out.AmountCents != 152000 {
		t.Errorf("amountCents = %d, want 152000", *out.AmountCents)
	}
}

// No path, not even one past the BFF, holds a price its hours do not make.
func TestContracts_TheDatabaseRefusesAPriceItsHoursDoNotMake(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), postpartumCare())
	e.sellsAllWays()
	e.draftsAt(byTheHour(1440, 480))
	for _, set := range []string{
		`amount_cents = 152002`,
		`amount_cents = 151998`,
		`postpartum_minutes = 1500`,
		`overnight_minutes = NULL`,
		`postpartum_minutes = NULL`,
		`hourly_cents = NULL`,
		`postpartum_minutes = 0, overnight_minutes = 0, amount_cents = 0`,
		`postpartum_minutes = -60, amount_cents = 39500`,
	} {
		//nolint:gosec // set is one of the constants above
		if _, err := e.DB.Admin.ExecContext(t.Context(), `UPDATE contracts SET `+set+` WHERE engagement_id = $1`, e.Engagement.ID); err == nil {
			t.Errorf("the database took %s", set)
		}
	}
}

func (e *raceEnv) changesHourlyRates(card carehours.Card) act {
	return e.act(http.MethodPut, e.PracticeURL("/rates/postpartum-hours"), e.SignedIn, reqtest.JSON(card))
}

func dearer() carehours.Card {
	return carehours.Card{HourlyCents: new(int64(5000)), OvernightHourlyCents: new(int64(6000))}
}

func TestSign_AfterTheHourlyRatesChanged(t *testing.T) {
	e := newRaceEnv(t, postpartumCare())
	e.sellsAllWays()
	e.draftsAt(byTheHour(1440, 480))
	e.Exec(`UPDATE contracts SET status = 'sent', sent_at = now() WHERE engagement_id = $1`, e.Engagement.ID)

	got := e.race(holdContract, e.changesHourlyRates(dearer()), e.firstSigns())

	requireWon(t, got[0], http.StatusOK)
	current := e.requireChanged(got[1], 2)
	e.requireNothingSigned()
	if want := (carehours.Term{Label: daytimeLabel, Value: "24 hours at $50.00 an hour"}); len(current.Terms) != 2 || current.Terms[0] != want {
		t.Errorf("Contract to read again = %v, want %v", current.Terms, want)
	}
	requireWon(t, e.signsWhatWasShown(current)(), http.StatusOK)

	requireWon(t, e.changesHourlyRates(carehours.Card{HourlyCents: new(int64(9000))})(), http.StatusOK)
	if signed := e.contract(); *signed.AmountCents != 168000 || *signed.PostpartumHours.HourlyCents != 5000 {
		t.Errorf("signed Contract = %+v, want it as it was signed", signed)
	}
	text := pdftext.Text(e.docs.puts[0])
	from := 0
	for _, line := range []string{"Postpartum hours, daytime: 24 hours at $50.00 an hour", "Postpartum hours, overnight: 8 hours at $60.00 an hour", "at $1,680.00."} {
		at := strings.Index(text[from:], line)
		if at < 0 {
			t.Fatalf("Signed PDF = %q, want %q after the first %d bytes", text, line, from)
		}
		from += at + len(line)
	}
}

func TestPutContract_AgainstAnHourlyRateChange(t *testing.T) {
	e := newRaceEnv(t, postpartumCare())
	e.sellsAllWays()
	revision := e.draftsAt(byTheHour(1440, 480)).Revision

	got := e.race(holdContract, e.changesHourlyRates(dearer()), e.saves(e.as, byTheHour(1200, 480), revision))

	requireWon(t, got[0], http.StatusOK)
	if got[1].status != http.StatusConflict {
		t.Errorf("save from before the rates changed = %s, want 409", got[1])
	}
	if out := e.contract(); *out.AmountCents != 168000 || out.PostpartumHours.Minutes != 1440 {
		t.Errorf("Draft = %+v, want 1440 minutes at the new rates", out)
	}
}

// A Draft priced while the rates change waits for them, so it never keeps a
// rate the card has left behind.
func TestPostContract_AgainstARateChange(t *testing.T) {
	e := newRaceEnv(t, postpartumCare())
	e.sellsAllWays()

	got := e.race(`SELECT 1 FROM practices WHERE id = (SELECT practice_id FROM engagements WHERE id = $1) FOR UPDATE`,
		e.changesHourlyRates(dearer()),
		e.act(http.MethodPost, e.contractURL(""), e.as, reqtest.JSON(contracts.PostContractRequest{Terms: byTheHour(1440, 480)})))

	requireWon(t, got[0], http.StatusOK)
	requireWon(t, got[1], http.StatusCreated)
	if out := e.contract(); *out.AmountCents != 168000 {
		t.Errorf("amountCents = %d, want 168000 at the new rates", *out.AmountCents)
	}
}

func TestRates_TheOnePriceLeavesAnHourlyDraftAlone(t *testing.T) {
	e := newRaceEnv(t, postpartumCare())
	e.sellsAllWays()
	e.draftsAt(byTheHour(1440, 480))

	reqtest.ExpectStatus(t, http.MethodPut, e.PracticeURL("/rates/postpartum"), http.StatusOK, e.SignedIn, reqtest.JSON(practicerate.RatePutRequest{AmountCents: 200000}))

	if out := e.contract(); *out.AmountCents != 152000 {
		t.Errorf("amountCents = %d, want 152000", *out.AmountCents)
	}
	e.requireActivity(repricedAction, 0)
}

func TestContractVersion_CountsHoursAndRates(t *testing.T) {
	e := newRaceEnv(t, postpartumCare())
	e.sellsAllWays()
	e.draftsAt(byTheHour(1440, 480))
	e.Exec(`UPDATE contracts SET status = 'sent', sent_at = now() WHERE engagement_id = $1`, e.Engagement.ID)

	e.Exec(`UPDATE contracts SET postpartum_minutes = 480, hourly_cents = 5500, overnight_minutes = 1440, overnight_hourly_cents = 4500 WHERE engagement_id = $1`, e.Engagement.ID)

	if got := testdb.Scalar[int64](t, e.DB.Admin, `SELECT version FROM contracts WHERE engagement_id = $1`, e.Engagement.ID); got != 2 {
		t.Errorf("version = %d, want 2 for hours that moved at the same price", got)
	}
}
