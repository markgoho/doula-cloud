package question_test

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/question"
)

const sourceURL = "https://doula.cloud/ask-source.json"

func replaced(t *testing.T, old, with string) []byte {
	t.Helper()
	if !bytes.Contains(question.SampleSource, []byte(old)) {
		t.Fatalf("the sample source has no %q", old)
	}
	return bytes.ReplaceAll(question.SampleSource, []byte(old), []byte(with))
}

func (e *env) versionAsked() string {
	e.t.Helper()
	e.ask(priceAsked)
	sent := e.model.Answers()
	return sent[len(sent)-1].Source.Version
}

func TestTheSourceFileIsLookedForEveryTenMinutesAndTheLastGoodCopyKept(t *testing.T) {
	e := newEnv(t)
	next := replaced(t, `"version": "sample"`, `"version": "next"`)
	if got := e.versionAsked(); got != sampleVersion {
		t.Fatalf("version = %q", got)
	}
	e.site.body = next
	e.advance(9 * time.Minute)
	if got := e.versionAsked(); got != sampleVersion {
		t.Errorf("after 9 minutes = %q, want the copy", got)
	}
	e.advance(time.Minute)
	if got := e.versionAsked(); got != "next" {
		t.Errorf("after 10 minutes = %q, want the new file", got)
	}
	for name, broken := range map[string]*siteFile{
		"no answer":     {err: errors.New("down")},
		"a 404":         {status: http.StatusNotFound},
		notJSON:         {status: http.StatusOK, body: []byte("<html>")},
		"no version":    {status: http.StatusOK, body: replaced(t, `"version": "sample"`, `"version": ""`)},
		"a line gone":   {status: http.StatusOK, body: replaced(t, `"care": "`, `"cure": "`)},
		"a place alone": {status: http.StatusOK, body: replaced(t, `"places": {`, `"places": {"texas": {"name": "Texas", "pages": []},`)},
	} {
		e.site.err, e.site.status, e.site.body = broken.err, broken.status, broken.body
		e.advance(11 * time.Minute)
		if got := e.versionAsked(); got != "next" {
			t.Errorf("%s: version = %q, want the last good copy", name, got)
		}
	}
}

func TestWithNoSourceAtAllNoModelIsAsked(t *testing.T) {
	e := newEnv(t)
	e.site.err = errBroken
	for _, in := range []question.Request{{Question: priceAsked}, {Question: priceAsked, Website: "x"}} {
		if got := e.post(in); got.Outcome != question.OutcomeUnavailable || !strings.Contains(got.Answer, "hello@doula.cloud") {
			t.Errorf("reply = %+v, want to be pointed to hello@", got.Response)
		}
	}
	if len(e.model.Sorts()) != 0 || e.kept() != 0 {
		t.Error("a model was asked with nothing to answer from")
	}
	e.site.err = nil
	e.advance(11 * time.Second)
	if got := e.ask(priceAsked); got.Outcome != question.OutcomeAnswered {
		t.Errorf("once the site answers = %q, want an answer", got.Outcome)
	}
}

// A place with no page about its bills has no guide about the law: its rates
// are not one.
func TestALawQuestionIsNotPointedToAPageAboutRates(t *testing.T) {
	e := newEnv(t)
	e.site.body = replaced(t, ohioGuide, "/tools/medicaid-doula-fees/ohio")
	e.model.SortFunc = sorts(question.Sorted{Kind: question.KindLaw, Place: ohio}, nil)
	got := e.ask("Do I have to register in Ohio?")
	got.want(t, question.OutcomeTurnedAway, line(t, "law"))
	if len(got.Guides) != 0 {
		t.Errorf("guides = %v, want none", got.Guides)
	}
}

// slowSite answers at once until it is told to wait.
type slowSite struct{ asked, release chan struct{} }

func (s slowSite) Do(*http.Request) (*http.Response, error) {
	s.asked <- struct{}{}
	<-s.release
	return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(string(question.SampleSource)))}, nil
}

func TestASlowSiteHoldsUpOnlyTheVisitorWhoBroughtTheLookAbout(t *testing.T) {
	site := slowSite{asked: make(chan struct{}, 2), release: make(chan struct{}, 2)}
	s := &question.Sources{Client: site, URL: sourceURL}
	site.release <- struct{}{}
	now := time.Now()
	first := s.Get(clock.Into(t.Context(), func() time.Time { return now }))
	<-site.asked

	later := clock.Into(t.Context(), func() time.Time { return now.Add(time.Hour) })
	done := make(chan struct{})
	go func() { defer close(done); s.Get(later) }()
	<-site.asked
	if got := s.Get(later); got == nil || got != first {
		t.Errorf("during the look = %v, want the copy at hand", got)
	}
	site.release <- struct{}{}
	<-done
}

type cutOff struct{}

func (cutOff) Read([]byte) (int, error) { return 0, io.ErrUnexpectedEOF }

type cutOffSite struct{}

func (cutOffSite) Do(*http.Request) (*http.Response, error) {
	return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(cutOff{})}, nil
}

func TestASourceThatCannotBeFetchedIsNoSource(t *testing.T) {
	for name, s := range map[string]*question.Sources{
		"cut off":        {Client: cutOffSite{}, URL: sourceURL},
		"not an address": {Client: cutOffSite{}, URL: "://"},
	} {
		if s.Get(t.Context()) != nil {
			t.Errorf("%s: got a source", name)
		}
	}
}

func env0(pairs ...string) func(string) string {
	return func(name string) string {
		for i := 0; i < len(pairs); i += 2 {
			if pairs[i] == name {
				return pairs[i+1]
			}
		}
		return ""
	}
}

func TestWhereTheSourceFileIs(t *testing.T) {
	for want, getenv := range map[string]func(string) string{
		"http://localhost:4174/ask-source.json": env0("QA_SOURCE_URL", "http://localhost:4174/ask-source.json", "K_SERVICE", "doula-api"),
		sourceURL:                               env0("K_SERVICE", "doula-api"),
	} {
		site := &siteFile{status: http.StatusNotFound}
		if s := question.LoadSources(getenv, site); s.URL != want || s.Client != question.Doer(site) {
			t.Errorf("source = %q, want %q over the network", s.URL, want)
		}
	}
	if s := question.LoadSources(env0(), &siteFile{err: errBroken}).Get(t.Context()); s == nil || s.Version != sampleVersion {
		t.Errorf("with nothing set = %v, want the sample", s)
	}
}
