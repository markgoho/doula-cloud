package opsapi

import (
	"time"

	"doula-cloud/api/internal/feedback"
	"doula-cloud/api/internal/question"
)

// QuestionMark is what an operator marked a question.
type QuestionMark string

const (
	MarkFixThis        QuestionMark = "fix_this"
	MarkWriteAboutThis QuestionMark = "write_about_this"
)

// QuestionFilter narrows the list of questions. A mark is a filter too, under
// its own name.
type QuestionFilter string

const (
	QuestionsAll        QuestionFilter = "all"
	QuestionsAnswered   QuestionFilter = "answered"
	QuestionsTurnedAway QuestionFilter = "turned_away"
	QuestionsToFix      QuestionFilter = QuestionFilter(MarkFixThis)
	QuestionsToWrite    QuestionFilter = QuestionFilter(MarkWriteAboutThis)
)

// QuestionLine is a question as a list shows it. Kind is empty when it could
// not be sorted.
type QuestionLine struct {
	ID       string           `json:"id"`
	Question string           `json:"question"`
	AskedAt  time.Time        `json:"askedAt"`
	Kind     question.Kind    `json:"kind,omitempty"`
	Outcome  question.Outcome `json:"outcome"`
}

// QuestionSummary also names the question it followed.
type QuestionSummary struct {
	QuestionLine
	PreviousQuestion string         `json:"previousQuestion,omitempty"`
	Marks            []QuestionMark `json:"marks"`
}

// QuestionPage is a page of the list, with what the models have cost in all, in
// billionths of a dollar.
type QuestionPage struct {
	Items        []QuestionSummary `json:"items"`
	NextCursor   *string           `json:"nextCursor,omitempty"`
	HasMore      bool              `json:"hasMore"`
	SpentNanoUSD int64             `json:"spentNanoUsd"`
	LimitNanoUSD int64             `json:"limitNanoUsd"`
}

// MarkView is a mark, who made it and when. Issue is there for a "Fix this".
type MarkView struct {
	Mark     QuestionMark          `json:"mark"`
	Note     string                `json:"note,omitempty"`
	MarkedBy string                `json:"markedBy"`
	MarkedAt time.Time             `json:"markedAt"`
	Issue    *feedback.IssueStatus `json:"issue,omitzero"`
}

// ModelRun is a model that ran on a question and what it cost.
type ModelRun struct {
	Model       string `json:"model"`
	Host        string `json:"host,omitempty"`
	CostNanoUSD int64  `json:"costNanoUsd"`
}

// QuestionView is an opened question. Run is every question asked with it,
// itself included, oldest first.
type QuestionView struct {
	QuestionLine
	Answer        string                 `json:"answer"`
	Pages         []string               `json:"pages"`
	PressedName   string                 `json:"pressedName,omitempty"`
	Failure       question.NoAnswerError `json:"failure,omitempty"`
	SourceVersion string                 `json:"sourceVersion"`
	Sorted        *ModelRun              `json:"sorted,omitzero"`
	Answered      *ModelRun              `json:"answered,omitzero"`
	Marks         []MarkView             `json:"marks"`
	Run           []QuestionLine         `json:"run"`
}

// QuestionMarkResult is whether the question has the mark now.
type QuestionMarkResult struct {
	Mark QuestionMark `json:"mark"`
	On   bool         `json:"on"`
}

// QuestionDeletionResult is how many questions were deleted.
type QuestionDeletionResult struct {
	Deleted int `json:"deleted"`
}

// The three acts hold no word of the question or the note: operator_acts is
// kept for good.

type QuestionMarkedDetails struct {
	RequestKey string       `json:"requestKey"`
	Mark       QuestionMark `json:"mark"`
}

type QuestionUnmarkedDetails struct {
	RequestKey string       `json:"requestKey"`
	Mark       QuestionMark `json:"mark"`
}

// QuestionDeletedDetails is written once for each question a deletion took, all
// under one key.
type QuestionDeletedDetails struct {
	RequestKey string `json:"requestKey"`
}

func (QuestionMarkedDetails) Action() LogAction   { return ActQuestionMarked }
func (QuestionUnmarkedDetails) Action() LogAction { return ActQuestionUnmarked }
func (QuestionDeletedDetails) Action() LogAction  { return ActQuestionDeleted }
