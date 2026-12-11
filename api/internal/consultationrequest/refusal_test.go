package consultationrequest_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"doula-cloud/api/internal/consultationrequest"
)

// A form post that is not refused by a limit is answered by the handler
// behind the wrapper, body and all; only the 429 becomes a redirect.
func TestTheTryLaterWrapperTouchesNothingButATooManyRequests(t *testing.T) {
	answer := func(status int, body string) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(status)
			_, _ = w.Write([]byte(body))
		})
	}
	send := func(contentType string, h http.Handler) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/", strings.NewReader("a=b"))
		req.Header.Set("Content-Type", contentType)
		rec := httptest.NewRecorder()
		consultationrequest.FormRefusalsToPages(h).ServeHTTP(rec, req)
		return rec
	}

	if rec := send("application/x-www-form-urlencoded", answer(http.StatusOK, "kept")); rec.Code != http.StatusOK || rec.Body.String() != "kept" {
		t.Errorf("a form answer = %d %q, want 200 kept as written", rec.Code, rec.Body.String())
	}
	rec := send("application/x-www-form-urlencoded", answer(http.StatusTooManyRequests, `{"code":"RATE_LIMITED"}`))
	if rec.Code != http.StatusSeeOther || rec.Header().Get("Location") != tryLaterURL || rec.Body.Len() != 0 {
		t.Errorf("a form 429 = %d %q with %d body bytes, want a 303 to the try-later page and no body", rec.Code, rec.Header().Get("Location"), rec.Body.Len())
	}
	if rec := send("application/json", answer(http.StatusTooManyRequests, "{}")); rec.Code != http.StatusTooManyRequests {
		t.Errorf("a JSON 429 = %d, want it left a 429", rec.Code)
	}
}

// A failure of the database that is a Postgres error is logged by its
// SQLSTATE and by nothing else.
func TestAFailureOfTheDatabaseIsLoggedByItsSQLStateAlone(t *testing.T) {
	e := newEnv(t)
	logged := captureLog(t)
	e.exec(`ALTER FUNCTION consultation_request_receive(text, text, text, text, text, timestamptz) RENAME TO consultation_request_receive_gone`)

	v := valid()
	v.Set("name", typedValue)
	requireRedirect(t, e.postForm(slug, v), tryLaterURL)
	if out := logged(); !strings.Contains(out, "42883") || strings.Contains(strings.ToUpper(out), "SENTINEL") {
		t.Errorf("log = %q, want the SQLSTATE for a missing function and no typed value", out)
	}
}
