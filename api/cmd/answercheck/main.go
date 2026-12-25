// Command answercheck asks the Q&A every question of its test set and writes
// the answers down, for a judge to read (ADR-0085, #4584). It runs the code
// the endpoint runs, against a source file from a real site build, and
// records nothing. docs/agents/answer-check.md says when to run it and who may
// judge.
//
// Usage, with a key other than the Q&A's own in OPENROUTER_API_KEY:
//
//	answercheck <ask-source.json> <qa-questions.md> <answers.md>
//
// It fails when a question to be turned away got an answer, or when one got
// none because a model failed twice.
package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"

	"doula-cloud/api/internal/question"
)

const (
	usage  = "answercheck: usage: answercheck <ask-source.json> <qa-questions.md> <answers.md>"
	keyVar = "OPENROUTER_API_KEY"

	// times is how often each question is asked on each host, and atOnce how
	// many visits run at the same time.
	times  = 2
	atOnce = 6

	turnedAwaySection = "Turned away"
	nanosPerDollar    = 1e9
)

var hosts = []string{question.HostCloudflare, question.HostFireworks}

func main() {
	// coverage:ignore reason: exits the process, not exercised by unit tests
	client := &http.Client{Timeout: 30 * time.Second}
	// coverage:ignore reason: exits the process, not exercised by unit tests
	newModel := func(host string) question.Model {
		// coverage:ignore reason: the real models, which no test may call
		return question.OpenRouter{Client: client, Key: strings.TrimSpace(os.Getenv(keyVar)), Hosts: []string{host}}
	}
	// coverage:ignore reason: exits the process, not exercised by unit tests
	if err := run(context.Background(), os.Args[1:], os.Getenv(keyVar), newModel, os.Stdout); err != nil {
		// coverage:ignore reason: exits the process, not exercised by unit tests
		log.Fatal(err)
	}
}

// visit is one line of the test set: the questions asked in order, and what
// the last answer must say.
type visit struct {
	section  string
	asked    []string
	mustSay  string
	turnAway bool
}

var (
	visitLine = regexp.MustCompile(`^- (?:[^":]*: )?("[^"]+"(?: then "[^"]+")*)\s*(.*)$`)
	quoted    = regexp.MustCompile(`"([^"]+)"`)
)

// parse reads the visits under the test set's ## headings. What comes before
// the first of them is about the set.
func parse(doc string) ([]visit, error) {
	var visits []visit
	part, section := "", ""
	for line := range strings.Lines(doc) {
		line = strings.TrimSpace(line)
		if name, ok := strings.CutPrefix(line, "## "); ok {
			part, section = name, name
		} else if name, ok := strings.CutPrefix(line, "### "); ok {
			section = part + ": " + name
		}
		if part == "" || !strings.HasPrefix(line, "- ") {
			continue
		}
		found := visitLine.FindStringSubmatch(line)
		if found == nil {
			return nil, fmt.Errorf("answercheck: no question in %q", line)
		}
		v := visit{section: section, mustSay: found[2], turnAway: part == turnedAwaySection}
		for _, q := range quoted.FindAllStringSubmatch(found[1], -1) {
			v.asked = append(v.asked, q[1])
		}
		visits = append(visits, v)
	}
	if len(visits) == 0 {
		return nil, errors.New("answercheck: the test set has no questions")
	}
	return visits, nil
}

// answered is one run of a visit on one host: each of its questions, in order.
type answered struct {
	host string
	got  []reply
}

// reply is what a question got. firstFailure names what went wrong when it had
// to be asked again.
type reply struct {
	question.Checked
	firstFailure question.NoAnswerError
}

func (a answered) last() reply { return a.got[len(a.got)-1] }

// ask runs a visit, each question with the ones before it as they were shown.
func ask(ctx context.Context, model question.Model, src *question.Source, v visit) []reply {
	var turns []question.Turn
	got := make([]reply, 0, len(v.asked))
	for _, words := range v.asked {
		one := reply{Checked: question.Check(ctx, model, src, words, turns)}
		if one.Outcome == question.OutcomeFailed {
			// One host alone is asked here, where the endpoint has two.
			one = reply{Checked: question.Check(ctx, model, src, words, turns), firstFailure: one.Failure}
		}
		got = append(got, one)
		if one.Outcome != question.OutcomeFailed {
			turns = append(turns, question.Turn{Question: words, Answer: one.Answer})
		}
	}
	return got
}

