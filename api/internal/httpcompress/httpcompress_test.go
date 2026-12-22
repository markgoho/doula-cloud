package httpcompress_test

import (
	"bytes"
	"compress/gzip"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/andybalholm/brotli"

	"doula-cloud/api/internal/httpcompress"
)

const (
	br              = "br"
	gz              = "gzip"
	both            = "gzip, br"
	jsonType        = "application/json"
	contentType     = "Content-Type"
	contentEncoding = "Content-Encoding"
	acceptEncoding  = "Accept-Encoding"
	identity        = "identity"
	strongTag       = `"v1"`
	weakTag         = `W/"v1"`
)

var large = `{"items":"` + strings.Repeat("Hannah Sorensen ", 200) + `"}`

// reply is a response read to its end, its body still encoded.
type reply struct {
	StatusCode int
	Header     http.Header
	raw        []byte
}

func run(t *testing.T, method string, header map[string]string, h http.HandlerFunc) reply {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), method, "/api/things", nil)
	for k, v := range header {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	httpcompress.Middleware(h).ServeHTTP(rec, req)
	resp := rec.Result()
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("read body: %v", err)
	}
	return reply{StatusCode: resp.StatusCode, Header: resp.Header, raw: raw}
}

func plainBody(t *testing.T, resp reply) string {
	t.Helper()
	var r io.Reader = bytes.NewReader(resp.raw)
	switch resp.Header.Get(contentEncoding) {
	case br:
		r = brotli.NewReader(r)
	case gz:
		gr, err := gzip.NewReader(r)
		if err != nil {
			t.Fatalf("gzip reader: %v", err)
		}
		r = gr
	}
	out, err := io.ReadAll(r)
	if err != nil {
		t.Fatalf("read body: %v", err)
	}
	return string(out)
}

func answer(status int, body string, header map[string]string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set(contentType, jsonType)
		for k, v := range header {
			w.Header().Set(k, v)
		}
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}
}

func TestMiddleware_NegotiatesTheEncoding(t *testing.T) {
	tests := []struct{ name, accept, want string }{
		{"brotli is preferred", both, br},
		{"gzip when brotli is not offered", "gzip, deflate", gz},
		{"a refused brotli falls to gzip", "br; q=0.0, gzip", gz},
		{"a malformed weight is read as offered", "br;q=high", br},
		{"no header", "", ""},
		{identity, identity, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			header := map[string]string{}
			if tt.accept != "" {
				header[acceptEncoding] = tt.accept
			}
			resp := run(t, http.MethodGet, header, answer(http.StatusCreated, large, map[string]string{"Content-Length": strconv.Itoa(len(large))}))
			if resp.StatusCode != http.StatusCreated {
				t.Errorf("status = %d, want 201", resp.StatusCode)
			}
			if got := resp.Header.Get(contentEncoding); got != tt.want {
				t.Fatalf("Content-Encoding = %q, want %q", got, tt.want)
			}
			if got := resp.Header.Values("Vary"); len(got) != 1 || got[0] != acceptEncoding {
				t.Errorf("Vary = %q, want Accept-Encoding", got)
			}
			wantLength := ""
			if tt.want == "" {
				wantLength = strconv.Itoa(len(large))
			}
			if got := resp.Header.Get("Content-Length"); got != wantLength {
				t.Errorf("Content-Length = %q, want %q", got, wantLength)
			}
			if got := plainBody(t, resp); got != large {
				t.Error("the decoded body differs from what the handler wrote")
			}
		})
	}
}

