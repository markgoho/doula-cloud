package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/testdb"
)

func getFrom(t *testing.T, h http.Handler, path string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, path, nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

// #3452: a read of a Practice's records must never be served from a shared
// or heuristic cache, whatever status it ends in.
func TestRoutes_EveryReadSaysNoStore(t *testing.T) {
	handler, gRoutes, _ := routes(publicDeps(testdb.New(t)))

	replacer := strings.NewReplacer("{practiceId}", "p", "{engagementId}", "e", "{staffId}", "s", "{invoiceId}", "i",
		"{clientId}", "c", "{offerId}", "o", "{messageId}", "m", "{token}", "t")
	tried := 0
	for _, route := range gRoutes {
		if route.Write {
			continue
		}
		rec := getFrom(t, handler, replacer.Replace(route.Pattern))
		if got := rec.Header().Get("Cache-Control"); got != "no-store" {
			t.Errorf("GET %s = %d with Cache-Control %q, want no-store", route.Pattern, rec.Code, got)
		}
		tried++
	}
	if tried == 0 {
		t.Fatal("found no reads to try")
	}

	if got := getFrom(t, handler, "/api/no-such-route").Header().Get("Cache-Control"); got != "no-store" {
		t.Errorf("an unknown path has Cache-Control %q, want no-store", got)
	}
}
