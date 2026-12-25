package ratelimit_test

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func okHandler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
}

func ipRule(t *testing.T, db *testdb.DB, endpoint string, maxRequests int, window time.Duration) *httptest.Server {
	t.Helper()
	handler := ratelimit.Wrap(db.App, endpoint, []ratelimit.Rule{ratelimit.IPRule(maxRequests, window)})(okHandler())
	srv := httptest.NewServer(handler)
	t.Cleanup(srv.Close)
	return srv
}

func get(t *testing.T, srv *httptest.Server) *http.Response {
	t.Helper()
	return getURL(t, srv.URL)
}

func getURL(t *testing.T, url string) *http.Response {
	t.Helper()
	return reqtest.Get(t, url)
}

// TestWrap_UnderLimitPasses proves every request up to and including Max
// within a window reaches the wrapped handler.
func TestWrap_UnderLimitPasses(t *testing.T) {
	db := testdb.New(t)
	srv := ipRule(t, db, "test_under", 3, time.Hour)

	for i := 1; i <= 3; i++ {
		resp := get(t, srv)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("request %d: status = %d, want 200", i, resp.StatusCode)
		}
	}
}

// TestWrap_OverLimitRefuses proves the request past Max is refused with
// docs/api-design.md's structured error body and a Retry-After header,
// and that a further request restates the refusal rather than passing.
func TestWrap_OverLimitRefuses(t *testing.T) {
	db := testdb.New(t)
	srv := ipRule(t, db, "test_over", 2, time.Hour)

	for i := 1; i <= 2; i++ {
		resp := get(t, srv)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("request %d: status = %d, want 200", i, resp.StatusCode)
		}
	}

	resp := get(t, srv)
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("status = %d, want 429", resp.StatusCode)
	}
	if resp.Header.Get("Retry-After") == "" {
		t.Fatal("Retry-After header missing")
	}
	if resp.Header.Get("RateLimit-Limit") != "2" {
		t.Fatalf("RateLimit-Limit = %q, want 2", resp.Header.Get("RateLimit-Limit"))
	}

	body := apierrtest.Decode(t, resp)
	if body.Code != apierr.CodeRateLimited {
		t.Fatalf("code = %q, want %q", body.Code, apierr.CodeRateLimited)
	}
	if body.Message == "" {
		t.Fatal("message empty")
	}

	// A refusal is recorded, so repeated refusals against one address can
	// be seen after the fact.
	var count int
	if err := db.Admin.QueryRowContext(t.Context(),
		`SELECT count(*) FROM rate_limit_refusals WHERE endpoint = 'test_over' AND dimension = 'ip'`,
	).Scan(&count); err != nil {
		t.Fatalf("count refusals: %v", err)
	}
	if count != 1 {
		t.Fatalf("refusal rows = %d, want 1", count)
	}
}

// TestWrap_SuccessHeadersReportTheTightestRule proves a passing request
// still carries docs/api-design.md section 6's informational headers,
// reporting whichever rule is closest to its own cap.
func TestWrap_SuccessHeadersReportTheTightestRule(t *testing.T) {
	db := testdb.New(t)
	handler := ratelimit.Wrap(db.App, "test_headers", []ratelimit.Rule{
		ratelimit.IPRule(10, time.Hour),
		ratelimit.PathValueRule("id", 3, time.Hour),
	})(okHandler())
	mux := http.NewServeMux()
	mux.Handle("GET /widgets/{id}", handler)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	resp := getURL(t, srv.URL+"/widgets/w1")
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want 200", resp.StatusCode)
	}
	if resp.Header.Get("RateLimit-Limit") != "3" {
		t.Fatalf("RateLimit-Limit = %q, want 3 (the tighter of the two rules)", resp.Header.Get("RateLimit-Limit"))
	}
	if resp.Header.Get("RateLimit-Remaining") != "2" {
		t.Fatalf("RateLimit-Remaining = %q, want 2", resp.Header.Get("RateLimit-Remaining"))
	}
}

