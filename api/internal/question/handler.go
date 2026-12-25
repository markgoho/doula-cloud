package question

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"io"
	"log"
	"mime"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/ratelimit"
)

// unavailableWithNoSource is shown when the site's own line has never been
// read.
const unavailableWithNoSource = "Questions can't be answered here right now. Email hello@doula.cloud."

// Handler is POST /api/public/questions.
//
// Anything the page shows as an answer is a 200 with its outcome and its words.
// An empty or overlong question is a 422 keyed by field, and a limit is a 429
// whose reason says which.
func Handler(db *sql.DB, sources *Sources, model Model) apierr.Endpoint[Response] {
	h := &handler{db: db, sources: sources, model: model, slots: make(chan struct{}, maxAtOnce)}
	return apierr.Bind[Response](h)
}

type handler struct {
	db      *sql.DB
	sources *Sources
	model   Model
	slots   chan struct{}
}

// ServeHTTP runs the checks that cost nothing, in the spec's order, and asks
// the models only when every one has passed.
func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	in, ok := read(w, r)
	if !ok {
		return
	}
	ctx := r.Context()

	if in.Website != "" {
		h.trapped(ctx, w)
		return
	}
	var saved *SavedAnswer
	caps := limits
	if in.Pressed != "" {
		if src := h.sources.get(ctx); src != nil {
			saved = src.savedPress(in.Pressed)
		}
		if saved != nil {
			caps = savedLimits
		}
	}
	for _, l := range caps {
		if !ratelimit.Enforce(w, r, h.db, l.bucket, l.rules) {
			return
		}
	}
	words := strings.TrimSpace(withoutControls(in.Question))
	if name := problem(in, words); name != "" {
		h.refuse(ctx, w, name)
		return
	}
	if !flag.EnabledForEveryone(ctx, h.db, flag.QA) {
		h.unavailable(ctx, w)
		return
	}
	src := h.sources.get(ctx)
	if src == nil {
		h.unavailable(ctx, w)
		return
	}
	if in.Pressed != "" {
		if words, ok = src.pressed(in.Pressed); !ok {
			src = h.sources.newer(ctx)
			if words, ok = src.pressed(in.Pressed); !ok {
				show(w, Response{Outcome: OutcomeBusy, Answer: src.Lines[lineTryAgain]})
				return
			}
		}
	}
	now := clock.Now(ctx)
	if saved == nil {
		done, ok := h.mayAsk(ctx, w, src, now)
		if !ok {
			return
		}
		defer done()
	}

	t := &trip{handler: h, src: src, saved: saved, spend: h.spend, rec: record{
		id: uuid.NewString(), question: scrub(words), askedAt: now, pressed: in.Pressed, sourceVersion: src.Version,
	}}
	resp, err := t.run(ctx, in.Earlier)
	if err != nil {
		fail(w, err)
		return
	}
	show(w, resp)
}

// mayAsk says whether there is money and room to ask the models, and shows why
// when there isn't. done gives the room back.
func (h *handler) mayAsk(ctx context.Context, w http.ResponseWriter, src *Source, now time.Time) (done func(), ok bool) {
	switch over, err := spent(ctx, h.db, now); {
	case err != nil:
		fail(w, err)
		return nil, false
	case over:
		h.unavailable(ctx, w)
		return nil, false
	}
	select {
	case h.slots <- struct{}{}:
		return func() { <-h.slots }, true
	default:
		show(w, Response{Outcome: OutcomeBusy, Answer: src.Lines[lineTryAgain]})
		return nil, false
	}
}

func read(w http.ResponseWriter, r *http.Request) (Request, bool) {
	if mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mediaType != "application/json" {
		apierr.Write(w, http.StatusUnsupportedMediaType, apierr.CodeInvalidArgument, "Send a question as JSON", nil)
		return Request{}, false
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBodyBytes))
	if _, tooLarge := errors.AsType[*http.MaxBytesError](err); tooLarge {
		apierr.Write(w, http.StatusRequestEntityTooLarge, apierr.CodePayloadTooLarge, "Your question is too long to send", nil)
		return Request{}, false
	}
	var in Request
	if err != nil || json.Unmarshal(body, &in) != nil {
		apierr.WriteError(w, "Invalid request body", http.StatusBadRequest)
		return Request{}, false
	}
	return in, true
}

// problem names the line for a question that can't be asked, or "". A pressed
// question's words are ours, so words sent beside its name are not read.
func problem(in Request, words string) string {
	switch {
	case in.Pressed != "":
		return ""
	case words == "":
		return lineEmpty
	case utf8.RuneCountInString(words) > MaxQuestionRunes:
		return lineTooLong
	}
	return ""
}

