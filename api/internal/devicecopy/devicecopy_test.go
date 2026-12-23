package devicecopy_test

import (
	"encoding/base64"
	"net/http"
	"testing"

	"doula-cloud/api/internal/devicecopy"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	granted = "granted"
	accrued = "accrued"
)

type env struct{ *fixture.Scene }

func newEnv(t *testing.T, opts ...fixture.SceneOption) *env {
	t.Helper()
	mount := fixture.Routes(func(g *staffauth.GatedRouter, _ *idempotency.Router) { devicecopy.Mount(g) })
	return &env{fixture.NewScene(t, mount, append([]fixture.SceneOption{fixture.WithEngagement()}, opts...)...)}
}

func (e *env) url() string { return e.PracticeURL("/device-copy") }

func (e *env) copyFor(who fixture.StaffRecord) devicecopy.Response {
	e.T.Helper()
	return reqtest.Expect[devicecopy.Response](e.T, http.MethodGet, e.url(), http.StatusOK, e.As(who))
}

func (e *env) keeps(who fixture.StaffRecord, engagementIDs ...string) {
	e.T.Helper()
	got := map[string]bool{}
	for _, each := range e.copyFor(who).Engagements {
		got[each.EngagementID] = true
	}
	if len(got) != len(engagementIDs) {
		e.T.Fatalf("the device may keep %v, want %v", got, engagementIDs)
	}
	for _, id := range engagementIDs {
		if !got[id] {
			e.T.Fatalf("the device may keep %v, want %v", got, engagementIDs)
		}
	}
}

func TestHandler_NamesOnlyTheEngagementsTheCallerIsOnNow(t *testing.T) {
	e := newEnv(t)
	for _, tc := range []struct {
		name  string
		who   fixture.StaffRecord
		state string
		ended bool
		keeps bool
	}{
		{"a Doula on it", e.Colleague(fixture.Doula()), granted, false, true},
		{"a contractor on it", e.Colleague(fixture.Doula(), fixture.Contractor()), granted, false, true},
		{"an Owner who is its Doula", e.Colleague(fixture.Owner(), fixture.Doula()), granted, false, true},
		{"a Doula who was on it", e.Colleague(fixture.Doula()), granted, true, false},
		{"a Doula who only worked on it", e.Colleague(fixture.Doula()), accrued, false, false},
		{"a Doula who is not on it", e.Colleague(fixture.Doula()), "", false, false},
		{"an Owner who is not on it", e.Colleague(fixture.Owner()), "", false, false},
		{"an Admin who is not on it", e.Colleague(fixture.Admin()), "", false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if tc.state != "" {
				testdb.SeedAttachment(t, e.DB, e.Engagement.ID, tc.who.ID, tc.state, tc.ended)
			}
			if tc.keeps {
				e.keeps(tc.who, e.Engagement.ID)
				return
			}
			e.keeps(tc.who)
		})
	}
}

func TestHandler_AnswersTheClientAsEveryListNamesThem(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	testdb.NameClient(t, e.DB, e.Engagement.Client.ID, "Millie", "Boyd")

	got := e.copyFor(e.Staff)

	want := devicecopy.Engagement{EngagementID: e.Engagement.ID, ClientID: e.Engagement.Client.ID, ClientName: "Millie Boyd"}
	if got.StaffID != e.Staff.ID || len(got.Engagements) != 1 || got.Engagements[0] != want {
		t.Fatalf("answered %+v, want %+v", got, want)
	}
}

func TestHandler_LeavesOutAnErasedClient(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	other := e.AnotherEngagement()
	testdb.SeedGrantedAttachment(t, e.DB, other.ID, e.Staff.ID)
	e.keeps(e.Staff, e.Engagement.ID, other.ID)

	e.Exec(`UPDATE clients SET erased_at = now(), erased_by_kind = 'system' WHERE id = $1`, e.Engagement.Client.ID)

	e.keeps(e.Staff, other.ID)
}

func TestHandler_NamesNothingOfAnotherPractice(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	elsewhere := fixture.Practice(t, e.DB)
	e.Exec(`INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type) VALUES ($1, $2, '{doula}', 'employee')`, elsewhere.ID, e.Staff.ID)
	there := fixture.Engagement(t, e.DB, elsewhere)
	testdb.SeedGrantedAttachment(t, e.DB, there.ID, e.Staff.ID)

	e.keeps(e.Staff, e.Engagement.ID)
	got := reqtest.Expect[devicecopy.Response](t, http.MethodGet, e.URL("/api/practices/"+elsewhere.ID+"/device-copy"), http.StatusOK, e.As(e.Staff))
	if len(got.Engagements) != 1 || got.Engagements[0].EngagementID != there.ID {
		t.Fatalf("the other Practice answered %+v, want only %s", got.Engagements, there.ID)
	}
}

func TestHandler_IsRefusedWhereTheMembershipHasEnded(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	e.keeps(e.Staff, e.Engagement.ID)
	owner := e.Colleague(fixture.Owner())

	testdb.EndMembership(t, e.DB, e.Practice.ID, e.Staff.ID, owner.ID)

	reqtest.ExpectStatus(t, http.MethodGet, e.url(), http.StatusForbidden, e.SignedIn)
}

func TestHandler_IsRefusedWhileAPracticeIsBeingDeletedAndAfter(t *testing.T) {
	e := newEnv(t, fixture.Attached())

	e.Exec(`UPDATE practices SET deletion_requested_at = now(), deletion_requested_by = $2, deletion_finalize_at = now() + interval '30 days' WHERE id = $1`, e.Practice.ID, e.Staff.ID)
	reqtest.ExpectStatus(t, http.MethodGet, e.url(), http.StatusForbidden, e.SignedIn)

	e.Exec(`UPDATE practices SET deleted_at = now() WHERE id = $1`, e.Practice.ID)
	reqtest.ExpectStatus(t, http.MethodGet, e.url(), http.StatusForbidden, e.SignedIn)
}

func TestHandler_RefusesNobodyAndAClient(t *testing.T) {
	e := newEnv(t, fixture.WithClient(fixture.WithPortalLogin()))

	reqtest.ExpectStatus(t, http.MethodGet, e.url(), http.StatusUnauthorized)
	reqtest.ExpectStatus(t, http.MethodGet, e.url(), http.StatusUnauthorized, e.AsClient)
}

func TestHandler_GivesEachPersonTheirOwnUnsentKeyAtEverySignIn(t *testing.T) {
	e := newEnv(t)
	first := e.copyFor(e.Staff).UnsentKey
	key, err := base64.StdEncoding.DecodeString(first)
	if err != nil || len(key) != 32 {
		t.Fatalf("unsent key = %q, want 32 bytes in base64", first)
	}
	if again := e.copyFor(e.Staff).UnsentKey; again != first {
		t.Fatal("a second sign-in was given another key, so nothing waiting to be sent would open")
	}
	if other := e.copyFor(e.Colleague()).UnsentKey; other == first {
		t.Fatal("two people were given one key")
	}
}
