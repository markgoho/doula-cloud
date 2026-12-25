package question

import (
	"context"
	"fmt"
	"os"
)

// Checked is what became of one question of the answer check.
type Checked struct {
	Kind    Kind
	Outcome Outcome
	Failure NoAnswerError
	Answer  string
	Pages   []string
	Host    string
	NanoUSD int64
}

// ReadSource reads a source file from a site build.
func ReadSource(path string) (*Source, error) {
	raw, err := os.ReadFile(path) //nolint:gosec // the path is the one the operator of the check typed
	if err != nil {
		return nil, fmt.Errorf("question: read source: %w", err)
	}
	return parseSource(raw)
}

// Check asks one question as the endpoint does, records nothing, and counts
// its cost only in what it returns. cmd/answercheck calls it (#4584).
func Check(ctx context.Context, model Model, src *Source, words string, earlier []Turn) Checked {
	ctx, cancel := context.WithTimeout(ctx, tripTimeout)
	defer cancel()
	t := &trip{
		handler: &handler{model: model}, src: src, rec: record{question: scrub(words)},
		spend: func(context.Context, int64) error { return nil },
	}
	// Only counting the cost could return an error, and that can't fail here.
	_, _, _ = t.settle(ctx, earlier[max(0, len(earlier)-maxEarlier):])
	return Checked{
		Kind: t.rec.kind, Outcome: t.rec.outcome, Failure: t.rec.failure, Answer: t.rec.answer, Pages: t.rec.pages,
		Host: t.rec.answered.Host, NanoUSD: t.rec.sorted.NanoUSD + t.rec.answered.NanoUSD,
	}
}
