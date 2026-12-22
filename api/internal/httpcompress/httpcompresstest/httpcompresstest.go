// Package httpcompresstest reads a compressed response back in a test.
package httpcompresstest

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/andybalholm/brotli"
)

// Reply is a response read to its end, Raw being its body as it was sent.
type Reply struct {
	StatusCode int
	Header     http.Header
	Raw        []byte
}

// Serve is h's answer to req.
func Serve(h http.Handler, req *http.Request) Reply {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return Read(rec)
}

// Read is what rec recorded. Its headers are the ones that were sent, not any
// set afterwards.
func Read(rec *httptest.ResponseRecorder) Reply {
	resp := rec.Result()
	defer func() { _ = resp.Body.Close() }()
	return Reply{StatusCode: resp.StatusCode, Header: resp.Header, Raw: rec.Body.Bytes()}
}

// Plain is the reply's body, decoded by its Content-Encoding.
func (r Reply) Plain(t *testing.T) string {
	t.Helper()
	var body io.Reader = bytes.NewReader(r.Raw)
	var err error
	switch r.Header.Get("Content-Encoding") {
	case "br":
		body = brotli.NewReader(body)
	case "gzip":
		if body, err = gzip.NewReader(body); err != nil {
			// coverage:ignore reason: the failure branch ends the calling test by design
			t.Fatalf("gzip reader: %v", err)
		}
	}
	plain, err := io.ReadAll(body)
	if err != nil {
		// coverage:ignore reason: the failure branch ends the calling test by design
		t.Fatalf("decode body: %v", err)
	}
	return string(plain)
}
