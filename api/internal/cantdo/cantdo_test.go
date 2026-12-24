package cantdo_test

import (
	"net/http"
	"os"
	"strings"
	"testing"

	"doula-cloud/api/internal/cantdo"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

const (
	reasonText = "My own surgery is that week."
	closed     = "closed"
)

type env struct {
	*fixture.Scene
	owner fixture.StaffRecord
}

// newEnv is the Doula at the screen, on the work, with an Owner beside them.
func newEnv(t *testing.T, opts ...fixture.SceneOption) env {
	t.Helper()
	opts = append([]fixture.SceneOption{
		fixture.WithClient(fixture.ClientName("Adaeze Nwosu")),
		fixture.WithEngagement(fixture.DueDate("2027-01-20")),
		fixture.Attached(),
		fixture.AlsoMounting(fixture.Routes(func(g *staffauth.GatedRouter, ir *idempotency.Router) { engagement.Mount(g, ir) })),
	}, opts...)
	e := env{Scene: fixture.NewScene(t, fixture.Routes(cantdo.Mount), opts...)}
	e.owner = e.Colleague(fixture.Owner())
	return e
}

func (e env) url(tail string) string {
	return e.PracticeURL("/engagements/" + e.Engagement.ID + tail)
}

func (e env) ask(want int, as reqtest.Option, reason string) cantdo.State {
	e.T.Helper()
	return reqtest.Expect[cantdo.State](e.T, http.MethodPost, e.url("/cant-do"), want, as,
		reqtest.JSON(map[string]string{"reason": reason}), reqtest.Header("Idempotency-Key", e.T.Name()+reason))
}

func (e env) state(as reqtest.Option) cantdo.State {
	e.T.Helper()
	return reqtest.Expect[cantdo.State](e.T, http.MethodGet, e.url("/cant-do"), http.StatusOK, as)
}

func (e env) keepOn(want int, as reqtest.Option, requestID string) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPost, e.url("/cant-do/"+requestID+"/keep-on"), want, as,
		reqtest.Header("Idempotency-Key", e.T.Name()+requestID+http.StatusText(want)))
}

func (e env) status() string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin, `SELECT string_agg(status::text, ',' ORDER BY created_at) FROM cant_do_requests`)
}

func (e env) notices() string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT COALESCE(string_agg(kind::text || ' ' || recipient_staff_id::text, ',' ORDER BY kind::text), '') FROM staff_notice_outbox`)
}

func (e env) actions() string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT COALESCE(string_agg(action, ',' ORDER BY created_at, id), '') FROM activity WHERE action LIKE 'doula\_%'`)
}

func (e env) stillOn() bool {
	e.T.Helper()
	return testdb.Scalar[bool](e.T, e.DB.Admin,
		`SELECT EXISTS (SELECT 1 FROM engagement_attachments WHERE staff_id = $1 AND state = 'granted')`, e.Staff.ID)
}

func TestAsk_RecordsTellsTheOwnerAndLeavesTheDoulaOn(t *testing.T) {
	e := newEnv(t)
	if state := e.state(e.SignedIn); !state.CanAsk || len(state.Requests) != 0 {
		t.Fatalf("state before = %+v, want CanAsk and nothing open", state)
	}

	e.Exec(`INSERT INTO visits (engagement_id, staff_id) VALUES ($1, $2)`, e.Engagement.ID, e.Staff.ID)

	state := e.ask(http.StatusCreated, e.SignedIn, "  "+reasonText+"  ")
	if len(state.Requests) != 1 || state.Requests[0].OpenVisits != 1 {
		t.Fatalf("requests = %+v, want the undated Visit counted as open", state.Requests)
	}

	if state.CanAsk || len(state.Requests) != 1 || !state.Requests[0].IsYours || state.Requests[0].Reason != reasonText ||
		state.Requests[0].CanKeepOn {
		t.Fatalf("state = %+v, want the caller's own request with its reason", state)
	}
	if !e.stillOn() {
		t.Fatal("asking took the Doula off")
	}
	if got, want := e.notices(), "cant_do_asked "+e.owner.ID; got != want {
		t.Fatalf("queued = %q, want %q", got, want)
	}
	if got := e.actions(); got != "doula_cant_do" {
		t.Fatalf("activity = %q", got)
	}
	diff := testdb.Scalar[string](t, e.DB.Admin, `SELECT diff::text FROM activity WHERE action = 'doula_cant_do'`)
	if strings.Contains(diff, "surgery") {
		t.Fatalf("activity carries the reason: %s", diff)
	}
	e.ask(http.StatusConflict, e.SignedIn, "again")
}

