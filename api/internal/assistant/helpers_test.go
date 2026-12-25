package assistant_test

import (
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"io"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/assistant"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/plans"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/suggestion"
	"doula-cloud/api/internal/testdb"
)

const (
	keyAssistant   = "assistant"
	claude         = "claude"
	maya           = "Maya Okonkwo"
	someState      = "s 1"
	fieldClient    = "client_id"
	fieldRefresh   = "refresh_token"
	fieldRedirect  = "redirect_uri"
	fieldType      = "type"
	fieldResource  = "resource"
	fieldTerms     = "terms"
	fieldProse     = "prose"
	fieldQuestions = "questions"
	fieldLabel     = "label"
	fieldPage      = "page"
	birthPlan      = "birth_plan"

	origin     = "https://app.test"
	claudeID   = "https://claude.ai/oauth/mcp-oauth-client-metadata"
	claudeBack = "https://claude.ai/api/mcp/auth_callback"
	verifier   = "a-verifier-only-the-assistant-that-asked-could-know"

	pathAssistants = "/assistants"
	pathAllowed    = "/assistants/allowed"
	pathToken      = "/api/assistant/token"
	pathAuthorize  = "/api/assistant/authorize"

	fieldState   = "state"
	fieldError   = "error"
	fieldGrant   = "grant_type"
	fieldAllowed = "allowed"
	fieldPlan    = "plan"
	carePlan     = "care_plan"

	toolSetup     = "read_practice_setup"
	toolTotals    = "read_totals"
	toolTerms     = "read_contract_terms"
	toolQuestions = "read_plan_questions"
	toolLink      = "link_to_page"
	toolSuggest   = "suggest_contract_terms"
	toolAsk       = "suggest_plan_questions"
)

// morning is a Wednesday, so the week has days on both sides of it.
var morning = time.Date(2027, 1, 13, 15, 0, 0, 0, time.UTC)

func challengeOf(verifier string) string {
	sum := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

type env struct{ *fixture.Scene }

func newEnv(t *testing.T, opts ...fixture.SceneOption) env {
	t.Helper()
	mount := func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
		assistant.Mount(g, ir, app, origin)
		suggestion.Mount(g, ir)
		plans.Mount(g, ir, nil)
		contracts.Mount(g, ir, app, nil, nil, nil)
	}
	all := append([]fixture.SceneOption{fixture.InPractice(fixture.FlagOn(flag.Assistants)), fixture.SignedInAs(fixture.Owner()), fixture.At(morning)}, opts...)
	return env{fixture.NewScene(t, mount, all...)}
}

var noRedirects = &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