func (h *handler) refuse(ctx context.Context, w http.ResponseWriter, name string) {
	message := unavailableWithNoSource
	if src := h.sources.get(ctx); src != nil {
		message = src.Lines[name]
	}
	apierr.Write(w, http.StatusUnprocessableEntity, apierr.CodeInvalidArgument, message, map[string]string{"question": message})
}

// trapped answers a filled hidden field as if the site did not say, and keeps
// nothing.
func (h *handler) trapped(ctx context.Context, w http.ResponseWriter) {
	src := h.sources.get(ctx)
	if src == nil {
		h.unavailable(ctx, w)
		return
	}
	show(w, Response{ID: uuid.NewString(), Outcome: OutcomeNotCovered, Answer: src.Lines[lineUnknown]})
}

func (h *handler) unavailable(ctx context.Context, w http.ResponseWriter) {
	resp := Response{Outcome: OutcomeUnavailable, Answer: unavailableWithNoSource}
	if src := h.sources.get(ctx); src != nil {
		resp.Answer = src.Lines[lineUnavailable]
	}
	show(w, resp)
}

func show(w http.ResponseWriter, resp Response) {
	if resp.Pages == nil {
		resp.Pages = []Page{}
	}
	apierr.WriteJSON(w, http.StatusOK, resp)
}

// fail is for a database that did not answer: an answer that could not be
// recorded is not shown.
func fail(w http.ResponseWriter, err error) {
	log.Printf("question: not answered: %v", pgerr.Loggable(err))
	apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
}

// trip is one question on its way through the models.
type trip struct {
	*handler
	src *Source
	rec record
	// saved is the answer that needs no writing, once one is known.
	saved *SavedAnswer
	// spend counts what a call cost.
	spend func(ctx context.Context, nanoUSD int64) error
}

func (h *handler) spend(ctx context.Context, nanoUSD int64) error {
	return spend(context.WithoutCancel(ctx), h.db, clock.Now(ctx), nanoUSD)
}

// run sorts, answers, checks and records the question, and returns what to
// show. The visitor leaving does not end it: a call that was made is paid for,
// and its cost has to be counted.
func (t *trip) run(ctx context.Context, ids []string) (Response, error) {
	kept := context.WithoutCancel(ctx)
	ctx, cancel := context.WithTimeout(kept, tripTimeout)
	defer cancel()

	turns, last, err := earlier(kept, t.db, ids, t.rec.askedAt)
	if err != nil {
		return Response{}, err
	}
	t.rec.previousID = last
	if t.rec.pressed != "" {
		// A question to press is whole, so what came before it adds nothing.
		turns = nil
	}

	pages, guides, err := t.settle(ctx, turns)
	if err != nil {
		return Response{}, err
	}
	if err := t.rec.save(kept, t.db); err != nil {
		return Response{}, err
	}
	resp := Response{ID: t.rec.id, Outcome: t.rec.outcome, Answer: t.rec.answer, Pages: pages, Guides: guides}
	if resp.Outcome == OutcomeFailed {
		// A question that failed can't be followed up.
		resp.ID = ""
	}
	return resp, nil
}

// settle is answer with the line for a failure where the models gave no
// answer.
func (t *trip) settle(ctx context.Context, turns []Turn) ([]Page, []Page, error) {
	pages, guides, err := t.answer(ctx, turns)
	if failure, failed := errors.AsType[NoAnswerError](err); failed {
		log.Printf("question: failed: %s", failure)
		t.rec.outcome, t.rec.failure, t.rec.answer = OutcomeFailed, failure, t.src.Lines[lineFailed]
		t.rec.pages, pages, guides = nil, nil, nil
	} else if err != nil {
		return nil, nil, err
	}
	t.rec.pages = append([]string{}, t.rec.pages...)
	return pages, guides, nil
}