func TestAsk_WhoMayNot(t *testing.T) {
	t.Run("a doula who is not on the work", func(t *testing.T) {
		e := newEnv(t)
		other := e.Colleague(fixture.Doula())
		if e.state(e.As(other)).CanAsk {
			t.Fatal("CanAsk for a doula who is not on the work")
		}
		e.ask(http.StatusForbidden, e.As(other), "")
	})
	t.Run("a contractor who is not on the work cannot reach it", func(t *testing.T) {
		e := newEnv(t)
		other := e.Colleague(fixture.Doula(), fixture.Contractor())
		reqtest.ExpectStatus(t, http.MethodGet, e.url("/cant-do"), http.StatusNotFound, e.As(other))
		e.ask(http.StatusNotFound, e.As(other), "")
	})
	t.Run("an owner with no doula role", func(t *testing.T) {
		e := newEnv(t)
		if e.state(e.As(e.owner)).CanAsk {
			t.Fatal("CanAsk for an owner who is no doula")
		}
		e.ask(http.StatusForbidden, e.As(e.owner), "")
	})
	t.Run("the only owner or admin", func(t *testing.T) {
		e := newEnv(t, fixture.SignedInAs(fixture.Owner(), fixture.Doula()))
		testdb.RemoveMembership(t, e.DB, e.owner.ID)
		if e.state(e.SignedIn).CanAsk {
			t.Fatal("CanAsk for the only Owner or Admin")
		}
		e.ask(http.StatusForbidden, e.SignedIn, "")
	})
	t.Run("work that has completed", func(t *testing.T) {
		e := newEnv(t)
		e.Exec(`UPDATE engagements SET status = 'completed', ending_reason = $2, birth_outcome = 'unknown' WHERE id = $1`,
			e.Engagement.ID, testdb.EndingReasonForStatus("completed"))
		if e.state(e.SignedIn).CanAsk {
			t.Fatal("CanAsk on completed work")
		}
		e.ask(http.StatusConflict, e.SignedIn, "")
	})
	t.Run("a reason that is too long", func(t *testing.T) {
		e := newEnv(t)
		e.ask(http.StatusBadRequest, e.SignedIn, strings.Repeat("é", cantdo.MaxReasonRunes+1))
		e.ask(http.StatusCreated, e.SignedIn, strings.Repeat("é", cantdo.MaxReasonRunes))
	})
	t.Run("a body that is not JSON", func(t *testing.T) {
		e := newEnv(t)
		reqtest.ExpectStatus(t, http.MethodPost, e.url("/cant-do"), http.StatusBadRequest, e.SignedIn,
			reqtest.RawJSON([]byte("{")), reqtest.Header("Idempotency-Key", t.Name()))
	})
}

func TestAsk_AnOwnerWithAnotherOwnerMayAskAndIsNotMailedOrKeptOnByThemselves(t *testing.T) {
	e := newEnv(t, fixture.SignedInAs(fixture.Owner(), fixture.Doula()))

	id := e.ask(http.StatusCreated, e.SignedIn, "").Requests[0].ID

	if got, want := e.notices(), "cant_do_asked "+e.owner.ID; got != want {
		t.Fatalf("queued = %q, want %q", got, want)
	}
	if e.state(e.SignedIn).Requests[0].CanKeepOn {
		t.Fatal("CanKeepOn on one's own request")
	}
	e.keepOn(http.StatusForbidden, e.SignedIn, id)
}

func TestReason_IsReadByOwnersAdminsAndTheAskerOnly(t *testing.T) {
	e := newEnv(t)
	admin := e.Colleague(fixture.Admin())
	other := e.Colleague(fixture.Doula())
	testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, other.ID)
	e.ask(http.StatusCreated, e.SignedIn, reasonText)

	for name, who := range map[string]fixture.StaffRecord{"owner": e.owner, "admin": admin, "the asker": e.Staff} {
		if got := e.state(e.As(who)).Requests; len(got) != 1 || got[0].Reason != reasonText {
			t.Fatalf("%s reads %+v, want the reason", name, got)
		}
	}
	if got := e.state(e.As(other)); len(got.Requests) != 0 || !got.CanAsk {
		t.Fatalf("another Doula reads %+v, want no request", got)
	}

	list := e.PracticeURL("/cant-do-requests")
	items := reqtest.Expect[cantdo.List](t, http.MethodGet, list, http.StatusOK, e.As(admin)).Items
	if len(items) != 1 || items[0].ClientName != "Adaeze Nwosu" || !items[0].CanKeepOn || items[0].Reason != reasonText || items[0].DueDate == nil {
		t.Fatalf("list = %+v", items)
	}
	reqtest.ExpectStatus(t, http.MethodGet, list, http.StatusForbidden, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodGet, list, http.StatusForbidden, e.As(other))
}