// open is a browser opening a page of the API, which is told where to go.
func (e env) open(path string, query url.Values) (status int, to *url.URL) {
	e.T.Helper()
	req, err := http.NewRequestWithContext(e.T.Context(), http.MethodGet, e.URL(path)+"?"+query.Encode(), nil)
	if err != nil {
		e.T.Fatal(err)
	}
	resp, err := noRedirects.Do(req)
	if err != nil {
		e.T.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	to, err = url.Parse(resp.Header.Get("Location"))
	if err != nil {
		e.T.Fatal(err)
	}
	return resp.StatusCode, to
}

func connectBody() reqtest.Option {
	return reqtest.JSON(map[string]string{keyAssistant: claude, "challenge": challengeOf(verifier), fieldState: someState})
}

// codeFor has the person say yes, and is the code Claude is sent back with.
func (e env) codeFor(who reqtest.Option) string {
	e.T.Helper()
	answer := reqtest.Expect[assistant.ConnectResponse](e.T, http.MethodPost, e.PracticeURL(pathAssistants), http.StatusOK, who, connectBody())
	back, err := url.Parse(answer.ReturnTo)
	if err != nil {
		e.T.Fatal(err)
	}
	return back.Query().Get("code")
}

type pair struct {
	Access  string `json:"access_token"`
	Refresh string `json:"refresh_token"`
	Type    string `json:"token_type"`
	Expires int    `json:"expires_in"`
	Error   string `json:"error"`
}

func (e env) exchange(form url.Values) (int, pair) {
	e.T.Helper()
	resp := reqtest.Post(e.T, e.URL(pathToken), reqtest.Body("application/x-www-form-urlencoded", []byte(form.Encode())))
	defer func() { _ = resp.Body.Close() }()
	var got pair
	if err := json.Unmarshal(reqtest.ReadBody(e.T, resp), &got); err != nil {
		e.T.Fatal(err)
	}
	return resp.StatusCode, got
}

func codeForm(code string) url.Values {
	return url.Values{
		fieldGrant: {"authorization_code"}, "code": {code}, "code_verifier": {verifier},
		fieldClient: {claudeID}, fieldRedirect: {claudeBack}, fieldResource: {origin + "/api/assistant"},
	}
}

func refreshForm(token string) url.Values {
	return url.Values{fieldGrant: {fieldRefresh}, fieldRefresh: {token}, fieldClient: {claudeID}}
}

func (e env) connected(who reqtest.Option) pair {
	e.T.Helper()
	status, got := e.exchange(codeForm(e.codeFor(who)))
	if status != http.StatusOK || got.Access == "" || got.Refresh == "" {
		e.T.Fatalf("exchange = %d %+v, want both tokens", status, got)
	}
	return got
}

func (e env) refused(form url.Values, want string) {
	e.T.Helper()
	if status, got := e.exchange(form); status != http.StatusBadRequest || got.Error != want {
		e.T.Errorf("exchange = %d %+v, want 400 %s", status, got, want)
	}
}

func (e env) rpc(token, method string, params map[string]any) *http.Response {
	e.T.Helper()
	return reqtest.Post(e.T, e.URL("/api/assistant"),
		reqtest.JSON(map[string]any{"jsonrpc": "2.0", "id": 1, "method": method, "params": params}),
		reqtest.Header("Accept", "application/json, text/event-stream"),
		reqtest.HeaderIf(token != "", "Authorization", "Bearer "+token))
}

func (e env) requireStatus(token string, want int, why string) {
	e.T.Helper()
	resp := e.rpc(token, "tools/list", nil)
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != want {
		body, _ := io.ReadAll(resp.Body)
		e.T.Errorf("%s: tools/list = %d %s, want %d", why, resp.StatusCode, body, want)
	}
}

type listedTool struct {
	Name        string `json:"name"`
	Annotations struct {
		ReadOnly    bool  `json:"readOnlyHint"`
		Destructive *bool `json:"destructiveHint"`
	} `json:"annotations"`
}

func (e env) tools(token string) []listedTool {
	e.T.Helper()
	resp := e.rpc(token, "tools/list", nil)
	defer func() { _ = resp.Body.Close() }()
	return reqtest.DecodeStatus[struct {
		Result struct {
			Tools []listedTool `json:"tools"`
		} `json:"result"`
	}](e.T, resp, http.StatusOK).Result.Tools
}

type toolAnswer struct {
	IsError bool           `json:"isError"`
	Data    jsontext.Value `json:"structuredContent"`
	Content []struct {
		Text string `json:"text"`
	} `json:"content"`
}

func (e env) tool(token, name string, args map[string]any) toolAnswer {
	e.T.Helper()
	resp := e.rpc(token, "tools/call", map[string]any{"name": name, "arguments": args})
	defer func() { _ = resp.Body.Close() }()
	reply := reqtest.DecodeStatus[struct {
		Result *toolAnswer    `json:"result"`
		Error  jsontext.Value `json:"error"`
	}](e.T, resp, http.StatusOK)
	if reply.Result == nil {
		e.T.Fatalf("%s: %s", name, reply.Error)
	}
	return *reply.Result
}

func answered[T any](e env, token, name string, args map[string]any) T {
	e.T.Helper()
	a := e.tool(token, name, args)
	if a.IsError {
		e.T.Fatalf("%s refused: %+v", name, a.Content)
	}
	var v T
	if err := json.Unmarshal(a.Data, &v); err != nil {
		e.T.Fatalf("%s answered %s: %v", name, a.Data, err)
	}
	return v
}

func (e env) requireToolRefusal(token, name string, args map[string]any, want string) {
	e.T.Helper()
	a := e.tool(token, name, args)
	if !a.IsError || len(a.Content) != 1 || !strings.Contains(a.Content[0].Text, want) {
		e.T.Errorf("%s = %+v, want a refusal saying %q", name, a, want)
	}
}

func (e env) list(who reqtest.Option) assistant.ListResponse {
	e.T.Helper()
	return reqtest.Expect[assistant.ListResponse](e.T, http.MethodGet, e.PracticeURL(pathAssistants), http.StatusOK, who)
}

func (e env) suggestions(who reqtest.Option) []suggestion.Waiting {
	e.T.Helper()
	return reqtest.Expect[suggestion.ListResponse](e.T, http.MethodGet, e.PracticeURL("/suggestions"), http.StatusOK, who).Items
}

// logged is the diffs of every entry of action, oldest first.
func (e env) logged(action string) []map[string]any {
	e.T.Helper()
	rows := testdb.Column[string](e.T, e.DB.Admin,
		`SELECT diff::text FROM activity WHERE practice_id = $1 AND action = $2 ORDER BY created_at, id`, e.Practice.ID, action)
	diffs := make([]map[string]any, len(rows))
	for i, row := range rows {
		if err := json.Unmarshal([]byte(row), &diffs[i]); err != nil {
			e.T.Fatal(err)
		}
	}
	return diffs
}
