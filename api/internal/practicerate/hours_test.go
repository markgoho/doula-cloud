package practicerate_test

import (
	"net/http"
	"reflect"
	"slices"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	nameSigned     = "signed one"
	nameOverridden = "overridden"
)

func (e *env) hoursURL() string { return e.ratesURL() + "/postpartum-hours" }

func (e *env) putHours(card carehours.Card) {
	e.T.Helper()
	got := reqtest.Expect[carehours.Card](e.T, http.MethodPut, e.hoursURL(), http.StatusOK, e.SignedIn, reqtest.JSON(card))
	if read := e.rates().PostpartumHours; !reflect.DeepEqual(got, card) || !reflect.DeepEqual(read, card) {
		e.T.Fatalf("answer = %+v and rate card = %+v, want %+v", got, read, card)
	}
}

func card(included, hourly, overnight int64) carehours.Card {
	set := func(n int64) *int64 {
		if n == 0 {
			return nil
		}
		return &n
	}
	return carehours.Card{IncludedMinutes: set(included), HourlyCents: set(hourly), OvernightHourlyCents: set(overnight)}
}

// recorded reads the Practice's practice_rate_changed diffs, oldest first,
// and requires each to name who made the change.
func (e *env) recorded() []string {
	e.T.Helper()
	if n := testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) `+rateChangedRows+` AND actor_staff_id IS DISTINCT FROM $2`, e.Practice.ID, e.Staff.ID); n != 0 {
		e.T.Errorf("entries that do not name who made the change = %d", n)
	}
	return testdb.Column[string](e.T, e.DB.Admin,
		`SELECT concat_ws(' ', diff ->> 'kind', COALESCE(diff ->> 'minutesBefore', diff ->> 'amountCentsBefore', 'none'), COALESCE(diff ->> 'minutesAfter', diff ->> 'amountCentsAfter', 'none')) `+
			rateChangedRows+` ORDER BY created_at, diff ->> 'kind'`, e.Practice.ID)
}

func TestPutPostpartumHours_RecordsEachChange(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Admin()))

	e.putHours(card(720, 4500, 0))
	e.putHours(card(720, 4500, 0))
	e.putHours(card(720, 5000, 6000))
	e.putHours(card(0, 0, 0))

	want := []string{
		"postpartum_hourly none 4500", "postpartum_included none 720",
		"postpartum_hourly 4500 5000", "postpartum_overnight none 6000",
		"postpartum_hourly 5000 none", "postpartum_included 720 none", "postpartum_overnight 6000 none",
	}
	if got := e.recorded(); !slices.Equal(got, want) {
		t.Errorf("recorded = %q, want %q", got, want)
	}
}

func TestPutPostpartumHours_Refusals(t *testing.T) {
	e := ownerEnv(t)
	for _, tc := range []struct {
		name  string
		card  carehours.Card
		field string
	}{
		{"hours that are not a quarter", card(50, 0, 0), "includedMinutes"},
		{"a rate below zero", card(0, -1, 0), "hourlyCents"},
		{"an overnight rate below zero", card(0, 4500, -1), "overnightHourlyCents"},
		{"an overnight rate alone", card(0, 0, 5500), "hourlyCents"},
	} {
		refused := reqtest.Expect[apierr.APIError](t, http.MethodPut, e.hoursURL(), http.StatusBadRequest, e.SignedIn, reqtest.JSON(tc.card))
		if refused.Details[tc.field] == "" {
			t.Errorf("%s: refusal = %+v, want it on %s", tc.name, refused, tc.field)
		}
	}
	reqtest.ExpectStatus(t, http.MethodPut, e.hoursURL(), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{`)))
	if got := e.recorded(); len(got) != 0 {
		t.Errorf("recorded = %q, want nothing", got)
	}
}

func TestPutPostpartumHours_RefusesADoula(t *testing.T) {
	for name, opts := range map[string][]fixture.StaffOption{employeeDoulaName: employeeDoula, contractorDoulaName: contractorDoula} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, signedInAs(opts...))
			reqtest.ExpectStatus(t, http.MethodPut, e.hoursURL(), http.StatusForbidden, e.SignedIn, reqtest.JSON(card(720, 0, 0)))
		})
	}
}

type held struct {
	minutes, overnight, hourly, overnightHourly *int64
	amount                                      int64
}

func (e *env) held(engagementID string) held {
	e.T.Helper()
	var h held
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`SELECT postpartum_minutes, overnight_minutes, hourly_cents, overnight_hourly_cents, amount_cents FROM contracts WHERE engagement_id = $1`, engagementID,
	).Scan(&h.minutes, &h.overnight, &h.hourly, &h.overnightHourly, &h.amount); err != nil {
		e.T.Fatalf("read the Contract: %v", err)
	}
	return h
}

