package devicetime_test

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/devicetime"
)

func TestMiddleware_CarriesTheDevicesTimeBesideTheServers(t *testing.T) {
	now := time.Date(2027, 1, 5, 17, 0, 0, 0, time.UTC)
	var at, received *time.Time
	handler := clock.Middleware(func() time.Time { return now })(devicetime.Middleware(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		at, received = devicetime.From(r.Context()), devicetime.Received(r.Context())
	})))
	send := func(header string) int {
		at, received = nil, nil
		r := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/", nil)
		if header != "" {
			r.Header.Set(devicetime.Header, header)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w.Code
	}

	if code := send("2027-01-05T14:14:00Z"); code != http.StatusOK || at == nil || !at.Equal(now.Add(-166*time.Minute)) || received == nil || !received.Equal(now) {
		t.Fatalf("held write: %d, written %v, received %v", code, at, received)
	}
	if code := send(""); code != http.StatusOK || at != nil || received != nil {
		t.Fatalf("write sent at once: %d, written %v, received %v", code, at, received)
	}
	if code := send("this afternoon"); code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", code)
	}
}
