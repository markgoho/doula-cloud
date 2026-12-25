package question_test

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"doula-cloud/api/internal/question"
)

const aBirth = "$20 a birth."

func readSample(t *testing.T) *question.Source {
	t.Helper()
	path := filepath.Join(t.TempDir(), "source.json")
	if err := os.WriteFile(path, question.SampleSource, 0o600); err != nil {
		t.Fatalf("write source: %v", err)
	}
	src, err := question.ReadSource(path)
	if err != nil {
		t.Fatalf("read source: %v", err)
	}
	return src
}

func TestReadSource_RefusesAMissingFile(t *testing.T) {
	if _, err := question.ReadSource(filepath.Join(t.TempDir(), "absent.json")); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("err = %v, want not exist", err)
	}
}

func TestCheck_AsksAsTheEndpointDoes(t *testing.T) {
	model := &question.FakeModel{
		SortFunc: func(context.Context, question.SortInput) (question.Sorted, error) {
			return question.Sorted{Kind: question.KindProduct, Usage: question.Usage{NanoUSD: 1}}, nil
		},
		AnswerFunc: func(context.Context, question.AnswerInput) (question.Answered, error) {
			return question.Answered{Covered: true, Text: aBirth, Sources: []string{question.SourceFacts}, Usage: question.Usage{Host: "a-host", NanoUSD: 2}}, nil
		},
	}
	earlier := []question.Turn{{Question: "1"}, {Question: "2"}, {Question: "3"}, {Question: "4"}}

	got := question.Check(t.Context(), model, readSample(t), "How much for anna@example.com?", earlier)

	if got.Outcome != question.OutcomeAnswered || got.Answer != aBirth || got.Host != "a-host" || got.NanoUSD != 3 {
		t.Errorf("checked = %+v, want the answer, its host and both calls' cost", got)
	}
	asked := model.Answers()[0]
	if len(asked.Earlier) != 3 || asked.Earlier[0].Question != "2" {
		t.Errorf("earlier = %+v, want the last three", asked.Earlier)
	}
	if asked.Question != model.Sorts()[0].Question || asked.Question == "How much for anna@example.com?" {
		t.Errorf("asked %q, want the address taken out of it", asked.Question)
	}
}
