package question

import (
	"context"
	_ "embed"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/website"
)

// Source is /ask-source.json, which each site build writes: everything the
// models are told, all of it already public.
type Source struct {
	Version string `json:"version"`
	// Facts is the Facts file without its comments.
	Facts string `json:"facts"`
	// Pages is every page that is not about one place. Every question
	// carries them.
	Pages []SourcePage `json:"pages"`
	// Places holds each place's own pages, by its key.
	Places map[string]Place `json:"places"`
	// Lines is each fixed line by its name.
	Lines map[string]string `json:"lines"`
	// Questions is the questions to press.
	Questions []PressQuestion `json:"questions"`
	// Saved is each answer that needs no model.
	Saved []SavedAnswer `json:"saved"`
}

// SourcePage is one page's address, title and words.
type SourcePage struct {
	Path  string `json:"path"`
	Title string `json:"title"`
	Text  string `json:"text"`
}

// Place is a state or other place the site has pages about. Its first page is
// the guide a question about the law is pointed to.
type Place struct {
	Name  string       `json:"name"`
	Pages []SourcePage `json:"pages"`
}

// PressQuestion is a question to press, by its short name and the page it
// stands on.
type PressQuestion struct {
	Name     string `json:"name"`
	Page     string `json:"page"`
	Question string `json:"question"`
}

// SavedAnswer is an answer written ahead, to a question to press or to one
// that is often typed.
type SavedAnswer struct {
	Name     string `json:"name"`
	Question string `json:"question"`
	Answer   string `json:"answer"`
	Pages    []Page `json:"pages"`
}

// The names of the fixed lines the BFF shows (docs/copy/ask-page.md). The page
// shows the ones for a limit itself.
const (
	lineCare        = "care"
	lineLaw         = "law"
	lineLawGuide    = "law-guide"
	linePerson      = "person"
	lineElse        = "else"
	lineUnknown     = "unknown"
	lineFailed      = "failed"
	lineTryAgain    = "try-again"
	lineEmpty       = "empty"
	lineTooLong     = "too-long"
	lineUnavailable = "unavailable"
)

// guideMark is where the guide's title goes in lineLawGuide.
const guideMark = "{guide}"

var linesNeeded = []string{
	lineCare, lineLaw, lineLawGuide, linePerson, lineElse, lineUnknown, lineFailed, lineTryAgain,
	lineEmpty, lineTooLong, lineUnavailable,
}

// parseSource reads the file and refuses one that a question could not be
// answered from, so the last good copy stays.
func parseSource(raw []byte) (*Source, error) {
	var s Source
	if err := json.Unmarshal(raw, &s); err != nil {
		return nil, fmt.Errorf("question: read source: %w", err)
	}
	if s.Version == "" || s.Facts == "" || len(s.Pages) == 0 {
		return nil, errors.New("question: the source has no version, no facts or no pages")
	}
	for _, name := range linesNeeded {
		if s.Lines[name] == "" {
			return nil, fmt.Errorf("question: the source has no %q line", name)
		}
	}
	for key, place := range s.Places {
		if len(place.Pages) == 0 {
			return nil, fmt.Errorf("question: the source has no pages for %q", key)
		}
	}
	return &s, nil
}

// pressed is the question to press with this name.
func (s *Source) pressed(name string) (string, bool) {
	for _, q := range s.Questions {
		if q.Name == name {
			return q.Question, true
		}
	}
	return "", false
}

// savedNamed is the saved answer with this name, or nil.
func (s *Source) savedNamed(name string) *SavedAnswer {
	return s.saved(func(a SavedAnswer) bool { return a.Name == name })
}

// savedPress is the saved answer to the question to press with this name, or
// nil.
func (s *Source) savedPress(name string) *SavedAnswer {
	words, ok := s.pressed(name)
	if !ok {
		return nil
	}
	return s.saved(func(a SavedAnswer) bool { return a.Question == words })
}

func (s *Source) saved(is func(SavedAnswer) bool) *SavedAnswer {
	if i := slices.IndexFunc(s.Saved, is); i >= 0 {
		return &s.Saved[i]
	}
	return nil
}

// sent is each page a question about place carries, by its address.
func (s *Source) sent(place string) map[string]SourcePage {
	pages := map[string]SourcePage{}
	for _, p := range s.Pages {
		pages[p.Path] = p
	}
	for _, p := range s.Places[place].Pages {
		pages[p.Path] = p
	}
	return pages
}

