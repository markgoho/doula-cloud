package main

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/andybalholm/brotli"

	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

const (
	compressibleBytes = 1024
	acceptEncoding    = "Accept-Encoding"
	contentEncoding   = "Content-Encoding"
	gzipName          = "gzip"
)

// reply is a response read to its end, its body still encoded.
type reply struct {
	StatusCode int
	Header     http.Header
	raw        []byte
}

func decodedBody(t *testing.T, resp reply) string {
	t.Helper()
	var r io.Reader = bytes.NewReader(resp.raw)
	switch resp.Header.Get(contentEncoding) {
	case "br":
		r = brotli.NewReader(r)
	case gzipName:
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

// #3742, on the route table doula-api serves.
func TestRoutes_CompressesJSONAndLeavesTheRestAlone(t *testing.T) {
	db := testdb.New(t)
	practice := fixture.Practice(t, db)
	owner := fixture.Staff(t, db, practice, fixture.Owner())
	for i := range 25 {
		fixture.Client(t, db, practice, fixture.ClientName("Client "+strconv.Itoa(i)), fixture.ClientEmail("client"+strconv.Itoa(i)+"@example.test"))
	}
	deps := testDeps()
	deps.DB = db.App
	deps.Verifier = authntest.Verifier{UID: owner.UID, AuthTime: time.Now()} //nolint:forbidigo // #773: a test's recent sign-in, not a production request path
	handler, _, _ := routes(deps)
	session := authntest.SeedSessionWithSecondFactor(t, db.App, owner.UID, true)

	send := func(t *testing.T, method, path, body string, header map[string]string) reply {
		t.Helper()
		req := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
		authntest.AddSessionCookie(req, session)
		req.Header.Set("Authorization", "Bearer recent-sign-in")
		for k, v := range header {
			req.Header.Set(k, v)
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		resp := rec.Result()
		defer resp.Body.Close()
		raw, err := io.ReadAll(resp.Body)
		if err != nil {
			t.Fatalf("read body: %v", err)
		}
		return reply{StatusCode: resp.StatusCode, Header: resp.Header, raw: raw}
	}

	base := "/api/practices/" + practice.ID
	clients := base + "/clients"
	clientList := clients + "?all=true"
	plain := decodedBody(t, send(t, http.MethodGet, clientList, "", nil))
	if len(plain) < compressibleBytes {
		t.Fatalf("the Clients list is %d bytes, too small to try", len(plain))
	}

	tests := []struct {
		name, method, path, body string
		header                   map[string]string
		wantType, wantEncoding   string
		wantVary                 bool
		wantBody                 string
	}{
		{name: "brotli", method: http.MethodGet, path: clientList, header: map[string]string{acceptEncoding: "br, gzip"}, wantType: consultationrequest.ContentTypeJSON, wantEncoding: "br", wantVary: true, wantBody: plain},
		{name: gzipName, method: http.MethodGet, path: clientList, header: map[string]string{acceptEncoding: gzipName}, wantType: consultationrequest.ContentTypeJSON, wantEncoding: gzipName, wantVary: true, wantBody: plain},
		{name: "no Accept-Encoding", method: http.MethodGet, path: clientList, wantType: consultationrequest.ContentTypeJSON, wantVary: true, wantBody: plain},
		{name: "a range request", method: http.MethodGet, path: clientList, header: map[string]string{acceptEncoding: "br", "Range": "bytes=0-9"}, wantType: consultationrequest.ContentTypeJSON, wantVary: true, wantBody: plain},
		{name: "a HEAD", method: http.MethodHead, path: clientList, header: map[string]string{acceptEncoding: "br"}, wantType: consultationrequest.ContentTypeJSON, wantVary: true},
		{name: "small JSON", method: http.MethodGet, path: "/api/hello", header: map[string]string{acceptEncoding: "br"}, wantType: consultationrequest.ContentTypeJSON, wantVary: true},
		{name: "the export ZIP", method: http.MethodGet, path: base + "/export", header: map[string]string{acceptEncoding: "br"}, wantType: "application/zip"},
		{name: "a CSV download", method: http.MethodPost, path: clients + "/export", body: `{"all":true}`, header: map[string]string{acceptEncoding: "br"}, wantType: "text/csv; charset=utf-8"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			resp := send(t, tt.method, tt.path, tt.body, tt.header)
			if resp.StatusCode != http.StatusOK || resp.Header.Get("Content-Type") != tt.wantType {
				t.Fatalf("status %d, Content-Type %q, want 200 and %q", resp.StatusCode, resp.Header.Get("Content-Type"), tt.wantType)
			}
			if got := resp.Header.Get(contentEncoding); got != tt.wantEncoding {
				t.Errorf("Content-Encoding = %q, want %q", got, tt.wantEncoding)
			}
			if got := resp.Header.Get("Vary") == acceptEncoding; got != tt.wantVary {
				t.Errorf("Vary says Accept-Encoding = %v, want %v", got, tt.wantVary)
			}
			if got := decodedBody(t, resp); tt.wantBody != "" && got != tt.wantBody {
				t.Errorf("decoded body = %d bytes, want the uncompressed response's %d", len(got), len(tt.wantBody))
			}
		})
	}

	t.Run("a replay is compressed for its own request and stored plain", func(t *testing.T) {
		client := fixture.Client(t, db, practice)
		path := clients + "/" + client.ID + "/notes"
		body := `{"body":"` + strings.Repeat("prefers mornings ", 100) + `"}`
		key := "compressed-note"
		first := send(t, http.MethodPost, path, body, map[string]string{acceptEncoding: "br", "Idempotency-Key": key})
		replay := send(t, http.MethodPost, path, body, map[string]string{acceptEncoding: gzipName, "Idempotency-Key": key})
		if first.StatusCode != http.StatusCreated || first.Header.Get(contentEncoding) != "br" {
			t.Fatalf("first = %d %q, want 201 br", first.StatusCode, first.Header.Get(contentEncoding))
		}
		if replay.StatusCode != http.StatusCreated || replay.Header.Get(contentEncoding) != gzipName {
			t.Fatalf("replay = %d %q, want 201 gzip", replay.StatusCode, replay.Header.Get(contentEncoding))
		}
		var stored []byte
		if err := db.Admin.QueryRowContext(t.Context(), `SELECT response_body FROM idempotency_keys WHERE key = $1`, key).Scan(&stored); err != nil {
			t.Fatalf("read the stored response: %v", err)
		}
		if got := decodedBody(t, first); got != string(stored) {
			t.Errorf("the stored body is not the plain response")
		}
		if got := decodedBody(t, replay); got != string(stored) {
			t.Errorf("the replayed body differs from the stored one")
		}
	})
}