// answer fills the record's kind, outcome and words, and returns the pages to
// link and the ones the fixed lines name. A NoAnswerError is a question the models did not settle.
func (t *trip) answer(ctx context.Context, turns []Turn) ([]Page, []Page, error) {
	place := ""
	t.rec.kind = KindProduct
	if t.rec.pressed == "" {
		sorted, err := t.sort(ctx, turns)
		if err != nil {
			t.rec.kind = ""
			return nil, nil, err
		}
		t.rec.kind, place = sorted.Kind, sorted.Place
		t.saved = t.src.savedNamed(sorted.Saved)
	}
	if t.rec.kind != KindProduct {
		t.rec.outcome = OutcomeTurnedAway
		line, named := t.fixed(t.rec.kind, place)
		t.rec.answer = line
		return nil, named, nil
	}
	if t.saved != nil {
		t.rec.outcome, t.rec.answer = OutcomeAnswered, t.saved.Answer
		for _, p := range t.saved.Pages {
			t.rec.source(p.Path)
		}
		return t.saved.Pages, nil, nil
	}

	got, err := t.write(ctx, turns, place)
	if err != nil {
		return nil, nil, err
	}
	var pages []Page
	var guides []Page
	if got.Covered {
		t.rec.outcome, t.rec.answer = OutcomeAnswered, got.Text
		if pages, err = t.check(got, place); err != nil {
			return nil, nil, err
		}
	} else {
		t.rec.outcome, t.rec.answer = OutcomeNotCovered, t.src.Lines[lineUnknown]
		guides = []Page{helpPage}
	}
	if kind, ok := alsoKind[got.Also]; ok {
		line, named := t.fixed(kind, place)
		guides = append(guides, named...)
		t.rec.answer += "\n\n" + line
	}
	return pages, guides, nil
}

// The Help pages two fixed lines name by title (#4678). The site's specs hold
// docs/copy/ask-page.md to these words.
var (
	helpPage      = Page{Path: "/help", Title: "Help"}
	signingInPage = Page{Path: "/help/signing-in", Title: "Signing in"}
)

// alsoKind is whose fixed line covers the part of a mixed question the model
// left alone. The BFF adds it, so no model words the 911 line.
var alsoKind = map[Also]Kind{AlsoCare: KindCare, AlsoLaw: KindLaw, AlsoAccount: KindPerson}

func (t *trip) fixed(kind Kind, place string) (string, []Page) {
	switch kind {
	case KindCare:
		return t.src.Lines[lineCare], nil
	case KindLaw:
		return t.src.lawLine(place)
	case KindPerson:
		return t.src.Lines[linePerson], []Page{signingInPage}
	case KindElse, KindProduct:
	}
	return t.src.Lines[lineElse], nil
}

// check refuses an answer with no words, or one that names no source or one it
// was not sent. It records each source, and returns the ones that are pages.
func (t *trip) check(got Answered, place string) ([]Page, error) {
	if strings.TrimSpace(got.Text) == "" {
		return nil, ErrAnswerMalformed
	}
	if len(got.Sources) == 0 {
		return nil, ErrAnswerUnsourced
	}
	sent := t.src.sent(place)
	pages := []Page{}
	for _, path := range got.Sources {
		if path == SourceFacts {
			t.rec.source(path)
			continue
		}
		p, ok := sent[path]
		if !ok {
			return nil, ErrAnswerUnsourced
		}
		if link := (Page{Path: p.Path, Title: p.Title}); !slices.Contains(pages, link) {
			pages = append(pages, link)
			t.rec.source(path)
		}
	}
	return pages, nil
}

func (t *trip) sort(ctx context.Context, turns []Turn) (Sorted, error) {
	places := map[string]string{}
	for key, p := range t.src.Places {
		places[key] = p.Name
	}
	saved := map[string]string{}
	if len(turns) == 0 { // a follow-up is not the same thing as a saved question
		for _, a := range t.src.Saved {
			saved[a.Name] = a.Question
		}
	}
	call, cancel := context.WithTimeout(ctx, sortTimeout)
	defer cancel()
	got, err := t.model.Sort(call, SortInput{Question: t.rec.question, Earlier: turns, Places: places, Saved: saved})
	t.rec.sorted = got.Usage
	return got, t.paid(ctx, got.Usage, err, ErrSortLate, ErrSortFailed)
}

func (t *trip) write(ctx context.Context, turns []Turn, place string) (Answered, error) {
	call, cancel := context.WithTimeout(ctx, answerTimeout)
	defer cancel()
	got, err := t.model.Answer(call, AnswerInput{Question: t.rec.question, Earlier: turns, Source: t.src, Place: place})
	t.rec.answered = got.Usage
	return got, t.paid(ctx, got.Usage, err, ErrAnswerLate, ErrAnswerFailed)
}

// paid counts what a call cost, whatever came of it, and gives its error a
// name. late is a call that ran out of time, and other anything unnamed.
func (t *trip) paid(ctx context.Context, usage Usage, err error, late, other NoAnswerError) error {
	if usage.NanoUSD > 0 {
		if unrecorded := t.spend(ctx, usage.NanoUSD); unrecorded != nil {
			return unrecorded
		}
	}
	if err == nil {
		return nil
	}
	if _, named := errors.AsType[NoAnswerError](err); named {
		return err
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return late
	}
	return other
}
