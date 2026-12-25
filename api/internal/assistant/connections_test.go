package assistant_test

import (
	"database/sql"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/assistant"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	logConnected    = "assistant_connected"
	logDisconnected = "assistant_disconnected"
)

func mountStaff(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
	staffauth.Mount(g, ir, app, nil, nil, nil, nil, nil, nil, nil)
}

func (e env) changeRole(who fixture.StaffRecord, role string) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPatch, e.PracticeURL("/staff/"+who.ID+"/membership"), http.StatusOK, e.SignedIn,
		reqtest.JSON(map[string]any{"roles": []string{role}, "employmentType": "employee"}))
}

func (e env) endSessions(who fixture.StaffRecord) {
	e.T.Helper()
	if err := authn.EndAllSessions(e.T.Context(), e.DB.App, who.UID); err != nil {
		e.T.Fatal(err)
	}
}

func TestConnect_ListsWhoConnectedWhatAndWhenItWasLastUsed(t *testing.T) {
	e := newEnv(t, fixture.SignedInAs(fixture.StaffName(maya)))
	if got := e.list(e.SignedIn); !got.Allowed || got.Address != origin+"/api/assistant" || len(got.Items) != 0 {
		t.Fatalf("before = %+v, want the address and nothing connected", got)
	}
	dee := e.Colleague(fixture.Admin(), fixture.StaffName("Dee Whitlock"))
	mine := e.connected(e.SignedIn)
	e.connected(e.As(dee))
	e.MoveClockTo(morning.Add(10 * time.Minute))
	e.requireStatus(mine.Access, http.StatusOK, "a use")

	items := e.list(e.As(dee)).Items
	if len(items) != 2 {
		t.Fatalf("items = %+v, want two", items)
	}
	owners, hers := items[0], items[1]
	if owners.ConnectedBy != maya {
		owners, hers = hers, owners
	}
	if owners.Assistant != assistant.Claude || owners.Name != "Claude" || owners.ConnectedBy != maya || owners.IsYours ||
		!owners.ConnectedAt.Equal(morning) || owners.LastUsedAt == nil || !owners.LastUsedAt.Equal(morning.Add(10*time.Minute)) {
		t.Errorf("Maya's = %+v", maya)
	}
	if hers.ConnectedBy != "Dee Whitlock" || !hers.IsYours || hers.LastUsedAt != nil {
		t.Errorf("Dee's = %+v, want hers and never used", hers)
	}
	if log := e.logged(logConnected); len(log) != 2 || log[0][keyAssistant] != claude {
		t.Errorf("logged = %v, want two connections of claude", log)
	}
}

func TestConnect_AgainReplacesYourOwn(t *testing.T) {
	e := newEnv(t)
	first := e.connected(e.SignedIn)
	second := e.connected(e.SignedIn)
	e.requireStatus(first.Access, http.StatusUnauthorized, "the connection before")
	e.requireStatus(second.Access, http.StatusOK, "the one now")
	if items := e.list(e.SignedIn).Items; len(items) != 1 {
		t.Errorf("items = %+v, want one", items)
	}
}

// A code nobody collected is not an assistant that is connected.
func TestList_LeavesOutAConnectionThatWasNeverFinished(t *testing.T) {
	e := newEnv(t)
	e.codeFor(e.SignedIn)
	e.MoveClockTo(morning.Add(6 * time.Minute))
	if items := e.list(e.SignedIn).Items; len(items) != 0 {
		t.Errorf("items = %+v, want none", items)
	}
}

func TestConnect_ReturnsToTheAssistantWithItsOwnState(t *testing.T) {
	e := newEnv(t)
	answer := reqtest.Expect[assistant.ConnectResponse](t, http.MethodPost, e.PracticeURL(pathAssistants), http.StatusOK, e.SignedIn, connectBody())
	back, err := url.Parse(answer.ReturnTo)
	if err != nil {
		t.Fatal(err)
	}
	if got := back.Query(); !strings.HasPrefix(answer.ReturnTo, claudeBack+"?") || got.Get(fieldState) != someState || got.Get("iss") != origin || got.Get("code") == "" {
		t.Errorf("return to = %s", answer.ReturnTo)
	}
}

func TestConnect_RefusesAnyoneButAnOwnerOrAdminAndABrokenLink(t *testing.T) {
	e := newEnv(t)
	doula := e.As(e.Colleague(fixture.Doula()))
	for method, path := range map[string]string{http.MethodGet: pathAssistants, http.MethodPost: pathAssistants} {
		reqtest.ExpectStatus(t, method, e.PracticeURL(path), http.StatusForbidden, doula, connectBody())
	}
	admin := e.As(e.Colleague(fixture.Admin()))
	reqtest.ExpectStatus(t, http.MethodPut, e.PracticeURL(pathAllowed), http.StatusForbidden, admin, reqtest.JSON(map[string]bool{fieldAllowed: false}))
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL(pathAssistants), http.StatusBadRequest, e.SignedIn, reqtest.JSON(map[string]string{keyAssistant: "another"}))
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL(pathAssistants), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{`)))
	reqtest.ExpectStatus(t, http.MethodPut, e.PracticeURL(pathAllowed), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{`)))
	reqtest.ExpectStatus(t, http.MethodPut, e.PracticeURL(pathAllowed), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{}`)))
}

func TestDisconnect_EndsAColleaguesAndSaysWhose(t *testing.T) {
	e := newEnv(t)
	dee := e.Colleague(fixture.Admin())
	got := e.connected(e.As(dee))
	path := e.PracticeURL(pathAssistants + "/" + e.list(e.SignedIn).Items[0].ID)

	reqtest.ExpectStatus(t, http.MethodDelete, path, http.StatusNoContent, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodDelete, path, http.StatusNoContent, e.SignedIn)

	e.requireStatus(got.Access, http.StatusUnauthorized, "disconnected")
	if log := e.logged(logDisconnected); len(log) != 1 || log[0]["connectedStaffId"] != dee.ID || log[0][keyAssistant] != claude {
		t.Errorf("logged = %v, want one entry that names whose", log)
	}
}

func TestAllowed_AnOwnerTurnsAssistantsOffForThePractice(t *testing.T) {
	e := newEnv(t)
	set := func(allowed bool) {
		reqtest.ExpectStatus(t, http.MethodPut, e.PracticeURL(pathAllowed), http.StatusNoContent, e.SignedIn, reqtest.JSON(map[string]bool{fieldAllowed: allowed}))
	}
	set(true)
	set(false)
	set(false)
	if e.list(e.SignedIn).Allowed {
		t.Error("the list says assistants are allowed")
	}
	if refusal := apierrtest.Expect(t, http.MethodPost, e.PracticeURL(pathAssistants), http.StatusConflict, e.SignedIn, connectBody()); refusal.Message != assistant.MsgOff {
		t.Errorf("connecting while off = %+v", refusal)
	}
	set(true)
	e.connected(e.SignedIn)
	if off, on := e.logged("assistants_turned_off"), e.logged("assistants_turned_on"); len(off) != 1 || len(on) != 1 {
		t.Errorf("logged off %v and on %v, want one of each", off, on)
	}
}

func TestRLS_ConnectionsAndTokensFailClosed(t *testing.T) {
	e := newEnv(t)
	e.connected(e.SignedIn)
	testdb.RequireFailsClosed(t, e.DB, "assistant_connections")
	testdb.RequireFailsClosed(t, e.DB, "assistant_tokens")
}
