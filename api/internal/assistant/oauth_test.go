package assistant_test

import (
	"maps"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

func authorizeQuery(change url.Values) url.Values {
	query := url.Values{
		fieldClient: {claudeID}, fieldRedirect: {claudeBack}, "response_type": {"code"}, fieldState: {someState},
		"code_challenge": {challengeOf(verifier)}, "code_challenge_method": {"S256"}, fieldResource: {origin + "/api/assistant"},
	}
	maps.Copy(query, change)
	return query
}

// What Claude reads before it opens a page: a 401 that names the resource's
// document, which names the server's, which names every address and says that
// an assistant may name itself by its own.
func TestDiscovery_LeadsFromTheRefusalToTheSignInPage(t *testing.T) {
	e := newEnv(t)

	resp := e.rpc("", "initialize", nil)
	_ = resp.Body.Close()
	const document = "/.well-known/oauth-protected-resource/api/assistant"
	if want := `Bearer resource_metadata="` + origin + document + `"`; resp.StatusCode != http.StatusUnauthorized || resp.Header.Get("WWW-Authenticate") != want {
		t.Fatalf("no token = %d %q, want 401 %q", resp.StatusCode, resp.Header.Get("WWW-Authenticate"), want)
	}
	unknown := e.rpc("nobody-holds-this", "initialize", nil)
	_ = unknown.Body.Close()
	if got := unknown.Header.Get("WWW-Authenticate"); unknown.StatusCode != http.StatusUnauthorized || !strings.Contains(got, `error="invalid_token"`) {
		t.Fatalf("an unknown token = %d %q, want 401 invalid_token", unknown.StatusCode, got)
	}

	resource := reqtest.Expect[struct {
		Resource string   `json:"resource"`
		Servers  []string `json:"authorization_servers"`
	}](t, http.MethodGet, e.URL(document), http.StatusOK)
	if resource.Resource != origin+"/api/assistant" || len(resource.Servers) != 1 || resource.Servers[0] != origin {
		t.Fatalf("resource document = %+v", resource)
	}

	server := reqtest.Expect[struct {
		Issuer     string   `json:"issuer"`
		Authorize  string   `json:"authorization_endpoint"`
		Token      string   `json:"token_endpoint"`
		Challenges []string `json:"code_challenge_methods_supported"`
		Auth       []string `json:"token_endpoint_auth_methods_supported"`
		ByDocument bool     `json:"client_id_metadata_document_supported"`
		Iss        bool     `json:"authorization_response_iss_parameter_supported"`
	}](t, http.MethodGet, e.URL("/.well-known/oauth-authorization-server"), http.StatusOK)
	if server.Issuer != origin || server.Authorize != origin+pathAuthorize || server.Token != origin+pathToken ||
		server.Challenges[0] != "S256" || server.Auth[0] != "none" || !server.ByDocument || !server.Iss {
		t.Fatalf("server document = %+v", server)
	}
}

func TestAuthorize_SendsTheBrowserToTheAppsOwnPage(t *testing.T) {
	e := newEnv(t)

	status, to := e.open(pathAuthorize, authorizeQuery(nil))

	if status != http.StatusFound || !strings.HasPrefix(to.String(), origin+"/connect-assistant?") {
		t.Fatalf("authorize = %d %s, want the app's page", status, to)
	}
	asked := to.Query()
	if asked.Get(keyAssistant) != claude || asked.Get("challenge") != challengeOf(verifier) || asked.Get(fieldState) != someState {
		t.Fatalf("the page was given %v", asked)
	}
}

func TestAuthorize_SendsNobodyToAnAddressThatIsNotOnTheList(t *testing.T) {
	e := newEnv(t)
	for name, change := range map[string]url.Values{
		"another program":                {fieldClient: {"https://evil.test/claude.json"}},
		"Claude with another address":    {fieldRedirect: {"https://evil.test/back"}},
		"a program on the same computer": {fieldRedirect: {"http://localhost:1234/callback"}},
		"a state too long to carry":      {fieldState: {strings.Repeat("s", 3000)}},
	} {
		if status, to := e.open(pathAuthorize, authorizeQuery(change)); status != http.StatusBadRequest || to.String() != "" {
			t.Errorf("%s = %d %s, want 400 and nowhere to go", name, status, to)
		}
	}
}

func TestAuthorize_TellsTheAssistantWhatWasWrongWithItsRequest(t *testing.T) {
	e := newEnv(t)
	for want, change := range map[string]url.Values{
		"unsupported_response_type": {"response_type": {"token"}},
		"invalid_request":           {"code_challenge_method": {"plain"}},
		"invalid_target":            {fieldResource: {"https://another.test/api"}},
	} {
		status, to := e.open(pathAuthorize, authorizeQuery(change))
		got := to.Query()
		if status != http.StatusFound || !strings.HasPrefix(to.String(), claudeBack+"?") || got.Get(fieldError) != want || got.Get(fieldState) != someState || got.Get("iss") != origin {
			t.Errorf("%s: %d %s", want, status, to)
		}
	}
	if _, to := e.open(pathAuthorize, authorizeQuery(url.Values{"code_challenge": {"short"}})); to.Query().Get(fieldError) != "invalid_request" {
		t.Errorf("a short challenge went to %s", to)
	}
}

func TestDecline_TakesThePersonBackWithANo(t *testing.T) {
	e := newEnv(t)
	status, to := e.open("/api/assistant/decline", url.Values{keyAssistant: {claude}})
	if got := to.Query(); status != http.StatusFound || !strings.HasPrefix(to.String(), claudeBack+"?") || got.Get(fieldError) != "access_denied" || got.Has(fieldState) || got.Get("iss") != origin {
		t.Errorf("decline = %d %s", status, to)
	}
	if status, _ := e.open("/api/assistant/decline", url.Values{keyAssistant: {"another"}}); status != http.StatusBadRequest {
		t.Errorf("declining an assistant that is not on the list = %d, want 400", status)
	}
}

func TestExchange_GivesAnHourAndARefreshThatIsReplacedAtEachUse(t *testing.T) {
	e := newEnv(t)
	first := e.connected(e.SignedIn)
	if first.Type != "Bearer" || first.Expires != 3600 {
		t.Fatalf("tokens = %+v, want an hour's Bearer", first)
	}
	e.requireStatus(first.Access, http.StatusOK, "a fresh token")
	e.requireStatus(first.Refresh, http.StatusUnauthorized, "a refresh token is not an access token")

	e.MoveClockTo(morning.Add(61 * time.Minute))
	e.requireStatus(first.Access, http.StatusUnauthorized, "an access token after an hour")

	status, second := e.exchange(refreshForm(first.Refresh))
	if status != http.StatusOK || second.Refresh == first.Refresh {
		t.Fatalf("refresh = %d %+v, want a new pair", status, second)
	}
	e.requireStatus(second.Access, http.StatusOK, "the new token")

	// Asked twice at once, or the first answer never arrived.
	if status, _ := e.exchange(refreshForm(first.Refresh)); status != http.StatusOK {
		t.Errorf("the replaced refresh token at once = %d, want 200", status)
	}

	e.MoveClockTo(morning.Add(63 * time.Minute))
	e.refused(refreshForm(first.Refresh), "invalid_grant")
	e.requireStatus(second.Access, http.StatusUnauthorized, "a replaced refresh token turned up later, so the connection ended")
}

func TestExchange_ARefreshTokenLastsNinetyDays(t *testing.T) {
	e := newEnv(t)
	got := e.connected(e.SignedIn)
	e.MoveClockTo(morning.Add(90 * 24 * time.Hour))
	e.refused(refreshForm(got.Refresh), "invalid_grant")
	if items := e.list(e.As(e.Colleague(fixture.Admin()))).Items; len(items) != 1 {
		t.Errorf("Settings lists %d connections, want the idle one, to disconnect", len(items))
	}
}

func TestExchange_ACodeIsForOneAssistantOnceForFiveMinutes(t *testing.T) {
	e := newEnv(t)
	code := e.codeFor(e.SignedIn)
	for name, value := range map[string]string{
		"code_verifier": "a guess", fieldClient: "https://chatgpt.com/oauth/client.json", fieldRedirect: "https://chatgpt.com/connector_platform_oauth_redirect",
	} {
		form := codeForm(code)
		form.Set(name, value)
		e.refused(form, "invalid_grant")
	}
	status, got := e.exchange(codeForm(code))
	if status != http.StatusOK {
		t.Fatalf("the right request = %d %+v", status, got)
	}
	e.refused(codeForm(code), "invalid_grant")
	e.requireStatus(got.Access, http.StatusUnauthorized, "a code used twice ends the connection")
	if log := e.logged(logDisconnected); len(log) != 1 || log[0]["connectedStaffId"] != e.Staff.ID {
		t.Errorf("logged = %v, want the ending and whose it was", log)
	}

	late := e.codeFor(e.SignedIn)
	e.MoveClockTo(morning.Add(5 * time.Minute))
	e.refused(codeForm(late), "invalid_grant")
}

func TestExchange_RefusesWhatItDoesNotKnow(t *testing.T) {
	e := newEnv(t)
	e.refused(url.Values{fieldGrant: {"password"}}, "unsupported_grant_type")
	e.refused(url.Values{fieldGrant: {fieldRefresh}, fieldRefresh: {"nobody-holds-this"}, fieldClient: {claudeID}}, "invalid_grant")
	e.refused(url.Values{fieldGrant: {fieldRefresh}, fieldResource: {"https://another.test"}}, "invalid_target")
	resp := reqtest.Post(t, e.URL(pathToken), reqtest.Body("application/x-www-form-urlencoded", []byte("code=%zz")))
	defer func() { _ = resp.Body.Close() }()
	if body := reqtest.ReadBody(t, resp); resp.StatusCode != http.StatusBadRequest || !strings.Contains(string(body), "invalid_request") {
		t.Errorf("a broken form = %d %s, want invalid_request", resp.StatusCode, body)
	}
}

// Every way ADR-0086 says a connection ends, each from a connection that
// works.
func TestConnection_EndsWithWhatItStoodOn(t *testing.T) {
	for name, stop := range map[string]func(e env, who fixture.StaffRecord){
		"the Membership ends":              func(e env, who fixture.StaffRecord) { e.EndMembership(who) },
		"the role can no longer connect":   func(e env, who fixture.StaffRecord) { e.changeRole(who, "doula") },
		"every session of the login ended": func(e env, who fixture.StaffRecord) { e.endSessions(who) },
		"the login is deleted":             func(e env, who fixture.StaffRecord) { e.DeleteLogin(who) },
		"an Owner turns assistants off": func(e env, _ fixture.StaffRecord) {
			reqtest.ExpectStatus(e.T, http.MethodPut, e.PracticeURL(pathAllowed), http.StatusNoContent, e.SignedIn, reqtest.JSON(map[string]bool{fieldAllowed: false}))
			reqtest.ExpectStatus(e.T, http.MethodPut, e.PracticeURL(pathAllowed), http.StatusNoContent, e.SignedIn, reqtest.JSON(map[string]bool{fieldAllowed: true}))
		},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, fixture.AlsoMounting(mountStaff))
			dee := e.Colleague(fixture.Admin())
			got := e.connected(e.As(dee))
			e.requireStatus(got.Access, http.StatusOK, "before")

			stop(e, dee)

			e.requireStatus(got.Access, http.StatusUnauthorized, name)
			e.refused(refreshForm(got.Refresh), "invalid_grant")
			if left := e.list(e.SignedIn).Items; len(left) != 0 {
				t.Errorf("%s: Settings still shows %+v", name, left)
			}
		})
	}
}

