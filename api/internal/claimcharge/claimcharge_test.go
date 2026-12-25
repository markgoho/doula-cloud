package claimcharge_test

import (
	"encoding/json/v2"
	"net/http"
	"os"
	"testing"

	"doula-cloud/api/internal/claimcharge"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

const (
	codeVisit = "T1032"
	codeBirth = "T1033"
	unitVisit = "visit"
	unitBirth = "birth"
)

// jscpd:ignore-start -- the env wrapper every Practice settings package's test writes over its own routes
type env struct {
	*fixture.Scene
}

func newEnv(t *testing.T, staff ...fixture.StaffOption) *env {
	t.Helper()
	if len(staff) == 0 {
		staff = []fixture.StaffOption{fixture.Owner()}
	}
	return &env{fixture.NewScene(t, fixture.Routes(claimcharge.Mount), fixture.SignedInAs(staff...))}
}

func (e *env) url() string { return e.PracticeURL("/claim-charges") }

// jscpd:ignore-end

func charge(code, unit string, cents int) claimcharge.Charge {
	return claimcharge.Charge{ProcedureCode: code, Unit: unit, AmountCents: &cents}
}

func put(charges ...claimcharge.Charge) reqtest.Option {
	return reqtest.JSON(claimcharge.Charges{Charges: charges})
}

func (e *env) save(charges ...claimcharge.Charge) claimcharge.Charges {
	e.T.Helper()
	return reqtest.Expect[claimcharge.Charges](e.T, http.MethodPut, e.url(), http.StatusOK, e.SignedIn, put(charges...))
}

func (e *env) read() claimcharge.Charges {
	e.T.Helper()
	return reqtest.Expect[claimcharge.Charges](e.T, http.MethodGet, e.url(), http.StatusOK, e.SignedIn)
}

func TestCharges_CarryTheRuleBehindThem(t *testing.T) {
	e := newEnv(t)

	for method, opts := range map[string][]reqtest.Option{
		http.MethodGet: {e.SignedIn}, http.MethodPut: {e.SignedIn, put(charge(codeVisit, unitVisit, 9_500))},
	} {
		got := reqtest.Expect[claimcharge.Answer](t, method, e.url(), http.StatusOK, opts...)
		if len(got.Rules) != 1 || got.Rules[0].Label != "Charge" || got.Rules[0].Backing != payerrates.BackingStated || got.Rules[0].Sources[0].CheckedOn == "" {
			t.Errorf("%s rules = %+v", method, got.Rules)
		}
	}
}

func (e *env) wantAmounts(got claimcharge.Charges, visit, birth int) {
	e.T.Helper()
	amount := func(c claimcharge.Charge) int {
		if c.AmountCents == nil {
			return 0
		}
		return *c.AmountCents
	}
	if len(got.Charges) != 2 || got.Charges[0].ProcedureCode != codeVisit || got.Charges[0].Unit != unitVisit ||
		got.Charges[1].ProcedureCode != codeBirth || got.Charges[1].Unit != unitBirth ||
		amount(got.Charges[0]) != visit || amount(got.Charges[1]) != birth {
		e.T.Fatalf("charges = %+v, want %d and %d", got.Charges, visit, birth)
	}
}

const changedRows = `FROM activity WHERE practice_id = $1 AND action = 'practice_claim_charges_changed'`

func (e *env) changes() int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) `+changedRows, e.Practice.ID)
}

func TestGet_ANewPracticeReadsEveryServiceWithNoCharge(t *testing.T) {
	e := newEnv(t)

	e.wantAmounts(e.read(), 0, 0)
}

func TestPut_StoresAChargeAndOneLeftOutHasNone(t *testing.T) {
	e := newEnv(t)

	e.wantAmounts(e.save(charge(codeVisit, unitVisit, 12000), charge(codeBirth, unitBirth, 90000)), 12000, 90000)
	e.wantAmounts(e.read(), 12000, 90000)
	e.wantAmounts(e.save(charge(codeVisit, unitVisit, 12500), claimcharge.Charge{ProcedureCode: codeBirth, Unit: unitBirth}), 12500, 0)
	e.wantAmounts(e.read(), 12500, 0)
	e.save()
	e.wantAmounts(e.read(), 0, 0)
}

func TestPut_RecordsWhoChangedEachChargeAndFromWhat(t *testing.T) {
	e := newEnv(t)
	e.save(charge(codeVisit, unitVisit, 12000))
	e.save(charge(codeVisit, unitVisit, 12000))
	if e.changes() != 1 {
		t.Fatalf("entries = %d, want 1: saving the same charges changes nothing", e.changes())
	}
	e.save(charge(codeVisit, unitVisit, 12500), charge(codeBirth, unitBirth, 90000))

	// jscpd:ignore-start -- the actor and diff every Practice settings package's test reads from its own action's rows
	if actor := testdb.Scalar[string](t, e.DB.Admin, `SELECT actor_staff_id `+changedRows+` LIMIT 1`, e.Practice.ID); actor != e.Staff.ID {
		t.Fatalf("actor = %q, want %q", actor, e.Staff.ID)
	}
	var recorded struct {
		Changed []struct {
			ProcedureCode     string `json:"procedureCode"`
			AmountCentsBefore *int   `json:"amountCentsBefore"`
			AmountCentsAfter  *int   `json:"amountCentsAfter"`
		} `json:"changed"`
	}
	raw := testdb.Scalar[[]byte](t, e.DB.Admin, `SELECT diff `+changedRows+` ORDER BY created_at DESC LIMIT 1`, e.Practice.ID)
	if err := json.Unmarshal(raw, &recorded); err != nil {
		t.Fatal(err)
	}
	// jscpd:ignore-end
	if got := recorded.Changed; len(got) != 2 || got[0].ProcedureCode != codeVisit || *got[0].AmountCentsBefore != 12000 || *got[0].AmountCentsAfter != 12500 ||
		got[1].AmountCentsBefore != nil || *got[1].AmountCentsAfter != 90000 {
		t.Fatalf("diff = %s", raw)
	}
}

func TestPut_RefusesWhatIsNotACharge(t *testing.T) {
	visit := charge(codeVisit, unitVisit, 12000)
	for name, tc := range map[string]struct {
		body  []claimcharge.Charge
		field string
		want  string
	}{
		"zero":                        {[]claimcharge.Charge{charge(codeVisit, unitVisit, 0)}, "charges[0].amountCents", claimcharge.MsgAmount},
		"below zero":                  {[]claimcharge.Charge{visit, charge(codeBirth, unitBirth, -1)}, "charges[1].amountCents", claimcharge.MsgAmount},
		"over the most":               {[]claimcharge.Charge{charge(codeVisit, unitVisit, 10_000_000)}, "charges[0].amountCents", claimcharge.MsgAmount},
		"a service twice":             {[]claimcharge.Charge{visit, visit}, "charges[1].procedureCode", claimcharge.MsgTwice},
		"a code no Claim bills":       {[]claimcharge.Charge{charge("99213", unitVisit, 12000)}, "charges[0].procedureCode", claimcharge.MsgNotOffered},
		"a unit no Claim bills it by": {[]claimcharge.Charge{charge(codeVisit, "15-minute", 12000)}, "charges[0].procedureCode", claimcharge.MsgNotOffered},
	} {
		// jscpd:ignore-start -- the refusal loop and the unreadable-body refusal every Practice settings package's test makes of its own route
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			body := reqtest.Expect[struct {
				Details map[string]string `json:"details"`
			}](t, http.MethodPut, e.url(), http.StatusBadRequest, e.SignedIn, put(tc.body...))
			if len(body.Details) != 1 || body.Details[tc.field] != tc.want {
				t.Fatalf("details = %v, want %s: %s", body.Details, tc.field, tc.want)
			}
			if e.changes() != 0 {
				t.Fatal("a refusal recorded Activity")
			}
			e.wantAmounts(e.read(), 0, 0)
		})
	}
}

func TestPut_RefusesABodyItCannotRead(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodPut, e.url(), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte("{not json")))
}

// jscpd:ignore-end

func TestFor_IsTheChargeOfTheSameCodeModifiersAndUnit(t *testing.T) {
	e := newEnv(t)
	e.save(charge(codeVisit, unitVisit, 12000))

	card, err := claimcharge.Read(t.Context(), e.DB.BeginAs(t, testdb.Practice(e.Practice.ID)), e.Practice.ID)
	if err != nil {
		t.Fatal(err)
	}
	if cents, ok := card.For(codeVisit, payerrates.Service{Unit: unitVisit}); !ok || cents != 12000 {
		t.Fatalf("charge = %d, %v", cents, ok)
	}
	if _, ok := card.For(codeVisit, payerrates.Service{Unit: unitVisit, Modifiers: []string{"U7"}}); ok {
		t.Fatal("a charge answered for a service with a modifier it was not set for")
	}
}

func TestOffered_IsEachServiceOfAPayerAClaimCanReachOnce(t *testing.T) {
	reached, codes, first := &payerrates.Clearinghouse{Claims: "X"}, &payerrates.Diagnoses{}, &payerrates.Sourced{}
	file := payerrates.File{Payers: []payerrates.Payer{
		{ID: "a", Clearinghouse: reached, Diagnoses: codes, BilledFirst: first, Services: []payerrates.Service{
			{ID: "perinatal", Codes: []string{codeVisit}, Modifiers: []string{"U7"}, Unit: unitVisit},
			{ID: "postpartum", Codes: []string{codeVisit}, Modifiers: []string{"U8"}, Unit: unitVisit},
			{ID: "birth", Codes: []string{"59409", "59514"}, Unit: unitBirth},
		}},
		{ID: "b", Clearinghouse: reached, Diagnoses: codes, BilledFirst: first, Services: []payerrates.Service{
			{ID: "perinatal", Codes: []string{codeVisit}, Modifiers: []string{"U7"}, Unit: unitVisit},
			{ID: "birth", Codes: []string{"59409"}, Unit: unitBirth},
		}},
		{ID: "c", Services: []payerrates.Service{{ID: "visit", Codes: []string{"S9445"}, Unit: unitVisit}}},
	}}

	got := []string{}
	for _, c := range claimcharge.Offered(file) {
		name := c.ProcedureCode
		for _, m := range c.Modifiers {
			name += " " + m
		}
		got = append(got, name)
	}

	want := []string{"59409", "59514", "T1032 U7", "T1032 U8"}
	if len(got) != len(want) {
		t.Fatalf("offered = %v, want %v", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("offered = %v, want %v", got, want)
		}
	}
}

// jscpd:ignore-start -- the role table and cross-Practice refusal every Practice settings package's test writes over its own routes
func TestRoles_OwnerAndAdminReadAndWrite_DoulaIsRefusedBoth(t *testing.T) {
	cases := []struct {
		name  string
		staff fixture.StaffOption
		want  int
	}{
		{fixture.RoleOwner, fixture.Owner(), http.StatusOK},
		{fixture.RoleAdmin, fixture.Admin(), http.StatusOK},
		{fixture.RoleDoula, fixture.Doula(), http.StatusForbidden},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, tc.staff)

			reqtest.ExpectStatus(t, http.MethodGet, e.url(), tc.want, e.SignedIn)
			reqtest.ExpectStatus(t, http.MethodPut, e.url(), tc.want, e.SignedIn, put(charge(codeVisit, unitVisit, 12000)))
		})
	}
}

func TestCharges_AnotherPracticesAreOutOfReach(t *testing.T) {
	e := newEnv(t)
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Someone Else's Practice"))
	otherURL := e.URL("/api/practices/" + other.ID + "/claim-charges")

	for _, tc := range []struct {
		method string
		opts   []reqtest.Option
	}{
		{http.MethodGet, []reqtest.Option{e.SignedIn}},
		{http.MethodPut, []reqtest.Option{e.SignedIn, put(charge(codeVisit, unitVisit, 12000))}},
	} {
		resp := reqtest.Do(t, tc.method, otherURL, tc.opts...)
		_ = resp.Body.Close()
		if resp.StatusCode == http.StatusOK {
			t.Fatalf("%s status = %d, want a refusal", tc.method, resp.StatusCode)
		}
	}
}

// jscpd:ignore-end

func TestRLS_ChargesAreHiddenFromAnotherPracticeAndFromNoSession(t *testing.T) {
	e := newEnv(t)
	e.save(charge(codeVisit, unitVisit, 12000))
	other := fixture.Practice(t, e.DB)

	testdb.RequireFailsClosed(t, e.DB, "practice_claim_charges")
	tx := e.DB.BeginAs(t, testdb.Practice(other.ID))
	if n := testdb.Scalar[int](t, tx, `SELECT count(*) FROM practice_claim_charges`); n != 0 {
		t.Fatalf("another Practice reads %d charges", n)
	}
	if n := testdb.RowsAffected(t, tx, `UPDATE practice_claim_charges SET amount_cents = 1 WHERE practice_id = $1`, e.Practice.ID); n != 0 {
		t.Fatalf("another Practice changed %d charges", n)
	}
}