func TestMiddleware_LeavesAloneWhatItMustNotTransform(t *testing.T) {
	tests := []struct {
		name     string
		method   string
		request  map[string]string
		status   int
		response map[string]string
		body     string
		wantVary bool
	}{
		{name: "one byte under the threshold", body: large[:httpcompress.MinBytes-1], wantVary: true},
		{name: "a zip", body: large, response: map[string]string{contentType: "application/zip"}},
		{name: "a pdf", body: large, response: map[string]string{contentType: "application/pdf"}},
		{name: "an image", body: large, response: map[string]string{contentType: "image/png"}},
		{name: "a csv", body: large, response: map[string]string{contentType: "text/csv; charset=utf-8"}},
		{name: "a malformed content type", body: large, response: map[string]string{contentType: "application/json; charset"}},
		{name: "a json attachment", body: large, response: map[string]string{"Content-Disposition": `attachment; filename="a.json"`}},
		{name: "an already encoded body", body: large, response: map[string]string{contentEncoding: "zstd"}},
		{name: "a partial body", body: large, status: http.StatusPartialContent, response: map[string]string{"Content-Range": "bytes 0-1/2"}},
		{name: "a range request", body: large, request: map[string]string{"Range": "bytes=0-10"}, wantVary: true},
		{name: "a HEAD", method: http.MethodHead, body: large, wantVary: true},
		{name: "a 204", status: http.StatusNoContent},
		{name: "a 304", status: http.StatusNotModified},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			method, status := http.MethodGet, http.StatusOK
			if tt.method != "" {
				method = tt.method
			}
			if tt.status != 0 {
				status = tt.status
			}
			header := map[string]string{acceptEncoding: both}
			maps.Copy(header, tt.request)
			resp := run(t, method, header, answer(status, tt.body, tt.response))
			if resp.StatusCode != status {
				t.Errorf("status = %d, want %d", resp.StatusCode, status)
			}
			if got, want := resp.Header.Get(contentEncoding), tt.response[contentEncoding]; got != want {
				t.Errorf("Content-Encoding = %q, want %q", got, want)
			}
			if got := resp.Header.Get("Vary") == acceptEncoding; got != tt.wantVary {
				t.Errorf("Vary says Accept-Encoding = %v, want %v", got, tt.wantVary)
			}
			if string(resp.raw) != tt.body {
				t.Errorf("body is %d bytes, want the handler's %d untouched", len(resp.raw), len(tt.body))
			}
		})
	}
}

func TestMiddleware_CompressesAProblemBodyAtTheThresholdAcrossWrites(t *testing.T) {
	body := large[:httpcompress.MinBytes]
	resp := run(t, http.MethodGet, map[string]string{acceptEncoding: both}, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set(contentType, "application/problem+json; charset=utf-8")
		w.WriteHeader(http.StatusBadRequest)
		w.WriteHeader(http.StatusOK)
		for i := 0; i < len(body); i += 256 {
			_, _ = w.Write([]byte(body[i : i+256]))
		}
	})
	if resp.StatusCode != http.StatusBadRequest || resp.Header.Get(contentEncoding) != br {
		t.Fatalf("status %d, Content-Encoding %q, want the first status and br", resp.StatusCode, resp.Header.Get(contentEncoding))
	}
	if got := plainBody(t, resp); got != body {
		t.Error("the decoded body differs from what the handler wrote")
	}
}

func TestMiddleware_WeakensAStrongETagOnlyWhenItCompresses(t *testing.T) {
	tests := []struct{ name, accept, etag, want string }{
		{"strong and compressed", br, strongTag, weakTag},
		{"weak and compressed", br, weakTag, weakTag},
		{"strong and plain", identity, strongTag, strongTag},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			resp := run(t, http.MethodGet, map[string]string{acceptEncoding: tt.accept}, answer(http.StatusOK, large, map[string]string{"ETag": tt.etag}))
			if got := resp.Header.Get("ETag"); got != tt.want {
				t.Errorf("ETag = %s, want %s", got, tt.want)
			}
		})
	}
}

