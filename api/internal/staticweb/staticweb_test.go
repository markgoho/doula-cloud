package staticweb_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"doula-cloud/api/internal/staticweb"
)

const (
	shell         = "<!doctype html><html></html>"
	notFound      = "404 page not found\n"
	noCache       = "no-cache"
	immutableYear = "public, max-age=31536000, immutable"
)

func serve(t *testing.T, h http.Handler, method, reqPath string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequestWithContext(t.Context(), method, reqPath, nil))
	return rec
}

func assertStatusBody(t *testing.T, rec *httptest.ResponseRecorder, wantStatus int, wantBody string) {
	t.Helper()
	if rec.Code != wantStatus {
		t.Fatalf("status = %d, want %d", rec.Code, wantStatus)
	}
	if got := rec.Body.String(); got != wantBody {
		t.Fatalf("body = %q, want %q", got, wantBody)
	}
}

func testFS() fstest.MapFS {
	return fstest.MapFS{
		"200.html":                                {Data: []byte(shell)},
		"_app/immutable/app.js":                   {Data: []byte("console.log('app')")},
		"_app/version.json":                       {Data: []byte(`{"version":"1"}`)},
		"manifest.webmanifest":                    {Data: []byte(`{"name":"DoulaCloud"}`)},
		"robots.txt":                              {Data: []byte("User-agent: *")},
		"_app/immutable/font.woff2":               {Data: []byte("font")},
		"no-extension":                            {Data: []byte("plain")},
		"_app/immutable/unknown":                  {Data: []byte("unknown")},
		"_app/immutable/nested/asset.webmanifest": {Data: []byte("{}")},
	}
}

func TestHandler_ServesFilesWithCacheRules(t *testing.T) {
	h := staticweb.New(testFS())
	tests := []struct {
		name       string
		path       string
		wantBody   string
		wantType   string
		wantCache  string
		wantStatus int
	}{
		{"immutable js is cached for a year", "/_app/immutable/app.js", "console.log('app')", "text/javascript; charset=utf-8", immutableYear, http.StatusOK},
		{"version json is revalidated", "/_app/version.json", `{"version":"1"}`, "application/json", noCache, http.StatusOK},
		{"manifest type", "/manifest.webmanifest", `{"name":"DoulaCloud"}`, "application/manifest+json", noCache, http.StatusOK},
		{"text file", "/robots.txt", "User-agent: *", "text/plain; charset=utf-8", noCache, http.StatusOK},
		{"woff2 type", "/_app/immutable/font.woff2", "font", "font/woff2", immutableYear, http.StatusOK},
		{"an extensionless file has no declared type", "/no-extension", "plain", "application/octet-stream", noCache, http.StatusOK},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := serve(t, h, http.MethodGet, tt.path)
			assertStatusBody(t, rec, tt.wantStatus, tt.wantBody)
			if got := rec.Header().Get("Content-Type"); got != tt.wantType {
				t.Errorf("Content-Type = %q, want %q", got, tt.wantType)
			}
			if got := rec.Header().Get("Cache-Control"); got != tt.wantCache {
				t.Errorf("Cache-Control = %q, want %q", got, tt.wantCache)
			}
		})
	}
}

func TestHandler_SPAFallbackAndRefusals(t *testing.T) {
	h := staticweb.New(testFS())
	tests := []struct {
		name       string
		method     string
		path       string
		wantStatus int
		wantBody   string
	}{
		{"root gets the shell", http.MethodGet, "/", http.StatusOK, shell},
		{"a client route gets the shell", http.MethodGet, "/practices/123", http.StatusOK, shell},
		{"a missing immutable chunk is a 404, not the shell", http.MethodGet, "/_app/immutable/missing.js", http.StatusNotFound, notFound},
		{"a missing version file is a 404", http.MethodGet, "/_app/nope.json", http.StatusNotFound, notFound},
		{"an /api path is not served by the static server", http.MethodGet, "/api/hello", http.StatusNotFound, notFound},
		{"the /api prefix itself is not served", http.MethodGet, "/api", http.StatusNotFound, notFound},
		{"a non-GET method is refused", http.MethodPost, "/", http.StatusMethodNotAllowed, "method not allowed\n"},
		{"a directory is not a file, so it falls back to the shell", http.MethodGet, "/_app", http.StatusOK, shell},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assertStatusBody(t, serve(t, h, tt.method, tt.path), tt.wantStatus, tt.wantBody)
		})
	}
}

