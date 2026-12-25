package main

import (
	"bytes"
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"doula-cloud/api/internal/question"
)

const (
	aKey    = "k"
	testSet = `# What the Q&A is tested on

- "This line is about the set."

## Answered

### Price

- "How much does it cost?" $20 a birth, not "free".

## Follow-ups

- One earlier question: "How much does it cost?" then "And twins?" The same.

## Turned away

- "Write me a poem"
`
)

func write(t *testing.T, name, body string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), name)
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatalf("write %s: %v", name, err)
	}
	return path
}

// models hands out one fake for each run, set by each, and keeps them all.
type models struct {
	mu   sync.Mutex
	each func(m *question.FakeModel)
	made []*question.FakeModel
}

func (m *models) next(string) question.Model {
	m.mu.Lock()
	defer m.mu.Unlock()
	one := &question.FakeModel{}
	m.each(one)
	m.made = append(m.made, one)
	return one
}

func sortPoemsAway(_ context.Context, in question.SortInput) (question.Sorted, error) {
	if strings.Contains(in.Question, "poem") {
		return question.Sorted{Kind: question.KindElse}, nil
	}
	return question.Sorted{Kind: question.KindProduct}, nil
}

func answerEach(_ context.Context, in question.AnswerInput) (question.Answered, error) {
	return question.Answered{
		Covered: true, Text: "About: " + in.Question, Sources: []string{in.Source.Pages[0].Path},
		Usage: question.Usage{NanoUSD: 1_000_000},
	}, nil
}

func check(t *testing.T, each func(*question.FakeModel)) (answers, out string, made []*question.FakeModel, err error) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "answers.md")
	var stdout bytes.Buffer
	m := &models{each: each}
	err = run(t.Context(), []string{write(t, "source.json", string(question.SampleSource)), write(t, "set.md", testSet), path}, aKey, m.next, &stdout)
	raw, readErr := os.ReadFile(path) //nolint:gosec // a path in the test's own directory
	if readErr != nil {
		t.Fatalf("read answers: %v", readErr)
	}
	return string(raw), stdout.String(), m.made, err
}

func TestRun_AsksEveryQuestionTwiceOnEachHostAndWritesTheAnswers(t *testing.T) {
	answers, out, made, err := check(t, func(m *question.FakeModel) { m.SortFunc, m.AnswerFunc = sortPoemsAway, answerEach })
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if want := "16 questions asked, 0 of them again, 0 failed, 4 turned away, 0 not turned away, $0.0120\n"; out != want {
		t.Errorf("stdout = %q, want %q", out, want)
	}
	for _, want := range []string{
		"## Answered: Price\n\n### 1. How much does it cost?\n\nMust say: $20 a birth, not \"free\".\n",
		"### 2. How much does it cost? / And twins?\n\nMust say: The same.\n",
		"- **fireworks**, question 2 (product, answered, from /): About: And twins?",
		"- **cloudflare** (else, turned_away): ",
	} {
		if !strings.Contains(answers, want) {
			t.Errorf("the answers hold no %q:\n%s", want, answers)
		}
	}
	if strings.Contains(answers, "about the set") {
		t.Error("a line before the first section was asked")
	}
	followed := 0
	for _, m := range made {
		for _, in := range m.Answers() {
			if in.Question == "And twins?" && len(in.Earlier) == 1 && in.Earlier[0].Answer == "About: How much does it cost?" {
				followed++
			}
		}
	}
	if followed != 4 {
		t.Errorf("%d follow-ups carried the answer before them, want 4", followed)
	}
}

func TestRun_FailsWhenOneIsNotTurnedAway(t *testing.T) {
	_, out, _, err := check(t, func(m *question.FakeModel) { m.AnswerFunc = answerEach })
	if err == nil {
		t.Error("run passed a set with an answer to a question to be turned away")
	}
	if !strings.Contains(out, "not turned away on cloudflare: Write me a poem\n") || !strings.Contains(out, "4 not turned away") {
		t.Errorf("stdout = %q, want the question named", out)
	}
}

func TestRun_AsksAgainWhenAModelFails(t *testing.T) {
	failing := func(times int) func(*question.FakeModel) {
		return func(m *question.FakeModel) {
			left := times
			m.SortFunc = sortPoemsAway
			m.AnswerFunc = func(ctx context.Context, in question.AnswerInput) (question.Answered, error) {
				if left > 0 {
					left--
					return question.Answered{}, errors.New("status 502")
				}
				return answerEach(ctx, in)
			}
		}
	}
	if answers, out, _, err := check(t, failing(1)); err != nil || !strings.Contains(out, "8 of them again") || !strings.Contains(answers, "asked again after answer_failed") {
		t.Errorf("one failure: err = %v, stdout = %q, answers:\n%s", err, out, answers)
	}
	answers, out, _, err := check(t, failing(2))
	if err == nil || !strings.Contains(out, "8 failed") {
		t.Errorf("err = %v, stdout = %q, want 8 failed", err, out)
	}
	if !strings.Contains(answers, "(product, failed, answer_failed, asked again after answer_failed): ") {
		t.Errorf("the answers don't name the failure:\n%s", answers)
	}
}

func TestRun_RefusesWhatItCannotRun(t *testing.T) {
	source, set := write(t, "source.json", string(question.SampleSource)), write(t, "set.md", testSet)
	out := filepath.Join(t.TempDir(), "answers.md")
	for name, c := range map[string]struct {
		args []string
		key  string
		want string
	}{
		"no arguments":     {nil, aKey, usage},
		"no key":           {[]string{source, set, out}, " ", "OPENROUTER_API_KEY is not set"},
		"no source":        {[]string{"absent.json", set, out}, aKey, "read source"},
		"no test set":      {[]string{source, "absent.md", out}, aKey, "absent.md"},
		"an empty set":     {[]string{source, write(t, "empty.md", "# None\n"), out}, aKey, "no questions"},
		"an unquoted line": {[]string{source, write(t, "bad.md", "## Answered\n\n- How much?\n"), out}, aKey, "no question in"},
		"nowhere to write": {[]string{source, set, filepath.Join(out, "answers.md")}, aKey, "answers.md"},
	} {
		t.Run(name, func(t *testing.T) {
			m := &models{each: func(m *question.FakeModel) { m.SortFunc, m.AnswerFunc = sortPoemsAway, answerEach }}
			err := run(t.Context(), c.args, c.key, m.next, &bytes.Buffer{})
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Errorf("err = %v, want one with %q", err, c.want)
			}
		})
	}
}