// TestWrap_WindowRollsOff proves a bucket past its own window resets
// rather than staying refused forever.
func TestWrap_WindowRollsOff(t *testing.T) {
	db := testdb.New(t)
	srv := ipRule(t, db, "test_rollover", 1, time.Hour)

	first := get(t, srv)
	_ = first.Body.Close()
	if first.StatusCode != http.StatusOK {
		t.Fatalf("first request: status = %d, want 200", first.StatusCode)
	}

	blocked := get(t, srv)
	_ = blocked.Body.Close()
	if blocked.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("second request within window: status = %d, want 429", blocked.StatusCode)
	}

	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE rate_limit_buckets SET window_start = now() - interval '2 hours' WHERE key = 'test_rollover:ip:127.0.0.1'`,
	); err != nil {
		t.Fatalf("age out bucket: %v", err)
	}

	after := get(t, srv)
	_ = after.Body.Close()
	if after.StatusCode != http.StatusOK {
		t.Fatalf("request after window rollover: status = %d, want 200", after.StatusCode)
	}
}

// TestWrap_DifferentSubjectsDoNotShareACounter proves two different keys
// on the same Rule are counted independently -- refusing one IP must not
// refuse another.
func TestWrap_DifferentSubjectsDoNotShareACounter(t *testing.T) {
	db := testdb.New(t)
	handler := ratelimit.Wrap(db.App, "test_subjects", []ratelimit.Rule{ratelimit.IPRule(1, time.Hour)})(okHandler())
	srv := httptest.NewServer(handler)
	t.Cleanup(srv.Close)

	req1 := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	req1.RemoteAddr = "10.0.0.1:1"
	req2 := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	req2.RemoteAddr = "10.0.0.2:1"

	rec1a := httptest.NewRecorder()
	handler.ServeHTTP(rec1a, req1)
	if rec1a.Code != http.StatusOK {
		t.Fatalf("subject 1, request 1: status = %d, want 200", rec1a.Code)
	}

	rec2a := httptest.NewRecorder()
	handler.ServeHTTP(rec2a, req2)
	if rec2a.Code != http.StatusOK {
		t.Fatalf("subject 2, request 1: status = %d, want 200 (must not share subject 1's counter)", rec2a.Code)
	}

	rec1b := httptest.NewRecorder()
	handler.ServeHTTP(rec1b, req1)
	if rec1b.Code != http.StatusTooManyRequests {
		t.Fatalf("subject 1, request 2: status = %d, want 429", rec1b.Code)
	}
}

// TestWrap_MultipleRulesEachEnforced proves a second Rule still refuses
// even when the first Rule's key is fresh on every request -- neither
// dimension alone can be evaded by varying the other.
func TestWrap_MultipleRulesEachEnforced(t *testing.T) {
	db := testdb.New(t)
	calls := 0
	freshEveryTime := ratelimit.Rule{
		Dimension: "fresh",
		Key: func(_ *http.Request) (string, bool) {
			calls++
			return http.StatusText(calls), true // a distinct key every call
		},
		Max:    1000,
		Window: time.Hour,
	}
	handler := ratelimit.Wrap(db.App, "test_multi", []ratelimit.Rule{freshEveryTime, ratelimit.IPRule(1, time.Hour)})(okHandler())

	req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	req.RemoteAddr = "10.0.0.9:1"

	rec1 := httptest.NewRecorder()
	handler.ServeHTTP(rec1, req)
	if rec1.Code != http.StatusOK {
		t.Fatalf("request 1: status = %d, want 200", rec1.Code)
	}

	rec2 := httptest.NewRecorder()
	handler.ServeHTTP(rec2, req)
	if rec2.Code != http.StatusTooManyRequests {
		t.Fatalf("request 2: status = %d, want 429 from the IP rule despite the fresh-key rule never repeating", rec2.Code)
	}
}

// TestBearerTokenRule_KeysByTokenDigest proves BearerTokenRule counts a
// presented Bearer token, independently per token, and that the same
// token replayed past Max is refused.
func TestBearerTokenRule_KeysByTokenDigest(t *testing.T) {
	db := testdb.New(t)
	handler := ratelimit.Wrap(db.App, "test_bearer", []ratelimit.Rule{ratelimit.BearerTokenRule(1, time.Hour)})(okHandler())

	reqA1 := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	reqA1.Header.Set("Authorization", "Bearer token-a")
	recA1 := httptest.NewRecorder()
	handler.ServeHTTP(recA1, reqA1)
	if recA1.Code != http.StatusOK {
		t.Fatalf("token-a, request 1: status = %d, want 200", recA1.Code)
	}

	reqB1 := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	reqB1.Header.Set("Authorization", "Bearer token-b")
	recB1 := httptest.NewRecorder()
	handler.ServeHTTP(recB1, reqB1)
	if recB1.Code != http.StatusOK {
		t.Fatalf("token-b, request 1: status = %d, want 200 (must not share token-a's counter)", recB1.Code)
	}

	reqA2 := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
	reqA2.Header.Set("Authorization", "Bearer token-a")
	recA2 := httptest.NewRecorder()
	handler.ServeHTTP(recA2, reqA2)
	if recA2.Code != http.StatusTooManyRequests {
		t.Fatalf("token-a, request 2: status = %d, want 429", recA2.Code)
	}
}

// TestPathValueRule_KeysByNamedPathParameter proves PathValueRule counts
// by the named path parameter, independently per value -- the pre-account
// Offer routes' "subject" dimension.
func TestPathValueRule_KeysByNamedPathParameter(t *testing.T) {
	db := testdb.New(t)
	mux := http.NewServeMux()
	mux.Handle("GET /offers/{offerId}",
		ratelimit.Wrap(db.App, "test_offer", []ratelimit.Rule{ratelimit.PathValueRule("offerId", 1, time.Hour)})(okHandler()))
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	first := getURL(t, srv.URL+"/offers/offer-a")
	_ = first.Body.Close()
	if first.StatusCode != http.StatusOK {
		t.Fatalf("offer-a, request 1: status = %d, want 200", first.StatusCode)
	}

	otherOffer := getURL(t, srv.URL+"/offers/offer-b")
	_ = otherOffer.Body.Close()
	if otherOffer.StatusCode != http.StatusOK {
		t.Fatalf("offer-b, request 1: status = %d, want 200 (must not share offer-a's counter)", otherOffer.StatusCode)
	}

	second := getURL(t, srv.URL+"/offers/offer-a")
	_ = second.Body.Close()
	if second.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("offer-a, request 2: status = %d, want 429", second.StatusCode)
	}
}

// TestWrap_AddressScaleMultipliesOnlyTheAddressCap proves the e2e stack's
// switch (#1858): with a scale of 3, an IPRule of 2 lets six requests
// through and refuses the seventh, while a Bearer-token rule of 2 on the
// same endpoint is held to 2.
func TestWrap_AddressScaleMultipliesOnlyTheAddressCap(t *testing.T) {
	db := testdb.New(t)
	ratelimit.SetAddressScale(3)
	t.Cleanup(func() { ratelimit.SetAddressScale(1) })

	address := httptest.NewServer(ratelimit.Wrap(db.App, "test_scaled_ip", []ratelimit.Rule{ratelimit.IPRule(2, time.Hour)})(okHandler()))
	t.Cleanup(address.Close)
	for i := 1; i <= 6; i++ {
		resp := get(t, address)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("request %d: status = %d, want 200 under a scaled cap of 6", i, resp.StatusCode)
		}
		if i == 6 && resp.Header.Get("RateLimit-Limit") != "6" {
			t.Fatalf("RateLimit-Limit = %q, want the scaled 6", resp.Header.Get("RateLimit-Limit"))
		}
	}
	resp := get(t, address)
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("request 7: status = %d, want 429", resp.StatusCode)
	}

	token := ratelimit.Wrap(db.App, "test_scaled_token", []ratelimit.Rule{ratelimit.BearerTokenRule(2, time.Hour)})(okHandler())
	for i := 1; i <= 3; i++ {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
		req.Header.Set("Authorization", "Bearer one-token")
		rec := httptest.NewRecorder()
		token.ServeHTTP(rec, req)
		want := http.StatusOK
		if i == 3 {
			want = http.StatusTooManyRequests
		}
		if rec.Code != want {
			t.Fatalf("token request %d: status = %d, want %d (a token cap is not scaled)", i, rec.Code, want)
		}
	}
}

// TestWrap_SkippedRuleIsNotCounted proves a Rule whose Key reports ok=false
// is skipped rather than counted against an empty key -- a request with no
// Bearer token must not spend BearerTokenRule's budget.
func TestWrap_SkippedRuleIsNotCounted(t *testing.T) {
	db := testdb.New(t)
	handler := ratelimit.Wrap(db.App, "test_skip", []ratelimit.Rule{ratelimit.BearerTokenRule(1, time.Hour)})(okHandler())

	for i := 1; i <= 5; i++ {
		req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("request %d with no Bearer token: status = %d, want 200 (rule should be skipped, not counted)", i, rec.Code)
		}
	}
}

// TestWrap_ForgedForwardedForDoesNotOpenAFreshBucket proves a caller who
// writes a new X-Forwarded-For value on every request is still refused
// by IPRule (#1865): the proxies append the real caller after that text,
// and IPRule keys on the appended address, not on the caller's own. The
// two shapes are the two ways in -- direct to Cloud Run, and through the
// Firebase Hosting rewrite with its edge on the right.
func TestWrap_ForgedForwardedForDoesNotOpenAFreshBucket(t *testing.T) {
	shapes := []struct {
		name   string
		suffix string
	}{
		{name: "direct to Cloud Run", suffix: ", 203.0.113.7"},
		{name: "through the Hosting rewrite", suffix: ", 203.0.113.7, 74.125.210.71"},
	}
	for _, shape := range shapes {
		t.Run(shape.name, func(t *testing.T) {
			db := testdb.New(t)
			handler := ratelimit.Wrap(db.App, "test_forged_xff", []ratelimit.Rule{ratelimit.IPRule(3, time.Hour)})(okHandler())

			forged := []string{"198.51.100.1", "198.51.100.2", "198.51.100.3", "198.51.100.4"}
			for i, first := range forged {
				req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
				req.Header.Set("X-Forwarded-For", first+shape.suffix)
				rec := httptest.NewRecorder()
				handler.ServeHTTP(rec, req)

				want := http.StatusOK
				if i == len(forged)-1 {
					want = http.StatusTooManyRequests
				}
				if rec.Code != want {
					t.Fatalf("request %d with forged first entry %s: status = %d, want %d", i+1, first, rec.Code, want)
				}
			}

			var key string
			if err := db.Admin.QueryRowContext(t.Context(),
				`SELECT key_value FROM rate_limit_refusals WHERE endpoint = 'test_forged_xff'`,
			).Scan(&key); err != nil {
				t.Fatalf("read refusal: %v", err)
			}
			if key != "203.0.113.7" {
				t.Fatalf("refusal recorded against %q, want the appended caller 203.0.113.7", key)
			}
		})
	}
}

// siteLimits is an address's hour, its day and the whole site's day, one Wrap
// each, as a public endpoint that costs money mounts them (#4571).
func siteLimits(db *testdb.DB, hour, day, site int) http.Handler {
	h := okHandler()
	h = ratelimit.Wrap(db.App, "test_site", []ratelimit.Rule{ratelimit.SiteRule(site, 24*time.Hour)})(h)
	h = ratelimit.Wrap(db.App, "test_site_day", []ratelimit.Rule{ratelimit.IPRule(day, 24*time.Hour).WithReason("address-day")})(h)
	return ratelimit.Wrap(db.App, "test_site_hour", []ratelimit.Rule{ratelimit.IPRule(hour, time.Hour).WithReason("address-hour")})(h)
}

func serveFrom(t *testing.T, h http.Handler, address string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/", nil)
	req.RemoteAddr = address + ":1234"
	h.ServeHTTP(rec, req)
	return rec
}

func requireRefusedFor(t *testing.T, rec *httptest.ResponseRecorder, reason string) {
	t.Helper()
	resp := rec.Result()
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("status = %d, want 429", resp.StatusCode)
	}
	body := apierrtest.Decode(t, resp)
	if body.Code != apierr.CodeRateLimited || body.Reason != reason {
		t.Fatalf("refusal = %+v, want %q with reason %q", body, apierr.CodeRateLimited, reason)
	}
	wait := map[string]string{"site": "24 hours", "address-day": "24 hours", "address-hour": "60 minutes", "ip": "60 minutes"}[reason]
	want := "Too many tries in a short time. Try again in " + wait + "."
	if body.Message != want {
		t.Fatalf("message = %q, want %q", body.Message, want)
	}
}

func TestSiteRule_CountsEveryAddressTogether(t *testing.T) {
	db := testdb.New(t)
	h := siteLimits(db, 10, 10, 2)

	for _, address := range []string{"203.0.113.1", "203.0.113.2"} {
		if rec := serveFrom(t, h, address); rec.Code != http.StatusOK {
			t.Fatalf("%s: status = %d, want 200", address, rec.Code)
		}
	}

	requireRefusedFor(t, serveFrom(t, h, "203.0.113.3"), "site")
}

func TestSiteRule_AnAddressOverItsOwnLimitDoesNotSpendTheSites(t *testing.T) {
	db := testdb.New(t)
	h := siteLimits(db, 1, 10, 2)

	serveFrom(t, h, "203.0.113.1")
	for range 3 {
		requireRefusedFor(t, serveFrom(t, h, "203.0.113.1"), "address-hour")
	}

	if rec := serveFrom(t, h, "203.0.113.2"); rec.Code != http.StatusOK {
		t.Fatalf("another address: status = %d, want 200", rec.Code)
	}
}

func TestWithReason_TellsAnHoursLimitFromADays(t *testing.T) {
	db := testdb.New(t)
	h := siteLimits(db, 10, 1, 10)

	serveFrom(t, h, "203.0.113.1")

	requireRefusedFor(t, serveFrom(t, h, "203.0.113.1"), "address-day")
}

func TestWrap_ARefusalWithNoNameOfItsOwnGivesTheDimension(t *testing.T) {
	db := testdb.New(t)
	h := ratelimit.Wrap(db.App, "test_reason", []ratelimit.Rule{ratelimit.IPRule(1, time.Hour)})(okHandler())

	serveFrom(t, h, "203.0.113.1")

	requireRefusedFor(t, serveFrom(t, h, "203.0.113.1"), "ip")
}