func TestHandler_HeadHasHeadersAndNoBody(t *testing.T) {
	rec := serve(t, staticweb.New(testFS()), http.MethodHead, "/manifest.webmanifest")
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if rec.Header().Get("Content-Type") != "application/manifest+json" {
		t.Errorf("Content-Type = %q", rec.Header().Get("Content-Type"))
	}
	if rec.Body.Len() != 0 {
		t.Fatalf("HEAD body length = %d, want 0", rec.Body.Len())
	}
}

func TestHandler_MissingFallbackIs404(t *testing.T) {
	rec := serve(t, staticweb.New(fstest.MapFS{}), http.MethodGet, "/practices")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", rec.Code)
	}
	body, _ := io.ReadAll(rec.Body)
	if !strings.Contains(string(body), "404") {
		t.Fatalf("body = %q, want 404 text", body)
	}
}

func TestHandler_DoesNotEscapeRoot(t *testing.T) {
	rec := serve(t, staticweb.New(testFS()), http.MethodGet, "/../outside.txt")
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "html") {
		t.Fatalf("status = %d body = %q, want the shell, never a file outside the root", rec.Code, rec.Body.String())
	}
}

func TestMount_RoutesAPIToBFFAndPagesToStatic(t *testing.T) {
	var gotMethod, gotPath string
	api := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotMethod, gotPath = r.Method, r.URL.Path
		_, _ = w.Write([]byte("api"))
	})
	h := staticweb.Mount(api, staticweb.New(testFS()))

	assertStatusBody(t, serve(t, h, http.MethodGet, "/api/hello"), http.StatusOK, "api")
	if gotMethod != http.MethodGet || gotPath != "/api/hello" {
		t.Fatalf("api saw %s %s, want GET /api/hello", gotMethod, gotPath)
	}
	assertStatusBody(t, serve(t, h, http.MethodPost, "/api/session"), http.StatusOK, "api")
	if gotMethod != http.MethodPost || gotPath != "/api/session" {
		t.Fatalf("api saw %s %s, want POST /api/session", gotMethod, gotPath)
	}
	assertStatusBody(t, serve(t, h, http.MethodGet, "/api"), http.StatusOK, "api")
	if gotMethod != http.MethodGet || gotPath != "/api" {
		t.Fatalf("api saw %s %s, want GET /api", gotMethod, gotPath)
	}
	assertStatusBody(t, serve(t, h, http.MethodGet, "/"), http.StatusOK, shell)
	assertStatusBody(t, serve(t, h, http.MethodGet, "/practices"), http.StatusOK, shell)
	assertStatusBody(t, serve(t, h, http.MethodGet, "/_app/immutable/missing.js"), http.StatusNotFound, notFound)
}

func TestMountDir_UnsetReturnsAPIAndSetServesDisk(t *testing.T) {
	api := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("api"))
	})

	unset := staticweb.MountDir(api, "   ")
	assertStatusBody(t, serve(t, unset, http.MethodGet, "/practices"), http.StatusOK, "api")

	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "200.html"), []byte(shell), 0o600); err != nil {
		t.Fatalf("write 200.html: %v", err)
	}
	mounted := staticweb.MountDir(api, dir)
	assertStatusBody(t, serve(t, mounted, http.MethodGet, "/practices"), http.StatusOK, shell)
	assertStatusBody(t, serve(t, mounted, http.MethodGet, "/api/hello"), http.StatusOK, "api")
}
