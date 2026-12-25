package staticweb_test

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/andybalholm/brotli"

	"doula-cloud/api/internal/staticweb"
)

const (
	shell         = "<!doctype html><html></html>"
	notFound      = "404 page not found\n"
	noCache       = "no-cache"
	immutableYear = "public, max-age=31536000, immutable"
	helloPath     = "/api/hello"
	gzipName      = "gzip"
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
		"service-worker.js":                       {Data: []byte("self")},
		"_app/immutable/font.woff2":               {Data: []byte("font")},
		"no-extension":                            {Data: []byte("plain")},
		"_app/immutable/unknown":                  {Data: []byte("unknown")},
		"_app/immutable/nested/asset.webmanifest": {Data: []byte("{}")},
	}
}

func shellDir(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "200.html"), []byte(shell), 0o600); err != nil {
		t.Fatalf("write 200.html: %v", err)
	}
	return dir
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
		{"the service worker is revalidated, so a deploy can always replace it", "/service-worker.js", "self", "text/javascript; charset=utf-8", noCache, http.StatusOK},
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
		{"a well-known file that is not there is a 404", http.MethodGet, "/.well-known/nothing-here", http.StatusNotFound, notFound},
		{"an assistant's sign-in document is the API's", http.MethodGet, "/.well-known/oauth-protected-resource", http.StatusNotFound, notFound},
		{"an /api path is not served by the static server", http.MethodGet, helloPath, http.StatusNotFound, notFound},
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

	assertStatusBody(t, serve(t, h, http.MethodGet, helloPath), http.StatusOK, "api")
	if gotMethod != http.MethodGet || gotPath != helloPath {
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

func TestMount_RefusesAnAPIPathReachedThroughTheCachedPrefix(t *testing.T) {
	api := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("api"))
	})
	h := staticweb.Mount(api, staticweb.New(testFS()))
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	req.URL.Path = "/_app/immutable/../../api/hello"
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	assertStatusBody(t, rec, http.StatusNotFound, notFound)
}

func TestMountDir_UnsetReturnsAPIAndSetServesDisk(t *testing.T) {
	api := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("api"))
	})

	unset := staticweb.MountDir(api, "   ")
	assertStatusBody(t, serve(t, unset, http.MethodGet, "/practices"), http.StatusOK, "api")

	mounted := staticweb.MountDir(api, shellDir(t))
	assertStatusBody(t, serve(t, mounted, http.MethodGet, "/practices"), http.StatusOK, shell)
	assertStatusBody(t, serve(t, mounted, http.MethodGet, helloPath), http.StatusOK, "api")
}

func TestMountDir_SendsHSTSOnPagesAndAPIButNotWhenUnset(t *testing.T) {
	api := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("api"))
	})
	const want = "max-age=31536000"

	if got := serve(t, staticweb.MountDir(api, ""), http.MethodGet, helloPath).Header().Get("Strict-Transport-Security"); got != "" {
		t.Fatalf("unset WEB_ROOT sent Strict-Transport-Security %q", got)
	}

	mounted := staticweb.MountDir(api, shellDir(t))
	for _, p := range []string{"/", helloPath, "/_app/immutable/missing.js"} {
		if got := serve(t, mounted, http.MethodGet, p).Header().Get("Strict-Transport-Security"); got != want {
			t.Errorf("%s Strict-Transport-Security = %q, want %q", p, got, want)
		}
	}
	if got := serve(t, mounted, http.MethodGet, "/").Header().Get("Strict-Transport-Security"); strings.Contains(got, "preload") || strings.Contains(got, "includeSubDomains") {
		t.Errorf("Strict-Transport-Security = %q, want neither preload nor includeSubDomains", got)
	}
}

// headerOnEveryAnswer holds a header to one value on each path once the app is
// mounted, and to none while WEB_ROOT is unset.
func headerOnEveryAnswer(t *testing.T, header, want string, paths ...string) {
	t.Helper()
	api := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("api"))
	})

	if got := serve(t, staticweb.MountDir(api, ""), http.MethodGet, helloPath).Header().Get(header); got != "" {
		t.Fatalf("unset WEB_ROOT sent %s %q", header, got)
	}

	mounted := staticweb.MountDir(api, shellDir(t))
	for _, p := range paths {
		if got := serve(t, mounted, http.MethodGet, p).Header().Values(header); len(got) != 1 || got[0] != want {
			t.Errorf("%s %s = %q, want %q once", p, header, got, want)
		}
	}
}

