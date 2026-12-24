package consultationrequest_test

import (
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/csrf"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	fName        = consultationrequest.FieldName
	fEmail       = consultationrequest.FieldEmail
	fPhone       = consultationrequest.FieldPhone
	fMessage     = consultationrequest.FieldMessage
	danaEmail    = "dana@example.com"
	danaName     = "Dana Whitfield"
	danaPhone    = "585-555-0147"
	danaGiven    = "Dana"
	typedValue   = "SENTINELNAME"
	appOrigin    = "https://app.example"
	publicOrigin = "https://doula.cloud"
	practiceName = "Rochester Doulas"
	slug         = "rochester-doulas"
	sentURL      = "https://doula.cloud/p/rochester-doulas/request/sent"
	closedURL    = "https://doula.cloud/request/closed"
	notSentURL   = "https://doula.cloud/request/not-sent"
	tryLaterURL  = "https://doula.cloud/request/try-later"
)

var opened = time.Date(2026, time.December, 14, 15, 0, 0, 0, time.UTC)

// env is a Practice named Rochester Doulas with its request link on, an
// Owner, an Admin and a Doula, and the public endpoint served the way the
// BFF serves it: behind csrf.WrapWithPublic, with the clock the test
// holds.
type env struct {
	t          *testing.T
	db         *testdb.DB
	srv        *httptest.Server
	practiceID string
	owner      fixture.StaffRecord
	admin      fixture.StaffRecord
	doula      fixture.StaffRecord
	now        atomic.Int64
	callers    atomic.Int64
}

func newEnv(t *testing.T) *env {
	t.Helper()
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName(practiceName))
	e := &env{
		t:          t,
		db:         db,
		practiceID: p.ID,
		owner:      fixture.Staff(t, db, p, fixture.Owner()),
		admin:      fixture.Staff(t, db, p, fixture.Admin()),
		doula:      fixture.Staff(t, db, p, fixture.Doula()),
	}
	e.now.Store(opened.UnixNano())
	e.serve(db.App)
	e.exec(`UPDATE practices SET slug = $2 WHERE id = $1`, p.ID, slug)
	e.linkOn()
	return e
}

func (e *env) serve(app *sql.DB) {
	mux := http.NewServeMux()
	g := staffauth.NewGatedRouter(mux, app)
	consultationrequest.Mount(idempotency.NewRouter(g, app), app)
	handler := csrf.WrapWithPublic([]string{appOrigin}, []string{publicOrigin},
		clock.Middleware(func() time.Time { return time.Unix(0, e.now.Load()).UTC() })(mux))
	e.srv = httptest.NewServer(handler)
	e.t.Cleanup(e.srv.Close)
}

func (e *env) exec(query string, args ...any) {
	e.t.Helper()
	if _, err := e.db.Admin.ExecContext(e.t.Context(), query, args...); err != nil {
		e.t.Fatalf("exec %q: %v", query, err)
	}
}

func (e *env) linkOn() {
	e.t.Helper()
	e.exec(`INSERT INTO practice_request_links (practice_id, enabled, page_state) VALUES ($1, true, 'live')
	        ON CONFLICT (practice_id) DO UPDATE SET enabled = true, page_state = 'live'`, e.practiceID)
}

func (e *env) linkOff() {
	e.t.Helper()
	e.exec(`UPDATE practice_request_links SET enabled = false, page_state = NULL WHERE practice_id = $1`, e.practiceID)
}

func (e *env) advance(d time.Duration) {
	e.now.Add(int64(d))
}

func (e *env) endpoint(slugValue string) string {
	return e.srv.URL + "/api/public/practices/" + slugValue + "/consultation-requests"
}

// valid is a request every check accepts.
func valid() url.Values {
	return url.Values{
		fName:    {danaName},
		fEmail:   {danaEmail},
		fPhone:   {danaPhone},
		fMessage: {"We are due in March and want a birth doula."},
	}
}

func (e *env) noRedirect() *http.Client {
	return &http.Client{
		Transport:     e.srv.Client().Transport,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}

// opt shapes a request before it is sent.
type opt func(*http.Request)

// postForm sends v as a URL-encoded form.
func (e *env) postForm(slugValue string, v url.Values, opts ...opt) answer {
	e.t.Helper()
	return e.do(slugValue, "application/x-www-form-urlencoded", v.Encode(), opts...)
}

// postJSON sends body as JSON.
func (e *env) postJSON(slugValue, body string, opts ...opt) answer {
	e.t.Helper()
	return e.do(slugValue, "application/json", body, opts...)
}

func (e *env) do(slugValue, contentType, body string, opts ...opt) answer {
	e.t.Helper()
	req, err := http.NewRequestWithContext(e.t.Context(), http.MethodPost, e.endpoint(slugValue), strings.NewReader(body))
	if err != nil {
		e.t.Fatalf("build request: %v", err)
	}
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("Origin", publicOrigin)
	req.Header.Set("X-Forwarded-For", fmt.Sprintf("172.16.%d.%d", e.callers.Add(1)/250, e.callers.Load()%250))
	for _, o := range opts {
		o(req)
	}
	resp, err := e.noRedirect().Do(req)
	if err != nil {
		e.t.Fatalf("post: %v", err)
	}
	defer func() { _ = resp.Body.Close() }()
	payload, err := io.ReadAll(resp.Body)
	if err != nil {
		e.t.Fatalf("read the answer: %v", err)
	}
	return answer{status: resp.StatusCode, header: resp.Header, body: payload}
}

// answer is what a post got back, its body already read.
type answer struct {
	status int
	header http.Header
	body   []byte
}

func (a answer) apiError(t *testing.T) apierr.APIError {
	t.Helper()
	var refusal apierr.APIError
	if err := json.Unmarshal(a.body, &refusal); err != nil {
		t.Fatalf("the answer is not the apierr shape: %v\n%s", err, a.body)
	}
	return refusal
}

// from is the address the request appears to come from.
func from(ip string) opt {
	return func(r *http.Request) { r.Header.Set("X-Forwarded-For", ip) }
}

func origin(value string) opt {
	return func(r *http.Request) { r.Header.Set("Origin", value) }
}

func noOrigin() opt {
	return func(r *http.Request) { r.Header.Del("Origin") }
}

func withSession(token string) opt {
	return func(r *http.Request) { authntest.AddSessionCookie(r, token) }
}

func (e *env) count(query string, args ...any) int {
	e.t.Helper()
	return testdb.Scalar[int](e.t, e.db.Admin, query, args...)
}

func (e *env) requests() int {
	return e.count(`SELECT count(*) FROM consultation_requests WHERE practice_id = $1`, e.practiceID)
}

func (e *env) outbox() int {
	return e.count(`SELECT count(*) FROM consultation_request_outbox`)
}
