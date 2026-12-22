package main

import (
	"compress/gzip"
	"io"
	"net/http"
	"testing"

	"github.com/andybalholm/brotli"

	"doula-cloud/api/internal/testdb"
)

const (
	practicesPath  = "/api/practices"
	gzipName       = "gzip"
	acceptEncoding = "Accept-Encoding"
)

// #3742, on the route table doula-ops serves.
func TestRoutes_CompressesJSONByAcceptEncoding(t *testing.T) {
	s := newOpsStack(t, false)
	for range 6 {
		testdb.SeedPractice(t, s.db, "Rooted Birth Collective")
	}
	cookie := s.signedInCookie()
	plain := s.list(practicesPath, cookie).Body.String()
	if len(plain) < 1024 {
		t.Fatalf("the Practice list is %d bytes, too small to try", len(plain))
	}

	tests := []struct {
		name, method, path string
		header             http.Header
		wantEncoding       string
		wantBody           string
	}{
		{"brotli", http.MethodGet, practicesPath, http.Header{acceptEncoding: {"gzip, br"}}, "br", plain},
		{gzipName, http.MethodGet, practicesPath, http.Header{acceptEncoding: {gzipName}}, gzipName, plain},
		{"no Accept-Encoding", http.MethodGet, practicesPath, nil, "", plain},
		{"a range request", http.MethodGet, practicesPath, http.Header{acceptEncoding: {"br"}, "Range": {"bytes=0-9"}}, "", plain},
		{"a HEAD", http.MethodHead, practicesPath, http.Header{acceptEncoding: {"br"}}, "", ""},
		{"small JSON", http.MethodGet, "/api/health", http.Header{acceptEncoding: {"br"}}, "", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			resp := s.send(tt.method, tt.path, cookie, tt.header, nil).Result()
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				t.Fatalf("status = %d, want 200", resp.StatusCode)
			}
			if got := resp.Header.Get("Content-Encoding"); got != tt.wantEncoding {
				t.Fatalf("Content-Encoding = %q, want %q", got, tt.wantEncoding)
			}
			if got := resp.Header.Get("Vary"); got != acceptEncoding {
				t.Errorf("Vary = %q, want Accept-Encoding", got)
			}
			var r io.Reader = resp.Body
			switch tt.wantEncoding {
			case "br":
				r = brotli.NewReader(resp.Body)
			case gzipName:
				gr, err := gzip.NewReader(resp.Body)
				if err != nil {
					t.Fatalf("gzip reader: %v", err)
				}
				r = gr
			}
			body, err := io.ReadAll(r)
			if err != nil {
				t.Fatalf("read body: %v", err)
			}
			if tt.wantBody != "" && string(body) != tt.wantBody {
				t.Errorf("decoded body = %d bytes, want the uncompressed response's %d", len(body), len(tt.wantBody))
			}
		})
	}
}
