// Package question answers what a doula deciding whether to use DoulaCloud
// asks at doula.cloud/ask: the Q&A (ADR-0085, #4568).
//
// A question goes through the checks that cost nothing, has personal details
// taken out, is sorted by one model and answered by another, and the answer is
// checked and recorded before it is shown. What the models know is one file the
// site build publishes (Source). A question's words are in no log line, error or
// address: a failure is logged by its name alone.
package question

import "time"

// EndpointPattern is the public route.
const EndpointPattern = "POST /api/public/questions"

// The limits a request is held to before any model is called.
const (
	MaxBodyBytes     = 4 << 10
	MaxQuestionRunes = 500
	maxEarlier       = 3
	maxAtOnce        = 8
)

// How long each step may take. Firebase Hosting cuts a request off at 60
// seconds, where the visitor would see an error page.
const (
	sortTimeout   = 5 * time.Second
	answerTimeout = 20 * time.Second
	tripTimeout   = 25 * time.Second
)

// earlierFor is how long a question can be leaned on by a follow-up.
const earlierFor = 24 * time.Hour

// What the models may cost, in billionths of a dollar: $2 in a UTC day and $45
// in all. The key's own limit of $50 is behind them (ADR-0085).
const (
	nanosPerDollar = 1_000_000_000
	dayStop        = 2 * nanosPerDollar
	totalStop      = 45 * nanosPerDollar
	// KeyLimit is what the key itself stops at, set by hand at OpenRouter.
	KeyLimit = 50 * nanosPerDollar
)

// Kind is what the first model takes a question to be.
type Kind string

// The five kinds. Only the first is answered.
const (
	KindProduct Kind = "product"
	KindCare    Kind = "care"
	KindLaw     Kind = "law"
	KindPerson  Kind = "person"
	KindElse    Kind = "else"
)

// Outcome is what became of a question.
type Outcome string

// The outcomes. The first four are recorded; the last two cost nothing and are
// not kept.
const (
	OutcomeAnswered    Outcome = "answered"
	OutcomeTurnedAway  Outcome = "turned_away"
	OutcomeNotCovered  Outcome = "not_covered"
	OutcomeFailed      Outcome = "failed"
	OutcomeBusy        Outcome = "busy"
	OutcomeUnavailable Outcome = "unavailable"
)

// The reasons a 429 names, one for each limit.
const (
	ReasonHour = "hour"
	ReasonDay  = "day"
	ReasonSite = "site"
)

// NoAnswerError is why a question came back without an answer. It is a name and never
// a model's or a vendor's words, which could quote the question.
type NoAnswerError string

// Error makes a NoAnswerError what a Model returns.
func (f NoAnswerError) Error() string { return "question: " + string(f) }

// The failures, as they are recorded.
const (
	ErrSortUnsure      NoAnswerError = "sort_unsure"
	ErrSortRefused     NoAnswerError = "sort_refused"
	ErrSortUnexpected  NoAnswerError = "sort_unexpected"
	ErrSortLate        NoAnswerError = "sort_late"
	ErrSortFailed      NoAnswerError = "sort_failed"
	ErrAnswerRefused   NoAnswerError = "answer_refused"
	ErrAnswerMalformed NoAnswerError = "answer_malformed"
	ErrAnswerCutOff    NoAnswerError = "answer_cut_off"
	ErrAnswerUnsourced NoAnswerError = "answer_unsourced"
	ErrAnswerLate      NoAnswerError = "answer_late"
	ErrAnswerFailed    NoAnswerError = "answer_failed"
)

// Request is a question from the page: typed words, or the short name of a
// question to press, and the ids of up to three asked before it.
type Request struct {
	Question string   `json:"question,omitempty"`
	Pressed  string   `json:"pressed,omitempty"`
	Earlier  []string `json:"earlier,omitempty"`
	// Website is the hidden field. A person never fills it.
	Website string `json:"website,omitempty"`
}

// Response is what the page shows. ID is there only when the question can be
// followed up.
type Response struct {
	ID      string  `json:"id,omitempty"`
	Outcome Outcome `json:"outcome"`
	Answer  string  `json:"answer"`
	Pages   []Page  `json:"pages"`
	// Guides are the pages the fixed lines in Answer name by their titles.
	Guides []Page `json:"guides"`
}

// Page is a page of the site an answer came from.
type Page struct {
	Path  string `json:"path"`
	Title string `json:"title"`
}