// A URL of the app can hold a credential or a Client's id, and Cloud Run logs
// the referring page, so no request says where it came from, not even one to
// the same origin (#4012).
func TestMountDir_SendsNoReferrerOnPagesAndAPIButNotWhenUnset(t *testing.T) {
	headerOnEveryAnswer(t, "Referrer-Policy", "no-referrer", "/", "/portal/sign-in", helloPath, "/_app/nope.json")
}

// No other site may draw the app in a frame (#4702).
func TestMountDir_RefusesFramingOnPagesAndAPIButNotWhenUnset(t *testing.T) {
	headerOnEveryAnswer(t, "Content-Security-Policy", "frame-ancestors 'none'", "/", helloPath)
}

func bigFS() fstest.MapFS {
	return fstest.MapFS{
		"200.html":               {Data: []byte(shell)},
		"_app/immutable/app.js":  {Data: []byte(strings.Repeat("console.log('app');\n", 200))},
		"_app/immutable/pic.png": {Data: []byte(strings.Repeat("png", 600))},
		"small.css":              {Data: []byte("a{}")},
	}
}

func getEncoded(t *testing.T, h http.Handler, reqPath, acceptEncoding string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, reqPath, nil)
	if acceptEncoding != "" {
		req.Header.Set("Accept-Encoding", acceptEncoding)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func decode(t *testing.T, encoding string, body []byte) string {
	t.Helper()
	var r io.Reader
	switch encoding {
	case "br":
		r = brotli.NewReader(bytes.NewReader(body))
	case gzipName:
		gr, err := gzip.NewReader(bytes.NewReader(body))
		if err != nil {
			t.Fatalf("gzip reader: %v", err)
		}
		r = gr
	default:
		t.Fatalf("unexpected encoding %q", encoding)
	}
	out, err := io.ReadAll(r)
	if err != nil {
		t.Fatalf("decode %s: %v", encoding, err)
	}
	return string(out)
}

func TestHandler_CompressesTextFilesByAcceptEncoding(t *testing.T) {
	h := staticweb.New(bigFS())
	want := strings.Repeat("console.log('app');\n", 200)
	tests := []struct {
		name, accept, wantEncoding string
	}{
		{"brotli is preferred", "gzip, deflate, br", "br"},
		{"gzip when brotli is not offered", "gzip, deflate", gzipName},
		{"a refused brotli falls to gzip", "br;q=0, gzip", gzipName},
		{"a refused brotli with a space falls to gzip", "br; q=0.0, gzip", gzipName},
		{"a weighted brotli is still offered", "br;q=0.8", "br"},
		{"a malformed weight is read as offered", "br;q=high", "br"},
		{"no header is not compressed", "", ""},
		{"a wildcard alone is not compressed", "*", ""},
		{"identity is not compressed", "identity", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := getEncoded(t, h, "/_app/immutable/app.js", tt.accept)
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200", rec.Code)
			}
			if got := rec.Header().Get("Content-Encoding"); got != tt.wantEncoding {
				t.Fatalf("Content-Encoding = %q, want %q", got, tt.wantEncoding)
			}
			if got := rec.Header().Get("Vary"); got != "Accept-Encoding" {
				t.Errorf("Vary = %q, want Accept-Encoding", got)
			}
			if tt.wantEncoding == "" {
				if rec.Body.String() != want {
					t.Fatalf("an uncompressed body differs from the file")
				}
				return
			}
			if rec.Body.Len() >= len(want) {
				t.Errorf("compressed body is %d bytes, not smaller than the file's %d", rec.Body.Len(), len(want))
			}
			if got := decode(t, tt.wantEncoding, rec.Body.Bytes()); got != want {
				t.Fatalf("decoded body differs from the file")
			}
		})
	}
}

func TestHandler_ServesTheCachedCompressionAgain(t *testing.T) {
	h := staticweb.New(bigFS())
	first := getEncoded(t, h, "/_app/immutable/app.js", "br")
	second := getEncoded(t, h, "/_app/immutable/app.js", "br")
	if !bytes.Equal(first.Body.Bytes(), second.Body.Bytes()) {
		t.Fatalf("the second brotli response differs from the first")
	}
}

func TestHandler_DoesNotCompressSmallOrBinaryFiles(t *testing.T) {
	h := staticweb.New(bigFS())
	for _, p := range []string{"/small.css", "/_app/immutable/pic.png"} {
		rec := getEncoded(t, h, p, "br, gzip")
		if got := rec.Header().Get("Content-Encoding"); got != "" {
			t.Errorf("%s Content-Encoding = %q, want none", p, got)
		}
		if got := rec.Header().Get("Vary"); got != "" {
			t.Errorf("%s Vary = %q, want none", p, got)
		}
	}
}
