package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const portalEngagementPrefix = "/api/portal/engagements/{engagementId}"

// openToSupportPerson is every portal route on an Engagement that answers a
// Client's Support Person (ADR-0083), and what it answers when the Client
// shares Messages. A route that is not here must refuse them.
var openToSupportPerson = map[string]int{
	"GET " + portalEngagementPrefix:                                      http.StatusOK,
	"GET " + portalEngagementPrefix + "/visits":                          http.StatusOK,
	"POST " + portalEngagementPrefix + "/visits/list":                    http.StatusOK,
	"GET " + portalEngagementPrefix + "/hours":                           http.StatusOK,
	"GET " + portalEngagementPrefix + "/doula-pictures/{version}":        http.StatusNotFound,
	"GET " + portalEngagementPrefix + "/birth-plan":                      http.StatusOK,
	"GET " + portalEngagementPrefix + "/birth-plan/pdf":                  http.StatusOK,
	"GET " + portalEngagementPrefix + "/messages":                        http.StatusOK,
	"POST " + portalEngagementPrefix + "/messages":                       http.StatusBadRequest,
	"GET " + portalEngagementPrefix + "/messages/{messageId}/attachment": http.StatusNotFound,
}

// notOnAnEngagement is every other portal route. Each acts on the caller's
// own login or on a token, and reads nothing of a Client's.
var notOnAnEngagement = map[string]string{
	"POST /api/portal/magic-link/request":      "sends a sign-in link to an address",
	"POST /api/portal/magic-link":              "spends a sign-in link",
	"POST /api/portal/sign-in-address/request": "the caller's own sign-in address",
	"POST /api/portal/sign-in-address":         "the caller's own sign-in address",
	"GET /api/portal/session":                  "lists only what the caller's login reaches",
	"POST /api/portal/session/prior-link":      "the caller's own browser",
	"DELETE /api/portal/sessions":              "the caller's own sessions",
	"POST /api/portal/feedback":                "refuses an Engagement the caller is not the Client on",
	"POST /api/portal/accept-invite":           "spends a Client's invitation",
	"POST /api/portal/support-person/accept":   "spends a Support Person's invitation",
}

// TestSupportPerson_EveryPortalRouteRefusesUnlessOpened asks every mounted
// portal route as a Support Person: one who sees Messages, one who does not,
// and one the Client removed. A route added tomorrow fails here until it
// refuses them or is written into a list above.
func TestSupportPerson_EveryPortalRouteRefusesUnlessOpened(t *testing.T) {
	db := testdb.New(t)
	deps := testDeps()
	deps.DB = db.App
	mux, registry, _ := routes(deps)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	practice := fixture.Practice(t, db)
	full := fixture.Engagement(t, db, practice, fixture.NewClient(fixture.WithPortalLogin()))
	careOnly := fixture.Engagement(t, db, practice, fixture.NewClient(fixture.WithPortalLogin()))
	ended := fixture.Engagement(t, db, practice, fixture.NewClient(fixture.WithPortalLogin()))
	elsewhere := fixture.Engagement(t, db, practice)

	for _, e := range []fixture.EngagementRecord{full, careOnly, ended} {
		if _, err := db.Admin.ExecContext(t.Context(),
			`INSERT INTO plan_instances (engagement_id, plan_type, fields, answers, changed_at)
			 VALUES ($1, 'birth_plan', '[]', '{}', now())`, e.ID); err != nil {
			t.Fatalf("seed birth plan: %v", err)
		}
	}

	sessions := map[string]string{
		full.ID:     fixture.Session(t, db, fixture.SupportPerson(t, db, full, "Alex", true)),
		careOnly.ID: fixture.Session(t, db, fixture.SupportPerson(t, db, careOnly, "Robin", false)),
	}
	removed := fixture.SupportPerson(t, db, ended, "Sam", true)
	sessions[ended.ID] = fixture.Session(t, db, removed)
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE support_people SET state = 'removed', email = NULL, identity_uid = NULL, removed_at = now(), removed_by = 'client' WHERE id = $1`, removed.ID); err != nil {
		t.Fatalf("remove support person: %v", err)
	}

	ask := func(method, pattern, engagementID, session string) int {
		path := strings.NewReplacer("{engagementId}", engagementID,
			"{itemId}", engagementID, "{messageId}", engagementID, "{invoiceId}", engagementID, "{superbillId}", engagementID, "{version}", engagementID, "{addedHoursId}", engagementID).Replace(pattern)
		if strings.Contains(path, "{") {
			t.Fatalf("%s has a path value this test does not fill", pattern)
		}
		resp := reqtest.Do(t, method, srv.URL+path, reqtest.Session(session), reqtest.JSON(map[string]any{}), reqtest.Header("Idempotency-Key", "key-1"))
		defer func() { _ = resp.Body.Close() }()
		return resp.StatusCode
	}

	seen := map[string]bool{}
	for _, route := range registry {
		if !strings.HasPrefix(route.Pattern, "/api/portal/") {
			continue
		}
		method := route.Method
		if method == "" {
			method = http.MethodGet
		}
		key := method + " " + route.Pattern
		seen[key] = true
		if !strings.HasPrefix(route.Pattern, portalEngagementPrefix) {
			if notOnAnEngagement[key] == "" {
				t.Errorf("%s is on no Engagement: say in notOnAnEngagement why a Support Person may call it", key)
			}
			continue
		}

		want, open := openToSupportPerson[key]
		if !open {
			want = http.StatusForbidden
		}
		if got := ask(method, route.Pattern, full.ID, sessions[full.ID]); got != want {
			t.Errorf("%s answered a Support Person %d, want %d", key, got, want)
		}

		if strings.Contains(route.Pattern, "/messages") {
			want = http.StatusForbidden
		}
		if got := ask(method, route.Pattern, careOnly.ID, sessions[careOnly.ID]); got != want {
			t.Errorf("%s answered a Support Person without Messages %d, want %d", key, got, want)
		}
		if got := ask(method, route.Pattern, ended.ID, sessions[ended.ID]); got != http.StatusForbidden {
			t.Errorf("%s answered a removed Support Person %d, want 403", key, got)
		}
		if got := ask(method, route.Pattern, elsewhere.ID, sessions[full.ID]); got != http.StatusForbidden {
			t.Errorf("%s answered another Client's Support Person %d, want 403", key, got)
		}
	}

	for key := range openToSupportPerson {
		if !seen[key] {
			t.Errorf("%s is listed as open and is not mounted", key)
		}
	}
	for key := range notOnAnEngagement {
		if !seen[key] {
			t.Errorf("%s is listed as on no Engagement and is not mounted", key)
		}
	}
}