// seedHourly seeds a Contract for ten hours at $45.00, and ten more overnight
// at $55.00 when overnight is set.
func (e *env) seedHourly(status string, overridden, overnight bool) string {
	e.T.Helper()
	id := e.seedContract(fixture.KindPostpartum, status, overridden)
	e.Exec(`UPDATE contracts SET postpartum_minutes = 600, hourly_cents = 4500, amount_cents = 45000 WHERE engagement_id = $1`, id)
	if overnight {
		e.Exec(`UPDATE contracts SET overnight_minutes = 600, overnight_hourly_cents = 5500, amount_cents = 100000 WHERE engagement_id = $1`, id)
	}
	return id
}

func TestPutPostpartumHours_RepricesUnsignedHourlyContracts(t *testing.T) {
	e := ownerEnv(t)
	e.putHours(card(0, 4500, 5500))
	one := e.seedHourly("draft", false, false)
	two := e.seedHourly("sent", false, true)
	kept := map[string]string{
		nameSigned:     e.seedHourly("signed", false, false),
		"voided":       e.seedHourly("voided", false, false),
		nameOverridden: e.seedHourly("draft", true, false),
	}

	e.putHours(card(0, 5000, 6000))

	if got, want := e.held(one), (held{new(int64(600)), nil, new(int64(5000)), nil, 50000}); !reflect.DeepEqual(got, want) {
		t.Errorf("Contract at one rate = %+v, want 50000 and no overnight rate", got)
	}
	if got, want := e.held(two), (held{new(int64(600)), new(int64(600)), new(int64(5000)), new(int64(6000)), 110000}); !reflect.DeepEqual(got, want) {
		t.Errorf("Contract at two rates = %+v, want 110000", got)
	}
	if found, before, after := repriceActivityDiff(t, e.DB, two); !found || before != 100000 || after != 110000 {
		t.Errorf("reprice entry = %t %d %d, want 100000 to 110000", found, before, after)
	}
	for name, id := range kept {
		if got := e.held(id); got.amount != 45000 || *got.hourly != 4500 {
			t.Errorf("%s Contract = %+v, want it as it was", name, got)
		}
	}

	t.Run("a rate that is taken off the card stays on them", func(t *testing.T) {
		e.putHours(card(0, 0, 0))
		if got := e.held(two); got.amount != 110000 || *got.overnightHourly != 6000 {
			t.Errorf("Contract = %+v, want its rates kept", got)
		}
	})
}

func TestPutPostpartumHours_IncludedHoursReachUnsignedBirthContracts(t *testing.T) {
	e := ownerEnv(t)
	draft := e.seedContract(fixture.KindBirth, "draft", false)
	sent := e.seedContract(fixture.KindBirth, "sent", false)
	kept := map[string]string{
		nameSigned:     e.seedContract(fixture.KindBirth, "signed", false),
		nameOverridden: e.seedContract(fixture.KindBirth, "draft", true),
		"postpartum":   e.seedContract(fixture.KindPostpartum, "draft", false),
		"its own":      e.seedContract(fixture.KindBirth, "draft", false),
	}
	e.Exec(`UPDATE contracts SET included_minutes_overridden = true WHERE engagement_id = $1`, kept["its own"])

	e.putHours(card(720, 0, 0))

	for _, id := range []string{draft, sent} {
		if got, want := e.held(id), (held{new(int64(720)), nil, nil, nil, 15000}); !reflect.DeepEqual(got, want) {
			t.Errorf("birth Contract = %+v, want 720 minutes at the same price", got)
		}
	}
	for name, id := range kept {
		if got := e.held(id); got.minutes != nil {
			t.Errorf("%s Contract = %+v, want no hours", name, got)
		}
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE action = 'contract_hours_changed' AND actor_kind = 'system' AND diff ->> 'minutesAfter' = '720'`); n != 2 {
		t.Errorf("contract_hours_changed entries = %d, want one for each Contract", n)
	}

	e.Exec(`UPDATE contracts SET postpartum_minutes = NULL WHERE engagement_id = $1`, draft)
	e.putHours(card(0, 0, 0))
	if got := e.held(sent); got.minutes != nil {
		t.Errorf("birth Contract = %+v, want no hours once a birth includes none", got)
	}
}

func TestRLS_PostpartumHours(t *testing.T) {
	e := ownerEnv(t)
	e.putHours(card(720, 0, 0))
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Practice B"))
	e.Exec(`INSERT INTO practice_postpartum_hours (practice_id, included_minutes) VALUES ($1, 600)`, other.ID)

	testdb.RequireFailsClosed(t, e.DB, "practice_postpartum_hours")
	tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID))
	if visible := testdb.Column[string](t, tx, `SELECT practice_id FROM practice_postpartum_hours`); !slices.Equal(visible, []string{e.Practice.ID}) {
		t.Errorf("visible practice_ids = %v, want only %q", visible, e.Practice.ID)
	}
	if rows := testdb.RowsAffected(t, tx, `UPDATE practice_postpartum_hours SET included_minutes = 60 WHERE practice_id = $1`, other.ID); rows != 0 {
		t.Errorf("rows changed at another Practice = %d, want 0", rows)
	}
}