func TestMiddleware_DoesNotHoldAStream(t *testing.T) {
	tests := []struct {
		name         string
		contentType  string
		first        string
		wantEncoding string
	}{
		{"an event stream", "text/event-stream", "data: 1\n\n", ""},
		{"json flushed before the threshold", jsonType, `{"n":1}`, ""},
		{"json flushed after the threshold", jsonType, large, br},
		{"a flush before any byte", jsonType, "", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			release := make(chan struct{})
			resume := sync.OnceFunc(func() { close(release) })
			srv := httptest.NewServer(httpcompress.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set(contentType, tt.contentType)
				if tt.first != "" {
					_, _ = w.Write([]byte(tt.first))
				}
				w.(http.Flusher).Flush()
				<-release
				_, _ = w.Write([]byte(large))
			})))
			defer srv.Close()
			defer resume()

			req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, srv.URL, nil)
			if err != nil {
				t.Fatalf("build request: %v", err)
			}
			req.Header.Set(acceptEncoding, both)
			resp, err := srv.Client().Do(req)
			if err != nil {
				t.Fatalf("request: %v", err)
			}
			defer resp.Body.Close()
			if got := resp.Header.Get(contentEncoding); got != tt.wantEncoding {
				t.Fatalf("Content-Encoding = %q, want %q", got, tt.wantEncoding)
			}
			var body io.Reader = resp.Body
			if tt.wantEncoding == br {
				body = brotli.NewReader(resp.Body)
			}
			first := make([]byte, len(tt.first))
			if _, err := io.ReadFull(body, first); err != nil || string(first) != tt.first {
				t.Fatalf("first part = %d bytes, %v; want it before the handler goes on", len(first), err)
			}
			resume()
			rest, err := io.ReadAll(body)
			if err != nil || string(rest) != large {
				t.Fatalf("rest = %d bytes, %v; want %d", len(rest), err, len(large))
			}
		})
	}
}

type deadlineWriter struct {
	*httptest.ResponseRecorder
	flushed bool
}

func (d *deadlineWriter) FlushError() error {
	d.flushed = true
	return nil
}

func TestMiddleware_AResponseControllerReachesTheWriterUnderneath(t *testing.T) {
	under := &deadlineWriter{ResponseRecorder: httptest.NewRecorder()}
	httpcompress.Middleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if u, ok := w.(interface{ Unwrap() http.ResponseWriter }); !ok || u.Unwrap() != http.ResponseWriter(under) {
			t.Error("Unwrap does not return the writer underneath")
		}
		if err := http.NewResponseController(w).Flush(); err != nil {
			t.Errorf("flush: %v", err)
		}
	})).ServeHTTP(under, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/things", nil))
	if !under.flushed {
		t.Error("the flush did not reach the writer underneath")
	}
}

type statusWriter struct {
	*httptest.ResponseRecorder
	statuses []int
}

func (s *statusWriter) WriteHeader(status int) { s.statuses = append(s.statuses, status) }

func TestMiddleware_AnInformationalStatusGoesOutBeforeTheRealOne(t *testing.T) {
	under := &statusWriter{ResponseRecorder: httptest.NewRecorder()}
	httpcompress.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusEarlyHints)
		answer(http.StatusCreated, "{}", nil)(w, r)
	})).ServeHTTP(under, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/things", nil))
	if want := []int{http.StatusEarlyHints, http.StatusCreated}; !slices.Equal(under.statuses, want) {
		t.Errorf("statuses = %v, want %v", under.statuses, want)
	}
}

func TestMiddleware_SendsNothingAPanickingHandlerLeftHeld(t *testing.T) {
	rec := httptest.NewRecorder()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/things", nil)
	req.Header.Set(acceptEncoding, both)
	func() {
		defer func() {
			if recover() == nil {
				t.Error("the panic did not reach the server")
			}
		}()
		httpcompress.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			answer(http.StatusOK, "{}", nil)(w, r)
			panic("broken")
		})).ServeHTTP(rec, req)
	}()
	if rec.Body.Len() != 0 {
		t.Errorf("body = %q, want nothing sent", rec.Body)
	}
}

func TestMiddleware_AHandlerThatWritesNothingIsUntouched(t *testing.T) {
	resp := run(t, http.MethodGet, map[string]string{acceptEncoding: both}, func(http.ResponseWriter, *http.Request) {})
	if resp.StatusCode != http.StatusOK || len(resp.Header) != 0 {
		t.Errorf("status %d, headers %v, want a bare 200", resp.StatusCode, resp.Header)
	}
}

func TestEncode_RoundTrips(t *testing.T) {
	got, err := io.ReadAll(brotli.NewReader(bytes.NewReader(httpcompress.Encode(br, []byte(large)))))
	if err != nil || string(got) != large {
		t.Errorf("brotli round trip = %d bytes, %v", len(got), err)
	}
}
