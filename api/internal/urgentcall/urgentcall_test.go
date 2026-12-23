package urgentcall_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/urgentcall"
)

const (
	phone     = "+15855550142"
	otherLine = "Waters breaking, or bleeding"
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
	return &env{fixture.NewScene(t, fixture.Routes(urgentcall.Mount), fixture.SignedInAs(staff...))}
}

func (e *env) url() string { return e.PracticeURL("/urgent-calls") }

// jscpd:ignore-end

func (e *env) get() urgentcall.Response {
	e.T.Helper()
	return reqtest.Expect[urgentcall.Response](e.T, http.MethodGet, e.url(), http.StatusOK, e.SignedIn)
}

func (e *env) put(d urgentcall.Details) urgentcall.Response {
	e.T.Helper()
	return reqtest.Expect[urgentcall.Response](e.T, http.MethodPut, e.url(), http.StatusOK, e.SignedIn, reqtest.JSON(d))
}

func (e *env) changes() int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) `+changedRows, e.Practice.ID)
}

func details() urgentcall.Details {
	return urgentcall.Details{Phone: phone, Line: "Labor, or anything that worries you at night"}
}

const changedRows = `FROM activity WHERE practice_id = $1 AND action = 'practice_urgent_calls_changed'`

func TestGet_NewPracticeHasNoNumberAndNobodysIsSuggested(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE practices SET billing_phone = '585-555-0199' WHERE id = $1`, e.Practice.ID)

	if out := e.get(); out != (urgentcall.Response{}) {
		t.Fatalf("response = %+v, want nothing set", out)
	}
}

func TestPut_StoresBothAndSaysWhoAndWhen(t *testing.T) {
	e := newEnv(t, fixture.Owner(), fixture.StaffName("Renata Alvarez"))

	e.put(urgentcall.Details{Phone: " (585) 555-0142 ", Line: "Labor, or anything\n  that worries you at night "})

	out := e.get()
	if out.Details != details() {
		t.Fatalf("details = %+v, want %+v", out.Details, details())
	}
	if out.LastChanged == nil || !strings.HasPrefix(out.LastChanged.By, "Renata") || out.LastChanged.At.IsZero() {
		t.Fatalf("lastChanged = %+v, want Renata and an instant", out.LastChanged)
	}
}

func TestPut_BothEmptyClearsBoth(t *testing.T) {
	e := newEnv(t)
	e.put(details())

	e.put(urgentcall.Details{Phone: " ", Line: "\n"})

	nulls := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM practices WHERE id = $1 AND urgent_call_phone IS NULL AND urgent_call_line IS NULL`, e.Practice.ID)
	if nulls != 1 {
		t.Fatal("want both stored as NULL")
	}
	if got := e.changes(); got != 2 {
		t.Fatalf("activity rows = %d, want the set and the clear", got)
	}
}

func TestPut_Phone(t *testing.T) {
	for name, tc := range map[string]struct{ typed, stored, refusal string }{
		"another country's": {typed: "+44 20 7946 0958", stored: "+442079460958"},
		"an extension":      {typed: "585-555-0142 ext 4", refusal: client.MsgPhoneMalformed},
		"too short":         {typed: "555-0142", refusal: client.MsgPhoneMalformed},
		"a line without it": {typed: "", refusal: urgentcall.MsgPhoneMissing},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			d := details()
			d.Phone = tc.typed
			if tc.refusal == "" {
				if got := e.put(d).Phone; got != tc.stored {
					t.Fatalf("phone = %q, want %q", got, tc.stored)
				}
				return
			}
			e.wantRefusal(d, "phone", tc.refusal)
		})
	}
}

func TestPut_Line(t *testing.T) {
	longest := strings.Repeat("é", urgentcall.MaxLineRunes)
	for name, tc := range map[string]struct{ typed, refusal string }{
		"as long as it may be":    {typed: longest},
		"one character more":      {typed: longest + "é", refusal: urgentcall.MsgLineTooLong},
		"a number without it":     {typed: "  ", refusal: urgentcall.MsgLineMissing},
		"markup is only its text": {typed: `<a href="https://example.org">call</a>`},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			d := urgentcall.Details{Phone: phone, Line: tc.typed}
			if tc.refusal == "" {
				if got := e.put(d).Line; got != tc.typed {
					t.Fatalf("line = %q, want %q", got, tc.typed)
				}
				return
			}
			e.wantRefusal(d, "line", tc.refusal)
		})
	}
}

func (e *env) wantRefusal(d urgentcall.Details, field, want string) {
	e.T.Helper()
	body := reqtest.Expect[struct {
		Details map[string]string `json:"details"`
	}](e.T, http.MethodPut, e.url(), http.StatusBadRequest, e.SignedIn, reqtest.JSON(d))
	if len(body.Details) != 1 || body.Details[field] != want {
		e.T.Fatalf("details = %v, want %s: %q alone", body.Details, field, want)
	}
	if e.changes() != 0 {
		e.T.Fatal("a refusal recorded Activity")
	}
}

func TestPut_RecordsWhoAndBothSidesOfTheChange(t *testing.T) {
	e := newEnv(t)
	e.put(details())
	e.put(urgentcall.Details{Phone: phone, Line: otherLine})

	if actor := testdb.Scalar[string](t, e.DB.Admin, `SELECT DISTINCT actor_staff_id `+changedRows, e.Practice.ID); actor != e.Staff.ID {
		t.Fatalf("actor = %q, want %q", actor, e.Staff.ID)
	}
	var got map[string]string
	raw := testdb.Scalar[[]byte](t, e.DB.Admin, `SELECT diff `+changedRows+` ORDER BY created_at DESC, id DESC LIMIT 1`, e.Practice.ID)
	if err := json.Unmarshal(raw, &got); err != nil {
		t.Fatalf("decode diff: %v", err)
	}
	if got["phoneBefore"] != phone || got["phoneAfter"] != phone || got["lineBefore"] != details().Line || got["lineAfter"] != otherLine {
		t.Fatalf("diff = %v, want both sides", got)
	}
}

func TestPut_ResendingTheSameRecordsNothingNew(t *testing.T) {
	e := newEnv(t)

	for range 2 {
		e.put(details())
	}

	if got := e.changes(); got != 1 {
		t.Fatalf("activity rows = %d, want 1", got)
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
			reqtest.ExpectStatus(t, http.MethodPut, e.url(), tc.want, e.SignedIn, reqtest.JSON(details()))
		})
	}
}

func TestUrgentCalls_AnotherPracticesNumberIsOutOfReach(t *testing.T) {
	e := newEnv(t)
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Someone Else's Practice"))
	otherURL := e.URL("/api/practices/" + other.ID + "/urgent-calls")

	for _, tc := range []struct {
		method string
		opts   []reqtest.Option
	}{
		{http.MethodGet, []reqtest.Option{e.SignedIn}},
		{http.MethodPut, []reqtest.Option{e.SignedIn, reqtest.JSON(details())}},
	} {
		resp := reqtest.Do(t, tc.method, otherURL, tc.opts...)
		_ = resp.Body.Close()
		if resp.StatusCode == http.StatusOK {
			t.Fatalf("%s status = %d, want a refusal", tc.method, resp.StatusCode)
		}
	}
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM practices WHERE id = $1 AND urgent_call_phone IS NOT NULL`, other.ID); got != 0 {
		t.Fatal("the other Practice's number was written")
	}
}

func TestPut_RefusesABodyItCannotRead(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodPut, e.url(), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte("{not json")))
}

// jscpd:ignore-end
