package main

import (
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// An assistant's token is for one address (ADR-0086). Every other route is
// asked with it, as a bearer token and as a session, and has to answer as it
// answers a token nobody holds.
func TestAssistant_ItsTokenOpensNothingElse(t *testing.T) {
	db := testdb.New(t)
	deps := testDeps()
	deps.DB = db.App
	mux, registry, _ := routes(deps)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	practice := fixture.Practice(t, db, fixture.FlagOn(flag.Assistants))
	owner := fixture.Staff(t, db, practice, fixture.Owner())
	engagement := fixture.Engagement(t, db, practice)
	const token = "ATOKENONLYTHISTESTHOLDS"
	sum := sha256.Sum256([]byte(token))
	testdb.Exec(t, db, `WITH connected AS (
	    INSERT INTO assistant_connections (practice_id, staff_id, assistant, second_factor, connected_at) VALUES ($1, $2, 'claude', true, now()) RETURNING id
	) INSERT INTO assistant_tokens (token_hash, connection_id, kind, expires_at) SELECT $3, id, 'access', now() + interval '1 hour' FROM connected`,
		practice.ID, owner.ID, hex.EncodeToString(sum[:]))

	ask := func(method, pattern string, as reqtest.Option) (int, string) {
		path := strings.NewReplacer("{practiceId}", practice.ID, "{staffId}", owner.ID, "{engagementId}", engagement.ID, "{clientId}", engagement.Client.ID).Replace(pattern)
		path = regexp.MustCompile(`\{[^}]+\}`).ReplaceAllString(path, engagement.ID)
		resp := reqtest.Do(t, method, srv.URL+path, as, reqtest.Header("Idempotency-Key", "key-1"),
			reqtest.Header("Accept", "application/json, text/event-stream"),
			reqtest.JSON(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/list"}))
		defer func() { _ = resp.Body.Close() }()
		return resp.StatusCode, string(reqtest.ReadBody(t, resp))
	}
	bearer := func(token string) reqtest.Option { return reqtest.Header("Authorization", "Bearer "+token) }

	asked := 0
	for _, route := range registry {
		if route.Method == http.MethodPost && route.Pattern == "/api/assistant" {
			continue
		}
		asked++
		method := route.Method
		if method == "" {
			method = http.MethodGet
		}
		for how, as := range map[string]func(string) reqtest.Option{"a bearer token": bearer, "a session": reqtest.Session} {
			status, body := ask(method, route.Pattern, as("NOBODYHOLDSTHISTOKEN"))
			if gotStatus, got := ask(method, route.Pattern, as(token)); gotStatus != status || got != body {
				t.Errorf("%s %s answers %s = %d %s, want what it says to a stranger: %d %s", method, route.Pattern, how, gotStatus, got, status, body)
			}
		}
	}
	if asked < 100 {
		t.Fatalf("asked %d routes, want the whole app", asked)
	}
	if status, body := ask(http.MethodPost, "/api/assistant", bearer(token)); status != http.StatusOK || !strings.Contains(body, "read_totals") {
		t.Fatalf("the token does not work where it should: %d %s", status, body)
	}
}
