package practicebilling_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/practicebilling"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const validEIN = "123456789"

// validNPI passes the CMS check digit (80840 prefix, Luhn).
const validNPI = "1234567893"

// jscpd:ignore-start -- the env wrapper every Practice settings package's test writes over its own routes
type env struct {
	*fixture.Scene
}

func newEnv(t *testing.T, staff ...fixture.StaffOption) *env {
	t.Helper()
	if len(staff) == 0 {
		staff = []fixture.StaffOption{fixture.Owner()}
	}
	return &env{fixture.NewScene(t, fixture.Routes(practicebilling.Mount), fixture.SignedInAs(staff...))}
}

func (e *env) url() string { return e.PracticeURL("/billing-details") }

// jscpd:ignore-end

func details() practicebilling.Details {
	return practicebilling.Details{
		BillingName:       "Riverside Doulas LLC",
		AddressLine1:      "12 Main St",
		AddressLine2:      "Suite 4",
		AddressLocality:   "Rochester",
		AddressRegion:     "NY",
		AddressPostalCode: "14604",
		Phone:             "585-555-0100",
		EIN:               validEIN,
		NPI:               validNPI,
	}
}

func put(d practicebilling.Details) reqtest.Option { return reqtest.JSON(d) }

const changedRows = `FROM activity WHERE practice_id = $1 AND action = 'practice_billing_details_changed'`

func TestGet_NewPracticeHasNoBillingDetails(t *testing.T) {
	e := newEnv(t)

	out := reqtest.Expect[practicebilling.Details](t, http.MethodGet, e.url(), http.StatusOK, e.SignedIn)

	if out != (practicebilling.Details{}) {
		t.Fatalf("details = %+v, want all empty", out)
	}
}

func TestPut_StoresEveryFieldAndGetReadsThemBack(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodPut, e.url(), http.StatusOK, e.SignedIn, put(details()))

	out := reqtest.Expect[practicebilling.Details](t, http.MethodGet, e.url(), http.StatusOK, e.SignedIn)
	if out != details() {
		t.Fatalf("details = %+v, want %+v", out, details())
	}
}

func TestPut_EINWithAHyphenIsStoredAsNineDigits(t *testing.T) {
	e := newEnv(t)
	d := details()
	d.EIN = "12-3456789"

	out := reqtest.Expect[practicebilling.Details](t, http.MethodPut, e.url(), http.StatusOK, e.SignedIn, put(d))

	if out.EIN != validEIN {
		t.Fatalf("ein = %q, want %q", out.EIN, validEIN)
	}
}

func TestPut_BlankFieldsAreStoredAsNullAndAreTrimmed(t *testing.T) {
	e := newEnv(t)
	reqtest.ExpectStatus(t, http.MethodPut, e.url(), http.StatusOK, e.SignedIn, put(details()))

	reqtest.ExpectStatus(t, http.MethodPut, e.url(), http.StatusOK, e.SignedIn,
		put(practicebilling.Details{BillingName: "  Padded  ", AddressLine2: "   "}))

	got := testdb.Scalar[string](t, e.DB.Admin, `SELECT billing_name FROM practices WHERE id = $1`, e.Practice.ID)
	if got != "Padded" {
		t.Fatalf("billing_name = %q, want trimmed", got)
	}
	nulls := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM practices WHERE id = $1 AND billing_ein IS NULL AND billing_npi IS NULL AND billing_address_line2 IS NULL`, e.Practice.ID)
	if nulls != 1 {
		t.Fatal("want blank fields stored as NULL")
	}
}

func TestPut_RefusesAnEINThatIsNotNineDigits(t *testing.T) {
	for _, ein := range []string{"12345678", "1234567890", "12345678a", "123-45-6789"} {
		t.Run(ein, func(t *testing.T) {
			e := newEnv(t)
			d := details()
			d.EIN = ein

			body := reqtest.Expect[struct {
				Code    string            `json:"code"`
				Details map[string]string `json:"details"`
			}](t, http.MethodPut, e.url(), http.StatusBadRequest, e.SignedIn, put(d))

			if body.Details["ein"] == "" {
				t.Fatalf("details = %v, want an entry keyed by ein", body.Details)
			}
			if rows := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) `+changedRows, e.Practice.ID); rows != 0 {
				t.Fatal("a refusal recorded Activity")
			}
		})
	}
}

