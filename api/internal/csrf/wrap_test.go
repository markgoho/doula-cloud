package csrf_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"doula-cloud/api/internal/csrf"
)

const allowedTestOrigin = "https://app.example"

func okHandler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
}

func TestWrap_MismatchedOriginRejected(t *testing.T) {
	handler := csrf.Wrap([]string{allowedTestOrigin}, okHandler())

	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/", nil)
	req.Header.Set("Origin", "https://evil.example")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusForbidden)
	}
}

func TestWrap_MatchingOriginAllowed(t *testing.T) {
	handler := csrf.Wrap([]string{allowedTestOrigin}, okHandler())

	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/", nil)
	req.Header.Set("Origin", allowedTestOrigin)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusOK)
	}
}

func TestWrap_MissingOriginAllowed(t *testing.T) {
	handler := csrf.Wrap([]string{allowedTestOrigin}, okHandler())

	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusOK)
	}
}

func TestWrap_NonStateChangingMethodIgnoresOrigin(t *testing.T) {
	handler := csrf.Wrap([]string{allowedTestOrigin}, okHandler())

	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	req.Header.Set("Origin", "https://evil.example")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusOK)
	}
}

func TestWrap_MultipleAllowedOrigins(t *testing.T) {
	handler := csrf.Wrap([]string{"http://localhost:5173", "http://localhost:4173"}, okHandler())

	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/", nil)
	req.Header.Set("Origin", "http://localhost:4173")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusOK)
	}
}

const (
	publicTestOrigin = "https://doula.cloud"
	publicTestPath   = "/api/public/practices/x/consultation-requests"
)

func postFrom(handler http.Handler, path, origin string) int {
	req := httptest.NewRequestWithContext(context.Background(), http.MethodPost, path, nil)
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec.Code
}

// The marketing origin may post under /api/public/ and nowhere else, and
// the app's origin is not the public list's: ADR-0070's rule, so that a Lax
// session cookie riding a post from doula.cloud reaches no app route.
func TestWrapWithPublic_EachPrefixHasItsOwnList(t *testing.T) {
	handler := csrf.WrapWithPublic([]string{allowedTestOrigin}, []string{publicTestOrigin}, okHandler())

	cases := map[string]struct {
		path, origin string
		want         int
	}{
		"public from the marketing origin":       {publicTestPath, publicTestOrigin, http.StatusOK},
		"public from the app origin":             {publicTestPath, allowedTestOrigin, http.StatusForbidden},
		"public from another origin":             {publicTestPath, "https://evil.example", http.StatusForbidden},
		"public with no origin":                  {publicTestPath, "", http.StatusOK},
		"the prefix itself":                      {"/api/public", publicTestOrigin, http.StatusOK},
		"app from the app origin":                {"/api/practices/p/request-link", allowedTestOrigin, http.StatusOK},
		"app from the marketing origin":          {"/api/practices/p/request-link", publicTestOrigin, http.StatusForbidden},
		"portal from the marketing origin":       {"/api/portal/feedback", publicTestOrigin, http.StatusForbidden},
		"a path that only looks like the prefix": {"/api/publicity", publicTestOrigin, http.StatusForbidden},
		"a dot-dotted way out of the prefix":     {"/api/public/../practices/p", publicTestOrigin, http.StatusForbidden},
		"a dot-dotted way into the prefix":       {"/api/practices/../public/x", publicTestOrigin, http.StatusOK},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			if got := postFrom(handler, c.path, c.origin); got != c.want {
				t.Errorf("POST %s from %q = %d, want %d", c.path, c.origin, got, c.want)
			}
		})
	}
}

func TestWrap_HoldsNoListForThePublicPrefix(t *testing.T) {
	handler := csrf.Wrap([]string{allowedTestOrigin}, okHandler())

	if got := postFrom(handler, "/api/public/x", allowedTestOrigin); got != http.StatusForbidden {
		t.Errorf("POST under the public prefix from the app origin = %d, want 403", got)
	}
}

func TestWrap_NoAllowedOriginsRejectsAnyOrigin(t *testing.T) {
	handler := csrf.Wrap(nil, okHandler())

	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/", nil)
	req.Header.Set("Origin", allowedTestOrigin)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusForbidden)
	}
}
