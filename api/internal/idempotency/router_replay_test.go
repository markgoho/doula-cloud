package idempotency_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

// TestRouter_ReplayableAppliesMiddlewareAndWrapItself is #836's own
// package test for the module actually being deepened here: a feature
// Mount no longer assembles staffauth.Middleware(db)(idempotency.Wrap(h))
// by hand -- Router.Replayable does both itself. This proves it at
// Router's real interface (a *staffauth.GatedRouter, the same Mounter
// production uses) rather than by scanning source for the two calls,
// which is what routes_practice_test.go's guardrails used to do before
// this ticket.
func TestRouter_ReplayableAppliesMiddlewareAndWrapItself(t *testing.T) {
	db := testdb.New(t)
	calls := 0

	mux := http.NewServeMux()
	g := staffauth.NewGatedRouter(mux, db.App)
	rt := idempotency.NewRouter(g, db.App)
	rt.Replayable("POST /practices/{practiceId}/widgets", false, countingHandler(&calls, http.StatusCreated))
	srv := httptest.NewServer(mux)
	defer srv.Close()

	// No session cookie at all: if Router.Replayable did not apply
	// Middleware itself, this would reach countingHandler directly.
	req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, srv.URL+"/practices/nonexistent/widgets", nil)
	if err != nil {
		t.Fatalf("build request: %v", err)
	}
	resp, err := srv.Client().Do(req)
	if err != nil {
		t.Fatalf("unauthenticated request: %v", err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode == http.StatusCreated {
		t.Fatalf("unauthenticated request reached the handler (status %d) -- Router.Replayable did not apply staffauth.Middleware", resp.StatusCode)
	}
	if calls != 0 {
		t.Fatalf("handler ran %d times before authentication, want 0", calls)
	}

	uid := "e2e-router-replay-uid"
	session := authntest.SeedSession(t, db.App, uid)
	practiceID := testdb.SeedPractice(t, db, "Router Replay Practice")
	testdb.SeedStaffAtPractice(t, db, practiceID, uid, []string{ownerRole}, "employee")

	first := postWidget(t, srv, session, practiceID, "router-replay-key")
	defer first.Body.Close()
	second := postWidget(t, srv, session, practiceID, "router-replay-key")
	defer second.Body.Close()

	if calls != 1 {
		t.Fatalf("handler ran %d times across two requests carrying the same Idempotency-Key, want 1 -- Router.Replayable did not apply idempotency.Wrap", calls)
	}
	if second.StatusCode != first.StatusCode {
		t.Fatalf("replayed status = %d, want %d (the first response's own status)", second.StatusCode, first.StatusCode)
	}
}

// TestRouter_BehindRefusesThenLetsTheSameKeyThrough proves a refusal is not
// kept under the Idempotency-Key it was sent with, and that the route carries
// its Flag in the one registry both routers write to.
func TestRouter_BehindRefusesThenLetsTheSameKeyThrough(t *testing.T) {
	db := testdb.New(t)
	calls, isOn := 0, false
	mux := http.NewServeMux()
	rt := idempotency.NewRouter(staffauth.NewGatedRouter(mux, db.App), db.App)
	rt.Behind(flag.Example, func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !isOn {
				w.WriteHeader(http.StatusConflict)
				return
			}
			next.ServeHTTP(w, r)
		})
	}).Replayable("POST /practices/{practiceId}/widgets", false, countingHandler(&calls, http.StatusCreated))
	if routes := rt.Routes(); len(routes) != 1 || routes[0].Flag != flag.KeyExample {
		t.Fatalf("routes = %+v, want the one route with its Flag", routes)
	}
	srv := httptest.NewServer(mux)
	defer srv.Close()
	uid := "router-behind-uid"
	session := authntest.SeedSession(t, db.App, uid)
	practiceID := testdb.SeedPractice(t, db, "Router Behind Practice")
	testdb.SeedStaffAtPractice(t, db, practiceID, uid, []string{ownerRole}, "employee")

	for _, want := range []int{http.StatusConflict, http.StatusCreated} {
		resp := postWidget(t, srv, session, practiceID, "router-behind-key")
		_ = resp.Body.Close()
		if resp.StatusCode != want {
			t.Fatalf("status = %d, want %d", resp.StatusCode, want)
		}
		isOn = true
	}
	if calls != 1 {
		t.Fatalf("handler ran %d times, want 1", calls)
	}
}
