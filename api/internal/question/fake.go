package question

import (
	"context"
	"strings"
	"sync"
)

// FakeModel answers with no network, locally and in tests. With neither
// function set it sorts by a word in the question, so each outcome can be seen
// on a local page: "labor" is care, "legally" is the law, "sign in" is for a
// person, "joke" is anything else, "SOC 2" is not covered, and "fail" fails.
type FakeModel struct {
	SortFunc   func(context.Context, SortInput) (Sorted, error)
	AnswerFunc func(context.Context, AnswerInput) (Answered, error)

	mu      sync.Mutex
	sorts   []SortInput
	answers []AnswerInput
}

// Sorts is every question it was asked to sort.
func (f *FakeModel) Sorts() []SortInput {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]SortInput(nil), f.sorts...)
}

// Answers is every question it was asked to answer.
func (f *FakeModel) Answers() []AnswerInput {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]AnswerInput(nil), f.answers...)
}

var fakeKinds = []struct {
	word string
	kind Kind
}{{"labor", KindCare}, {"legally", KindLaw}, {"sign in", KindPerson}, {"joke", KindElse}}

var fakeUsage = Usage{Model: "fake", Host: "none"}

// Sort is Model's first call.
func (f *FakeModel) Sort(ctx context.Context, in SortInput) (Sorted, error) {
	f.mu.Lock()
	f.sorts = append(f.sorts, in)
	f.mu.Unlock()
	if f.SortFunc != nil {
		return f.SortFunc(ctx, in)
	}
	got := Sorted{Kind: KindProduct, Usage: fakeUsage}
	for key, name := range in.Places {
		if strings.Contains(in.Question, name) {
			got.Place = key
		}
	}
	for name, asked := range in.Saved {
		if in.Question == asked {
			got.Saved = name
		}
	}
	for _, k := range fakeKinds {
		if strings.Contains(in.Question, k.word) {
			got.Kind = k.kind
		}
	}
	return got, nil
}

// Answer is Model's second call.
func (f *FakeModel) Answer(ctx context.Context, in AnswerInput) (Answered, error) {
	f.mu.Lock()
	f.answers = append(f.answers, in)
	f.mu.Unlock()
	if f.AnswerFunc != nil {
		return f.AnswerFunc(ctx, in)
	}
	got := Answered{Also: AlsoNone, Usage: fakeUsage}
	switch {
	case strings.Contains(in.Question, "fail"):
		return got, ErrAnswerFailed
	case strings.Contains(in.Question, "SOC 2"):
		return got, nil
	}
	got.Covered = true
	got.Text = "This is a stand-in answer. The real one needs a key."
	got.Sources = []string{SourceFacts, in.Source.Pages[0].Path}
	return got, nil
}