func TestTakeBack(t *testing.T) {
	e := newEnv(t)
	other := e.Colleague(fixture.Doula())
	id := e.ask(http.StatusCreated, e.SignedIn, "").Requests[0].ID

	reqtest.ExpectStatus(t, http.MethodDelete, e.url("/cant-do"), http.StatusConflict, e.As(other))
	reqtest.ExpectStatus(t, http.MethodDelete, e.url("/cant-do"), http.StatusConflict, e.As(e.owner))
	state := reqtest.Expect[cantdo.State](t, http.MethodDelete, e.url("/cant-do"), http.StatusOK, e.SignedIn)

	if len(state.Requests) != 0 || !state.CanAsk || e.status() != "taken_back" || !e.stillOn() {
		t.Fatalf("state = %+v, status = %q", state, e.status())
	}
	if got := e.actions(); got != "doula_cant_do,doula_cant_do_taken_back" {
		t.Fatalf("activity = %q", got)
	}
	e.keepOn(http.StatusNotFound, e.As(e.owner), id)
}

func TestKeepOn_AnswersAnEmployeeAndTellsThem(t *testing.T) {
	for name, role := range map[string]fixture.StaffOption{"owner": fixture.Owner(), "admin": fixture.Admin()} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			by := e.Colleague(role)
			id := e.ask(http.StatusCreated, e.SignedIn, "").Requests[0].ID
			e.Exec(`DELETE FROM staff_notice_outbox`)

			e.keepOn(http.StatusOK, e.As(by), id)

			if e.status() != "kept_on" || !e.stillOn() {
				t.Fatalf("status = %q", e.status())
			}
			if got, want := e.notices(), "cant_do_kept_on "+e.Staff.ID; got != want {
				t.Fatalf("queued = %q, want %q", got, want)
			}
			decidedBy := testdb.Scalar[string](t, e.DB.Admin, `SELECT decided_by::text FROM cant_do_requests`)
			actor := testdb.Scalar[string](t, e.DB.Admin, `SELECT actor_staff_id::text FROM activity WHERE action = 'doula_kept_on'`)
			if decidedBy != by.ID || actor != by.ID {
				t.Fatalf("decided_by = %s, actor = %s, want %s", decidedBy, actor, by.ID)
			}
		})
	}
}

func TestKeepOn_Refusals(t *testing.T) {
	t.Run("a doula", func(t *testing.T) {
		e := newEnv(t)
		other := e.Colleague(fixture.Doula())
		id := e.ask(http.StatusCreated, e.SignedIn, "").Requests[0].ID
		e.keepOn(http.StatusForbidden, e.SignedIn, id)
		e.keepOn(http.StatusForbidden, e.As(other), id)
	})
	for name, opts := range map[string][]fixture.StaffOption{
		"a contractor":                 {fixture.Doula(), fixture.Contractor()},
		"a contractor who is an admin": {fixture.Doula(), fixture.Admin(), fixture.Contractor()},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, fixture.SignedInAs(opts...))
			id := e.ask(http.StatusCreated, e.SignedIn, "").Requests[0].ID
			if e.state(e.As(e.owner)).Requests[0].CanKeepOn {
				t.Fatal("CanKeepOn for a contractor")
			}
			e.keepOn(http.StatusForbidden, e.As(e.owner), id)
			if e.status() != "open" {
				t.Fatalf("status = %q, want open", e.status())
			}
		})
	}
	t.Run("an id that is not a request here", func(t *testing.T) {
		e := newEnv(t)
		e.keepOn(http.StatusNotFound, e.As(e.owner), e.Engagement.ID)
		e.keepOn(http.StatusBadRequest, e.As(e.owner), "not-a-uuid")
	})
}

func TestEveryOtherEndingAnswersOrClosesTheRequest(t *testing.T) {
	cases := map[string]struct {
		end  func(e env)
		want string
	}{
		"taken off": {func(e env) {
			reqtest.ExpectStatus(e.T, http.MethodDelete, e.url("/attachments/"+e.Staff.ID), http.StatusOK, e.As(e.owner))
		}, "removed"},
		"the work completes": {func(e env) {
			e.Exec(`UPDATE engagements SET status = 'active' WHERE id = $1`, e.Engagement.ID)
			testdb.SeedBirthOutcome(e.T, e.DB, e.Engagement.ID)
			reqtest.ExpectStatus(e.T, http.MethodPatch, e.url("/status"), http.StatusOK, e.As(e.owner),
				reqtest.JSON(map[string]string{"status": "completed", "endingReason": "care_complete"}))
		}, closed},
		"the membership ends":  {func(e env) { e.EndMembership(e.Staff) }, closed},
		"the login is deleted": {func(e env) { e.DeleteLogin(e.Staff) }, closed},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.ask(http.StatusCreated, e.SignedIn, "")

			tc.end(e)

			if got := e.status(); got != tc.want {
				t.Fatalf("status = %q, want %q", got, tc.want)
			}
		})
	}
}