// The Practice's own gates hold for an assistant as they do for the person,
// and the connection works again once the reason is gone.
func TestConnection_WaitsBehindThePracticesOwnGates(t *testing.T) {
	for name, gate := range map[string]struct{ shut, open string }{
		"the Practice requires a second factor": {
			`UPDATE practices SET require_mfa_for_all_staff = true WHERE id = $1`, `UPDATE practices SET require_mfa_for_all_staff = false WHERE id = $1`},
		"the Flag is off": {
			`DELETE FROM flag_practices WHERE practice_id = $1`, ""},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.Exec(`UPDATE sessions SET second_factor = false WHERE identity_uid = $1`, e.Staff.UID)
			got := e.connected(e.SignedIn)
			e.Exec(gate.shut, e.Practice.ID)
			e.requireStatus(got.Access, http.StatusUnauthorized, name)
			e.refused(refreshForm(got.Refresh), "invalid_grant")
			if gate.open != "" {
				e.Exec(gate.open, e.Practice.ID)
				e.requireStatus(got.Access, http.StatusOK, "with the gate open")
			}
		})
	}
}

func TestConnection_ASecondFactorAtApprovalIsCarried(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE practices SET require_mfa_for_all_staff = true WHERE id = $1`, e.Practice.ID)
	e.Exec(`UPDATE sessions SET second_factor = false WHERE identity_uid = $1`, e.Staff.UID)
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL(pathAssistants), http.StatusForbidden, e.SignedIn, connectBody())

	e.Exec(`UPDATE sessions SET second_factor = true WHERE identity_uid = $1`, e.Staff.UID)
	got := e.connected(e.SignedIn)
	e.requireStatus(got.Access, http.StatusOK, "approved with a second factor")
}

func TestAskRules_BoundOneConnection(t *testing.T) {
	e := newEnv(t)
	got := e.connected(e.SignedIn)
	e.requireStatus(got.Access, http.StatusOK, "the first")
	e.Exec(`UPDATE rate_limit_buckets SET count = 600 WHERE key LIKE 'assistant:connection:%'`)
	e.requireStatus(got.Access, http.StatusTooManyRequests, "the 601st in an hour")
}

// A role that changes any other way than through the app still counts.
func TestConnection_IsRefusedWhileThePersonCannotConnectOne(t *testing.T) {
	e := newEnv(t)
	dee := e.Colleague(fixture.Admin())
	got := e.connected(e.As(dee))
	e.Exec(`UPDATE practice_memberships SET roles = '{doula}' WHERE staff_id = $1`, dee.ID)
	e.requireStatus(got.Access, http.StatusUnauthorized, "a Doula's assistant")
}