// legislationPath starts the guides about the law. A place's other pages are
// about rates.
const legislationPath = "/doula-legislation/"

// lawLine is the line for a question about the law, with the place's guide when
// there is one.
func (s *Source) lawLine(place string) (string, []Page) {
	for _, p := range s.Places[place].Pages {
		if strings.HasPrefix(p.Path, legislationPath) {
			return strings.ReplaceAll(s.Lines[lineLawGuide], guideMark, p.Title), []Page{{Path: p.Path, Title: p.Title}}
		}
	}
	return s.Lines[lineLaw], nil
}

// How often the BFF looks for a new file, how soon it looks again after a
// failure or for a name it does not hold, and how large a file it reads.
const (
	sourceFreshFor  = 10 * time.Minute
	sourceRetryIn   = 10 * time.Second
	sourceTimeout   = 5 * time.Second
	maxSourceBytes  = 16 << 20
	sourceFileInWeb = "/ask-source.json"
)

// Doer is the http.Client seam, as in feedback.HTTPDoer.
type Doer interface {
	Do(req *http.Request) (*http.Response, error)
}

// Sources keeps the last good copy of the source file.
type Sources struct {
	Client Doer
	URL    string

	mu      sync.Mutex
	last    *Source
	checked time.Time
}

// get is the copy to answer from, or nil when there has never been a good one.
// It looks for a new file when the copy is sourceFreshFor old.
func (s *Sources) get(ctx context.Context) *Source { return s.look(ctx, sourceFreshFor) }

// newer looks for a file published since the last look, for a question to press
// that the copy does not hold. sourceRetryIn keeps a made-up name from sending a
// request to the site each time.
func (s *Sources) newer(ctx context.Context) *Source { return s.look(ctx, sourceRetryIn) }

func (s *Sources) look(ctx context.Context, freshFor time.Duration) *Source {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := clock.Now(ctx)
	if s.last == nil {
		freshFor = sourceRetryIn
	}
	if !s.checked.IsZero() && now.Sub(s.checked) < freshFor {
		return s.last
	}
	s.checked = now
	next, err := s.fetchApart(ctx)
	if err != nil {
		log.Printf("question: the source file was not read: %v", err)
		return s.last
	}
	s.last = next
	return s.last
}

// fetchApart lets go of the lock for the fetch when there is a copy for the
// other visitors to be answered from meanwhile.
func (s *Sources) fetchApart(ctx context.Context) (*Source, error) {
	if s.last != nil {
		s.mu.Unlock()
		defer s.mu.Lock()
	}
	return s.fetch(ctx)
}

func (s *Sources) fetch(ctx context.Context) (*Source, error) {
	// The visitor who happens to bring the look about may leave during it.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), sourceTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.URL, nil)
	if err != nil {
		return nil, fmt.Errorf("question: build source request: %w", err)
	}
	resp, err := s.Client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("question: fetch source: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("question: fetch source: status %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxSourceBytes))
	if err != nil {
		return nil, fmt.Errorf("question: fetch source: %w", err)
	}
	return parseSource(raw)
}

// SampleSource is a small source file, for a local run and for tests.
//
//go:embed sample/ask-source.json
var SampleSource []byte

// sampleClient answers every request with SampleSource.
type sampleClient struct{}

func (sampleClient) Do(*http.Request) (*http.Response, error) {
	return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(string(SampleSource)))}, nil
}

// The environment this package is configured from.
const (
	sourceURLVar = "QA_SOURCE_URL"
	keyVar       = "QA_OPENROUTER_API_KEY"
	cloudRunVar  = "K_SERVICE"
)

// LoadSources reads QA_SOURCE_URL. Unset, it is the site's own file on Cloud
// Run and SampleSource anywhere else.
func LoadSources(getenv func(string) string, client Doer) *Sources {
	switch url := getenv(sourceURLVar); {
	case url != "":
		return &Sources{Client: client, URL: url}
	case getenv(cloudRunVar) != "":
		return &Sources{Client: client, URL: website.SiteBaseURL + sourceFileInWeb}
	default:
		return &Sources{Client: sampleClient{}, URL: website.SiteBaseURL + sourceFileInWeb}
	}
}