func TestPut_RefusesAnNPIThatFailsTheCheckDigit(t *testing.T) {
	for _, npi := range []string{"1234567890", "123456789", "abcdefghij"} {
		t.Run(npi, func(t *testing.T) {
			e := newEnv(t)
			d := details()
			d.NPI = npi

			body := reqtest.Expect[struct {
				Details map[string]string `json:"details"`
			}](t, http.MethodPut, e.url(), http.StatusBadRequest, e.SignedIn, put(d))

			if body.Details["npi"] == "" {
				t.Fatalf("details = %v, want an entry keyed by npi", body.Details)
			}
		})
	}
}

func TestPut_RefusesABodyItCannotRead(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodPut, e.url(), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte("{not json")))
}

func TestPut_RecordsWhoChangedWhichFieldsAndNeverTheirValues(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodPut, e.url(), http.StatusOK, e.SignedIn, put(details()))

	if actor := testdb.Scalar[string](t, e.DB.Admin, `SELECT actor_staff_id `+changedRows, e.Practice.ID); actor != e.Staff.ID {
		t.Fatalf("actor = %q, want %q", actor, e.Staff.ID)
	}
	var recorded struct {
		Changed []string `json:"changed"`
	}
	raw := testdb.Scalar[[]byte](t, e.DB.Admin, `SELECT diff `+changedRows, e.Practice.ID)
	if err := json.Unmarshal(raw, &recorded); err != nil {
		t.Fatalf("decode diff: %v", err)
	}
	if len(recorded.Changed) != 9 {
		t.Fatalf("changed = %v, want all nine fields", recorded.Changed)
	}
	for _, secret := range []string{validEIN, validNPI, "Rochester"} {
		if strings.Contains(string(raw), secret) {
			t.Fatalf("diff %s carries the value %q", raw, secret)
		}
	}
}

func TestPut_NamesOnlyTheFieldsThatMoved(t *testing.T) {
	e := newEnv(t)
	reqtest.ExpectStatus(t, http.MethodPut, e.url(), http.StatusOK, e.SignedIn, put(details()))
	d := details()
	d.Phone = "585-555-0199"

	reqtest.ExpectStatus(t, http.MethodPut, e.url(), http.StatusOK, e.SignedIn, put(d))

	var recorded struct {
		Changed []string `json:"changed"`
	}
	raw := testdb.Scalar[[]byte](t, e.DB.Admin,
		`SELECT diff `+changedRows+` ORDER BY created_at DESC LIMIT 1`, e.Practice.ID)
	if err := json.Unmarshal(raw, &recorded); err != nil {
		t.Fatal(err)
	}
	if len(recorded.Changed) != 1 || recorded.Changed[0] != "phone" {
		t.Fatalf("changed = %v, want [phone]", recorded.Changed)
	}
}

func TestPut_ResendingTheSameDetailsRecordsNothingNew(t *testing.T) {
	e := newEnv(t)

	for range 2 {
		reqtest.ExpectStatus(t, http.MethodPut, e.url(), http.StatusOK, e.SignedIn, put(details()))
	}

	if rows := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) `+changedRows, e.Practice.ID); rows != 1 {
		t.Fatalf("activity rows = %d, want 1", rows)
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
			reqtest.ExpectStatus(t, http.MethodPut, e.url(), tc.want, e.SignedIn, put(details()))
		})
	}
}

func TestBilling_AnotherPracticesDetailsAreOutOfReach(t *testing.T) {
	e := newEnv(t)
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Someone Else's Practice"))
	otherURL := e.URL("/api/practices/" + other.ID + "/billing-details")

	for _, tc := range []struct {
		method string
		opts   []reqtest.Option
	}{
		{http.MethodGet, []reqtest.Option{e.SignedIn}},
		{http.MethodPut, []reqtest.Option{e.SignedIn, put(details())}},
	} {
		resp := reqtest.Do(t, tc.method, otherURL, tc.opts...)
		_ = resp.Body.Close()
		if resp.StatusCode == http.StatusOK {
			t.Fatalf("%s status = %d, want a refusal", tc.method, resp.StatusCode)
		}
	}
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM practices WHERE id = $1 AND billing_name IS NOT NULL`, other.ID); got != 0 {
		t.Fatal("other Practice's details were written")
	}
}

func TestRead_ReturnsWhatWasStated(t *testing.T) {
	e := newEnv(t)
	reqtest.Expect[practicebilling.Details](t, http.MethodPut, e.url(), http.StatusOK, e.SignedIn, put(details()))

	got, err := practicebilling.Read(t.Context(), e.DB.BeginAdmin(t), e.Practice.ID)

	if err != nil || got != details() {
		t.Fatalf("Read = %+v, %v, want the stated details", got, err)
	}
}

// jscpd:ignore-end
