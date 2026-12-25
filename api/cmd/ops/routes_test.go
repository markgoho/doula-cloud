package main

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/dbpool"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

// wantRoutes is every route doula-ops serves, written out rather than
// derived, so a route cannot be added unseen (ADR-0062).
var wantRoutes = []string{
	"GET /api/health",
	"POST /api/internal/check",
	"POST /api/session",
	"GET /api/session",
	"DELETE /api/session",
	"POST /api/session/step-up",
	"POST /api/session/passkey-challenges",
	"POST /api/session/passkey",
	"POST /api/session/step-up/passkey",
	"GET /api/passkeys",
	"POST /api/passkeys/challenges",
	"POST /api/passkeys",
	"POST /api/passkeys/{passkeyId}/removal",
	"GET /api/practices",
	"GET /api/practices/deleted",
	"GET /api/practices/dormant",
	"GET /api/credits/monthly",
	"GET /api/credits/by-state",
	"GET /api/disputes",
	"GET /api/costs/unit",
	"POST /api/costs/lines",
	"GET /api/clearinghouse-notices",
	"POST /api/clearinghouse-notices/{noticeId}/sent",
	"GET /api/outbox-failures",
	"GET /api/outbox-failures/{outbox}/{rowId}",
	"POST /api/outbox-failures/{outbox}/{rowId}/requeues",
	"GET /api/system",
	"GET /api/operator-log",
	"GET /api/feedback",
	"GET /api/feedback/{feedbackId}",
	"POST /api/questions/search",
	"GET /api/questions/{questionId}",
	"POST /api/questions/{questionId}/marks",
	"POST /api/questions/{questionId}/deletion",
	"GET /api/practices/{practiceId}/refund",
	"POST /api/practices/{practiceId}/refunds",
	"GET /api/practices/{practiceId}/founding-grant",
	"POST /api/signup-allowlist",
	"GET /api/signup-gate",
	"POST /api/signup-gate/openings",
	"GET /api/legal-versions",
	"GET /api/legal-versions/{document}/{version}",
	"POST /api/legal-versions/{document}/{version}/publications",
	"POST /api/practices/{practiceId}/founding-grants",
	"GET /api/practices/{practiceId}/for-testing",
	"POST /api/practices/{practiceId}/for-testing",
	"GET /api/practices/{practiceId}/deletion",
	"POST /api/practices/{practiceId}/deletion",
	"GET /api/flags",
	"GET /api/flags/{flagKey}",
	"POST /api/flags/{flagKey}/everyone",
	"POST /api/flags/{flagKey}/practices",
	"POST /api/flags/{flagKey}/segments",
	"GET /api/segments",
	"POST /api/segments",
	"GET /api/segments/{segmentId}",
	"POST /api/segments/{segmentId}/name",
	"POST /api/segments/{segmentId}/practices",
	"POST /api/segments/{segmentId}/deletion",
	"GET /api/staff",
	"GET /api/staff/{staffId}/second-factor",
	"POST /api/staff/{staffId}/second-factor-clears",
	"GET /api/connector-key",
	"POST /api/connector-keys",
	"POST /api/connector-key/turn-off",
	"POST /api/connector",
}

func TestRoutes_AreTheOnesOnTheRecord(t *testing.T) {
	_, got := routes(Deps{})
	slices.Sort(got)
	want := slices.Sorted(slices.Values(wantRoutes))
	if !slices.Equal(got, want) {
		t.Errorf("doula-ops routes:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}

func TestHealth_AnswersOKConnectedAsOpsRuntime(t *testing.T) {
	db := testdb.New(t)
	dbpool.ApplyOps(db.Ops)
	handler, _ := routes(Deps{DB: db.Ops})

	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/health", nil))

	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d; body %s", w.Code, http.StatusOK, w.Body)
	}
	if got := strings.TrimSpace(w.Body.String()); got != `{"status":"ok"}` {
		t.Fatalf("body = %s, want {\"status\":\"ok\"}", got)
	}
}

func TestHealth_AnswersUnavailableWhenTheDatabaseIsUnreachable(t *testing.T) {
	db, err := sql.Open("pgx", "postgres://nobody@127.0.0.1:1/none?connect_timeout=1")
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	handler, _ := routes(Deps{DB: db})

	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/health", nil))

	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want %d", w.Code, http.StatusServiceUnavailable)
	}
}

func TestHealth_RefusesAnotherMethod(t *testing.T) {
	handler, _ := routes(Deps{})

	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/health", nil))

	if w.Code != http.StatusMethodNotAllowed {
		t.Fatalf("status = %d, want %d", w.Code, http.StatusMethodNotAllowed)
	}
}