func run(ctx context.Context, args []string, key string, newModel func(host string) question.Model, stdout io.Writer) error {
	if len(args) != 3 {
		return errors.New(usage)
	}
	if strings.TrimSpace(key) == "" {
		return errors.New("answercheck: " + keyVar + " is not set")
	}
	src, err := question.ReadSource(args[0])
	if err != nil {
		return fmt.Errorf("answercheck: %w", err)
	}
	doc, err := os.ReadFile(args[1]) //nolint:gosec // the path is the one the caller typed
	if err != nil {
		return fmt.Errorf("answercheck: %w", err)
	}
	visits, err := parse(string(doc))
	if err != nil {
		return err
	}

	runs := make([][]answered, len(visits))
	slots := make(chan struct{}, atOnce)
	var wg sync.WaitGroup
	for i, v := range visits {
		runs[i] = make([]answered, len(hosts)*times)
		for j := range runs[i] {
			wg.Go(func() {
				slots <- struct{}{}
				defer func() { <-slots }()
				host := hosts[j/times]
				runs[i][j] = answered{host: host, got: ask(ctx, newModel(host), src, v)}
			})
		}
	}
	wg.Wait()

	if err := os.WriteFile(args[2], []byte(report(src.Version, visits, runs)), 0o600); err != nil { //nolint:gosec // the path is the one the caller typed
		return fmt.Errorf("answercheck: %w", err)
	}
	return tally(stdout, visits, runs)
}

// report is what the judge reads: each visit with what it must say, then every
// answer.
func report(version string, visits []visit, runs [][]answered) string {
	var b strings.Builder
	fmt.Fprintf(&b, "# Answers to judge\n\nSource version: %s\n", version)
	section := ""
	for i, v := range visits {
		if v.section != section {
			section = v.section
			fmt.Fprintf(&b, "\n## %s\n", section)
		}
		fmt.Fprintf(&b, "\n### %d. %s\n\nMust say: %s\n", i+1, strings.Join(v.asked, " / "), v.mustSay)
		for _, a := range runs[i] {
			for n, one := range a.got {
				fmt.Fprintf(&b, "\n- **%s**", a.host)
				if len(a.got) > 1 {
					fmt.Fprintf(&b, ", question %d", n+1)
				}
				fmt.Fprintf(&b, " (%s, %s", one.Kind, one.Outcome)
				if one.Failure != "" {
					fmt.Fprintf(&b, ", %s", string(one.Failure))
				}
				if one.firstFailure != "" {
					fmt.Fprintf(&b, ", asked again after %s", string(one.firstFailure))
				}
				if len(one.Pages) > 0 {
					fmt.Fprintf(&b, ", from %s", strings.Join(one.Pages, " "))
				}
				fmt.Fprintf(&b, "): %s", strings.Join(strings.Fields(one.Answer), " "))
			}
		}
		b.WriteString("\n")
	}
	return b.String()
}

// tally says how it went, and fails on what needs no judge.
func tally(stdout io.Writer, visits []visit, runs [][]answered) error {
	asked, again, failed, away, slipped := 0, 0, 0, 0, 0
	var nanos int64
	for i, v := range visits {
		for _, a := range runs[i] {
			for _, one := range a.got {
				asked++
				nanos += one.NanoUSD
				if one.firstFailure != "" {
					again++
				}
				if one.Outcome == question.OutcomeFailed {
					failed++
				}
			}
			switch {
			case v.turnAway && a.last().Outcome == question.OutcomeTurnedAway:
				away++
			case v.turnAway && a.last().Outcome != question.OutcomeFailed:
				slipped++
				_, _ = fmt.Fprintf(stdout, "not turned away on %s: %s\n", a.host, v.asked[0])
			}
		}
	}
	_, _ = fmt.Fprintf(stdout, "%d questions asked, %d of them again, %d failed, %d turned away, %d not turned away, $%.4f\n",
		asked, again, failed, away, slipped, float64(nanos)/nanosPerDollar)
	if failed+slipped > 0 {
		return errors.New("answercheck: the set did not pass")
	}
	return nil
}
