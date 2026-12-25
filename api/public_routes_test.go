package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/testdb"
)

const (
	testAppOrigin    = "https://app.doula.cloud"
	testPublicOrigin = "https://doula.cloud"
	testOtherOrigin  = "https://evil.example"
)

func publicDeps(db *testdb.DB) Deps {
	d := testDeps()
	d.DB = db.App
	d.ExpectedOrigins = []string{testAppOrigin}
	d.PublicOrigins = []string{testPublicOrigin}
	return d
}

func postTo(t *testing.T, h http.Handler, path, origin, contentType, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, path, strings.NewReader(body))
	req.Header.Set("Origin", origin)
	req.Header.Set("Content-Type", contentType)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

// ADR-0070: the marketing origin posts to /api/public/ and to nothing
// else. A Lax __session cookie rides a post from a same-site origin, so
// an app route that accepted doula.cloud would be reachable from any page
// on it.
func TestRoutes_ThePublicOriginIsRefusedOnEveryAppRoute(t *testing.T) {
	handler, gRoutes, _ := routes(publicDeps(testdb.New(t)))

	refused := 0
	for _, route := range gRoutes {
		if !route.Write || strings.HasPrefix(route.Pattern, "/api/public/") {
			continue
		}
		path := strings.NewReplacer("{practiceId}", "p", "{engagementId}", "e", "{staffId}", "s", "{invoiceId}", "i",
			"{clientId}", "c", "{offerId}", "o", "{messageId}", "m", "{token}", "t").Replace(route.Pattern)
		rec := postTo(t, handler, path, testPublicOrigin, "application/json", "{}")
		if rec.Code != http.StatusForbidden || !strings.Contains(rec.Body.String(), "This request came from another site, so it was refused") {
			t.Errorf("%s %s from %s = %d, want the CSRF refusal", route.Method, route.Pattern, testPublicOrigin, rec.Code)
		}
		refused++
	}
	if refused == 0 {
		t.Fatal("found no app writes to try")
	}
}

func TestRoutes_ThePublicEndpointAcceptsItsOwnOriginAndRefusesTheAppsAndAnyOther(t *testing.T) {
	handler, _, _ := routes(publicDeps(testdb.New(t)))
	path := "/api/public/practices/nobody/consultation-requests"
	body := `{"name":"Dana","email":"dana@example.com"}`

	if rec := postTo(t, handler, path, testPublicOrigin, "application/json", body); rec.Code != http.StatusNotFound {
		t.Errorf("from the marketing origin = %d, want 404 for a slug nobody holds", rec.Code)
	}
	for _, origin := range []string{testAppOrigin, testOtherOrigin} {
		if rec := postTo(t, handler, path, origin, "application/json", body); rec.Code != http.StatusForbidden {
			t.Errorf("from %s = %d, want 403", origin, rec.Code)
		}
	}
}

func TestRoutes_EveryPublicWriteDeclaresAnIdempotencyStance(t *testing.T) {
	_, gRoutes, irRoutes := routes(testDeps())

	declared := map[string]string{}
	for _, route := range irRoutes {
		if route.Public {
			if route.Replayable || route.Reason == "" {
				t.Errorf("public route %q = %+v, want exempt with a reason", route.Pattern, route)
			}
			declared[route.Pattern] = route.Reason
		}
	}

	found := 0
	for _, route := range gRoutes {
		if !strings.HasPrefix(route.Pattern, "/api/public/") {
			continue
		}
		found++
		if !route.Write {
			t.Errorf("%s %s is a read under /api/public/, which holds writes only", route.Method, route.Pattern)
			continue
		}
		if _, ok := declared[route.Method+" "+route.Pattern]; !ok {
			t.Errorf("%s %s is a public write not registered through ir.PublicExempt", route.Method, route.Pattern)
		}
	}
	if found == 0 {
		t.Fatal("found no public route; did registerPublicRoutes stop wiring the endpoint?")
	}
	if _, ok := declared[consultationrequest.EndpointPattern]; !ok {
		t.Errorf("%s is not in the public registry", consultationrequest.EndpointPattern)
	}
}

func TestResolvePublicOrigins(t *testing.T) {
	t.Setenv("PUBLIC_ORIGINS", "")
	if got := resolvePublicOrigins(); len(got) != 1 || got[0] != "https://doula.cloud" {
		t.Fatalf("resolvePublicOrigins() = %v, want the marketing site", got)
	}

	t.Setenv("PUBLIC_ORIGINS", "http://localhost:4174, https://preview.example,,")
	got := resolvePublicOrigins()
	if len(got) != 2 || got[0] != "http://localhost:4174" || got[1] != "https://preview.example" {
		t.Fatalf("resolvePublicOrigins() = %v, want the two listed", got)
	}
}
