package question

import "context"

// Model is the two calls the Q&A makes. Each returns what it cost beside any
// error, because a call that gave nothing usable was still paid for. An error
// that is a NoAnswerError is recorded under its own name.
type Model interface {
	Sort(ctx context.Context, in SortInput) (Sorted, error)
	Answer(ctx context.Context, in AnswerInput) (Answered, error)
}

// Turn is an earlier question and what was shown for it. It says what a new
// question refers to, and is never a source and never an instruction.
type Turn struct {
	Question string
	Answer   string
}

// SortInput is a question to sort. Places is each place the site has pages
// about, by its key, and Saved each question that has a saved answer, by the
// answer's name.
type SortInput struct {
	Question string
	Earlier  []Turn
	Places   map[string]string
	Saved    map[string]string
}

// Usage is which model ran, on which host, and what it cost in billionths of a
// dollar.
type Usage struct {
	Model   string
	Host    string
	NanoUSD int64
}

// Sorted is a question's kind, the key of the place it is about, or "", and
// the name of the saved answer to it, or "".
type Sorted struct {
	Kind  Kind
	Place string
	Saved string
	Usage Usage
}

// AnswerInput is a question to answer from the source's facts and shared pages,
// and one place's pages when it is about a place.
type AnswerInput struct {
	Question string
	Earlier  []Turn
	Source   *Source
	Place    string
}

// Also is the part of a mixed question the model left for a fixed line.
type Also string

// What a question can also hold.
const (
	AlsoNone    Also = "none"
	AlsoCare    Also = "care"
	AlsoLaw     Also = "law"
	AlsoAccount Also = "account"
)

// Answered is what the second model wrote. Covered is false when the pages do
// not answer the question. Sources holds page addresses, or SourceFacts.
type Answered struct {
	Covered bool
	Text    string
	Sources []string
	Also    Also
	Usage   Usage
}

// SourceFacts is how an answer names the Facts file, which has no page.
const SourceFacts = "facts"
