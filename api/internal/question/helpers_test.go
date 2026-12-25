package question_test

import (
	"bytes"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/csrf"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/question"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	publicOrigin = "https://doula.cloud"
	path         = "/api/public/questions"
	oneCall      = 1_000_000
	sentinel     = "SENTINELWORD"
	priceAsked   = "How much does it cost?"
	pricingPath  = "/pricing"
	ohioGuide    = "/doula-legislation/ohio"
	ohio         = "ohio"
	ohioName     = "Ohio"
	hostName     = "Cloudflare"
	yes          = "Yes."
	notJSON      = "not JSON"

	sampleVersion = "sample"
)

var opened = time.Date(2027, time.January, 4, 15, 0, 0, 0, time.UTC)

// siteFile stands in for the site: it serves the source file a test holds.
type siteFile struct {
	status int
	body   []byte
	err    error
	asked  atomic.Int64
}

func (s *siteFile) Do(*http.Request) (*http.Response, error) {
	s.asked.Add(1)
	if s.err != nil {
		return nil, s.err
	}
	return &http.Response{StatusCode: s.status, Body: io.NopCloser(bytes.NewReader(s.body))}, nil
}

// env is the endpoint as the BFF serves it: behind the public origin check, on
// a real Postgres, with the clock, the model and the site's file held by the
// test, and the Flag on for everyone.
type env struct {
	t       *testing.T
	db      *testdb.DB
	srv     *httptest.Server
	model   *question.FakeModel
	site    *siteFile
	now     atomic.Int64
	callers atomic.Int64
	log     *bytes.Buffer
}

func newEnv(t *testing.T) *env {
	t.Helper()
	e := &env{t: t, db: testdb.New(t), model: &question.FakeModel{}, site: &siteFile{status: http.StatusOK, body: question.SampleSource}, log: &bytes.Buffer{}}
	e.now.Store(opened.UnixNano())
	e.flag(true)
	mux := http.NewServeMux()
	question.Mount(idempotency.NewRouter(staffauth.NewGatedRouter(mux, e.db.App), e.db.App), e.db.App,
		&question.Sources{Client: e.site, URL: publicOrigin + "/ask-source.json"}, e.model)
	e.srv = httptest.NewServer(csrf.WrapWithPublic(nil, []string{publicOrigin}, clock.Middleware(e.clock)(mux)))
	t.Cleanup(e.srv.Close)
	log.SetOutput(e.log)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	return e
}

func (e *env) clock() time.Time { return time.Unix(0, e.now.Load()).UTC() }

func (e *env) advance(d time.Duration) { e.now.Add(int64(d)) }

func (e *env) exec(query string, args ...any) { testdb.Exec(e.t, e.db, query, args...) }

func (e *env) flag(on bool) {
	e.t.Helper()
	e.exec(`INSERT INTO flags (flag_key, on_for_everyone) VALUES ($1, $2) ON CONFLICT (flag_key) DO UPDATE SET on_for_everyone = excluded.on_for_everyone`, flag.KeyQA, on)
}

type reply struct {
	question.Response
	status  int
	refusal apierr.APIError
}

func (e *env) send(ip, contentType, body string) reply {
	e.t.Helper()
	// jscpd:ignore-start -- a browser's post, as consultationrequest's tests send one; a _test.go helper cannot be imported across packages
	req, err := http.NewRequestWithContext(e.t.Context(), http.MethodPost, e.srv.URL+path, strings.NewReader(body))
	if err != nil {
		e.t.Fatalf("build request: %v", err)
	}
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("Origin", publicOrigin)
	req.Header.Set("X-Forwarded-For", ip)
	// jscpd:ignore-end
	resp, err := e.srv.Client().Do(req)
	if err != nil {
		e.t.Fatalf("post: %v", err)
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		e.t.Fatalf("read the reply: %v", err)
	}
	r := reply{status: resp.StatusCode}
	var into any = &r.refusal
	if r.status == http.StatusOK {
		into = &r.Response
	}
	if err := json.Unmarshal(raw, into); err != nil {
		e.t.Fatalf("status %d, not JSON: %s", r.status, raw)
	}
	return r
}

// post sends in from an address nobody has asked from.
func (e *env) post(in question.Request) reply {
	e.t.Helper()
	n := e.callers.Add(1)
	return e.postFrom(fmt.Sprintf("172.16.%d.%d", n/250, n%250), in)
}

func (e *env) postFrom(ip string, in question.Request) reply {
	e.t.Helper()
	body, err := json.Marshal(in)
	if err != nil {
		e.t.Fatalf("build body: %v", err)
	}
	return e.send(ip, "application/json", string(body))
}

func (e *env) ask(words string, earlier ...string) reply {
	e.t.Helper()
	return e.post(question.Request{Question: words, Earlier: earlier})
}

func (e *env) kept() int {
	e.t.Helper()
	return testdb.Scalar[int](e.t, e.db.Admin, `SELECT count(*) FROM qa_questions`)
}

func (e *env) spentNanos() int64 {
	e.t.Helper()
	return testdb.Scalar[int64](e.t, e.db.Admin, `SELECT coalesce(sum(spent_nanousd), 0)::bigint FROM qa_spend_days`)
}

// line is a fixed line as the source file has it.
func line(t *testing.T, name string) string {
	t.Helper()
	var s question.Source
	if err := json.Unmarshal(question.SampleSource, &s); err != nil {
		t.Fatalf("read the sample source: %v", err)
	}
	if s.Lines[name] == "" {
		t.Fatalf("the sample source has no %q line", name)
	}
	return s.Lines[name]
}

// want checks a reply's outcome and words.
func (r reply) want(t *testing.T, outcome question.Outcome, answer string) {
	t.Helper()
	if r.status != http.StatusOK || r.Outcome != outcome || r.Answer != answer {
		t.Errorf("reply = %d %q %q, want 200 %q %q", r.status, r.Outcome, r.Answer, outcome, answer)
	}
}

var errBroken = errors.New("broken, and quoting " + sentinel)
