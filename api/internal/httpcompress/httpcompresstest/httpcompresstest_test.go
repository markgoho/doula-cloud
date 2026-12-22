package httpcompresstest_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"doula-cloud/api/internal/httpcompress"
	"doula-cloud/api/internal/httpcompress/httpcompresstest"
)

func TestServe_ReadsEachEncodingBack(t *testing.T) {
	const want = `{"message":"hello world"}`
	for _, encoding := range []string{"", "br", "gzip"} {
		t.Run("encoding "+encoding, func(t *testing.T) {
			sent := []byte(want)
			if encoding != "" {
				sent = httpcompress.Encode(encoding, sent)
			}
			reply := httpcompresstest.Serve(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Encoding", encoding)
				w.WriteHeader(http.StatusAccepted)
				_, _ = w.Write(sent)
			}), httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil))
			if reply.StatusCode != http.StatusAccepted || string(reply.Raw) != string(sent) {
				t.Errorf("reply = %d with %d bytes, want 202 with the %d sent", reply.StatusCode, len(reply.Raw), len(sent))
			}
			if got := reply.Plain(t); got != want {
				t.Errorf("Plain = %q, want %q", got, want)
			}
		})
	}
}
