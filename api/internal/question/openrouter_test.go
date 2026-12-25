package question_test

import (
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/question"
)

// stub answers as OpenRouter and keeps what it was sent. No test calls the
// real one.
type stub struct {
	status int
	body   string
	err    error
	broken bool

	url  string
	auth string
	sent map[string]any
}

func (s *stub) Do(req *http.Request) (*http.Response, error) {
	raw, err := io.ReadAll(req.Body)
	if err != nil {
		return nil, fmt.Errorf("stub: %w", err)
	}
	s.url, s.auth = req.URL.String(), req.Header.Get("Authorization")
	if err := json.Unmarshal(raw, &s.sent); err != nil {
		return nil, fmt.Errorf("stub: %w", err)
	}
	if s.err != nil {
		return nil, s.err
	}
	var body io.Reader = strings.NewReader(s.body)
	if s.broken {
		body = cutOff{}
	}
	return &http.Response{StatusCode: max(s.status, http.StatusOK), Body: io.NopCloser(body)}, nil
}

func sample(t *testing.T) *question.Source {
	t.Helper()
	return question.LoadSources(env0(), nil).Get(t.Context())
}

func wantPinned(t *testing.T, sent map[string]any, hosts ...string) {
	t.Helper()
	p, _ := sent["provider"].(map[string]any)
	only, _ := p["only"].([]any)
	order, _ := p["order"].([]any)
	if p["zdr"] != true || p["data_collection"] != "deny" || len(only) != len(hosts) || len(order) != len(hosts) {
		t.Fatalf("provider = %v, want %v pinned, keeping nothing", p, hosts)
	}
	for i, h := range hosts {
		if only[i] != h || order[i] != h {
			t.Errorf("host %d = %v and %v, want %s", i, only[i], order[i], h)
		}
	}
}

const sortedReply = `{"model":"google/gemini-decision-2-20261215","provider":"Google","usage":{"cost":0.0000132},"answers":{
	"kind":{"type":"choice","choice":"product","confidence":0.93},"place":{"type":"choice","choice":"ohio","confidence":0.97}}}`

func TestSortAsksEverythingOnGoogleAlone(t *testing.T) {
	s := &stub{body: sortedReply}
	m := question.LoadModel(env0("QA_OPENROUTER_API_KEY", " k\n", "K_SERVICE", "doula-api"), s)
	got, err := m.Sort(t.Context(), question.SortInput{
		Question: "And in Ohio?", Earlier: []question.Turn{{Question: "What does Medicaid pay?", Answer: "It depends."}}, Places: map[string]string{ohio: ohioName},
	})
	want := question.Sorted{Kind: question.KindProduct, Place: "ohio", Usage: question.Usage{Model: "google/gemini-decision-2-20261215", Host: "Google", NanoUSD: 13_200}}
	if err != nil || got != want {
		t.Errorf("Sort = %+v, %v, want %+v", got, err, want)
	}
	if s.url != "https://openrouter.ai/api/v1/decisions" || s.auth != "Bearer k" {
		t.Errorf("sent to %s as %q", s.url, s.auth)
	}
	wantPinned(t, s.sent, "google-vertex")
	state, _ := s.sent["state"].(string)
	if !strings.HasSuffix(state, "NEW QUESTION\nAnd in Ohio?") || !strings.Contains(state, "never a source") || !strings.Contains(state, "Shown: It depends.") {
		t.Errorf("state = %q, want the earlier question marked and the new one last", state)
	}
}

func TestSortEndsWithAPersonWheneverItIsNotSure(t *testing.T) {
	reply := func(kind string) string { return `{"usage":{"cost":0.00001},"answers":{"kind":` + kind + `}}` }
	for name, tc := range map[string]struct {
		body string
		want question.NoAnswerError
	}{
		"unsure":         {reply(`{"type":"choice","choice":"care","confidence":0.49}`), question.ErrSortUnsure},
		"no confidence":  {reply(`{"type":"choice","choice":"care"}`), question.ErrSortUnsure},
		"a refusal":      {reply(`{"type":"refusal"}`), question.ErrSortRefused},
		"another choice": {reply(`{"type":"choice","choice":"weather","confidence":1}`), question.ErrSortUnexpected},
		"another type":   {reply(`{"type":"noul","noul":1}`), question.ErrSortUnexpected},
		"no answer":      {`{"usage":{"cost":0.00001}}`, question.ErrSortUnexpected},
	} {
		got, err := question.OpenRouter{Client: &stub{body: tc.body}}.Sort(t.Context(), question.SortInput{Question: "?"})
		if !errors.Is(err, tc.want) || got.Usage.NanoUSD != 10_000 {
			t.Errorf("%s: %v at %d, want %v and its cost", name, err, got.Usage.NanoUSD, tc.want)
		}
	}
	for confidence, want := range map[string]string{"0.8": savedCostName, "0.79": ""} {
		body := strings.Replace(sortedReply, `"answers":{`, `"answers":{"saved":{"type":"choice","choice":"saved-cost","confidence":`+confidence+`},`, 1)
		got, err := question.OpenRouter{Client: &stub{body: body}}.Sort(t.Context(), question.SortInput{Saved: map[string]string{savedCostName: priceAsked}})
		if err != nil || got.Saved != want {
			t.Errorf("a saved question at %s = %q, %v, want %q", confidence, got.Saved, err, want)
		}
	}
	unplaced := strings.Replace(sortedReply, "0.97", "0.4", 1)
	got, err := question.OpenRouter{Client: &stub{body: unplaced}}.Sort(t.Context(), question.SortInput{Places: map[string]string{ohio: ohioName}})
	if err != nil || got.Place != "" {
		t.Errorf("an unsure place = %q, %v, want none", got.Place, err)
	}
}

func written(finish, content string) string {
	raw, err := json.Marshal(content)
	if err != nil {
		panic(err)
	}
	return `{"model":"deepseek/deepseek-v4.1-flash-1214","provider":"Cloudflare","usage":{"cost":0.00042},"choices":[{"finish_reason":"` + finish + `","message":{"content":` + string(raw) + `,"refusal":null}}]}`
}

const wholeAnswer = `{"answered":true,"answer":" Yes. ","pages":["/pricing"],"also":"law"}`

func TestAnswerSendsWhatNeverChangesFirstAndTheQuestionLast(t *testing.T) {
	s := &stub{body: written("stop", wholeAnswer)}
	m := question.OpenRouter{Client: s, Key: "k"}
	src := sample(t)
	got, err := m.Answer(t.Context(), question.AnswerInput{
		Question: "And in Ohio?", Earlier: []question.Turn{{Question: "Before?", Answer: "Shown."}}, Source: src, Place: "ohio",
	})
	if err != nil || !got.Covered || got.Text != yes || len(got.Sources) != 1 || got.Also != question.AlsoLaw ||
		got.Usage != (question.Usage{Model: "deepseek/deepseek-v4.1-flash-1214", Host: hostName, NanoUSD: 420_000}) {
		t.Errorf("Answer = %+v, %v", got, err)
	}
	wantPinned(t, s.sent, "cloudflare", "fireworks")
	reasoning, _ := s.sent["reasoning"].(map[string]any)
	if s.sent["max_tokens"] != float64(600) || reasoning["enabled"] != false {
		t.Errorf("max_tokens %v and reasoning %v, want 600 and off", s.sent["max_tokens"], reasoning)
	}
	messages, _ := s.sent["messages"].([]any)
	if len(messages) != 2 {
		t.Fatalf("sent %d messages, want 2", len(messages))
	}
	words := func(i int) string {
		m, _ := messages[i].(map[string]any)
		content, _ := m["content"].(string)
		return content
	}
	if fixed := words(0); !strings.HasPrefix(fixed, question.Instructions) || !strings.Contains(fixed, src.Facts) || !strings.Contains(fixed, "=== /pricing\n") || strings.Contains(fixed, "Ohio Medicaid pays $600") {
		t.Errorf("the first message = %q, want the instructions, the facts and the shared pages alone", fixed)
	}
	asked := words(1)
	place, before, now := strings.Index(asked, "Ohio Medicaid pays $600"), strings.Index(asked, "Before?"), strings.Index(asked, "And in Ohio?")
	if place < 0 || place > before || before > now || !strings.HasSuffix(asked, "And in Ohio?") {
		t.Errorf("the second message = %q, want the place's pages, what came before, then the question", asked)
	}

	m.Hosts = []string{question.HostFireworks}
	if _, err := m.Answer(t.Context(), question.AnswerInput{Question: "?", Source: src}); err != nil {
		t.Fatal(err)
	}
	wantPinned(t, s.sent, "fireworks")
}

func TestAnswerFailsOnAReplyThatIsNotWholeAndStillCosts(t *testing.T) {
	for name, tc := range map[string]struct {
		body string
		want question.NoAnswerError
	}{
		"cut off":       {written("length", wholeAnswer), question.ErrAnswerCutOff},
		"filtered":      {written("content_filter", ""), question.ErrAnswerRefused},
		"refused":       {strings.Replace(written("stop", ""), `"refusal":null`, `"refusal":"no"`, 1), question.ErrAnswerRefused},
		notJSON:         {written("stop", yes), question.ErrAnswerMalformed},
		"half a shape":  {written("stop", `{"answer":yes}`), question.ErrAnswerMalformed},
		"another also":  {written("stop", `{"answered":true,"answer":yes,"pages":[],"also":"tax"}`), question.ErrAnswerMalformed},
		"nothing in it": {`{"usage":{"cost":0.00042},"choices":[]}`, question.ErrAnswerMalformed},
	} {
		got, err := question.OpenRouter{Client: &stub{body: tc.body}}.Answer(t.Context(), question.AnswerInput{Source: sample(t)})
		if !errors.Is(err, tc.want) || got.Usage.NanoUSD != 420_000 {
			t.Errorf("%s: %v at %d, want %v and its cost", name, err, got.Usage.NanoUSD, tc.want)
		}
	}
}

// A call that was sent and gave no price is counted at more than one costs. A
// refused one is free. Neither error repeats what came back.
func TestACallWithNoPriceIsCountedAndQuotesNothing(t *testing.T) {
	for name, tc := range map[string]struct {
		stub stub
		free bool
	}{
		"never reached":         {stub{err: &net.OpError{Op: "dial", Err: io.ErrUnexpectedEOF}}, true},
		"cut off after sending": {stub{err: io.ErrUnexpectedEOF}, false},
		"cut off in the reply":  {stub{broken: true}, false},
		notJSON:                 {stub{body: sentinel}, false},
		"refused":               {stub{status: http.StatusPaymentRequired, body: sentinel}, true},
	} {
		m := question.OpenRouter{Client: &tc.stub}
		sorted, sortErr := m.Sort(t.Context(), question.SortInput{Question: "?"})
		answered, answerErr := m.Answer(t.Context(), question.AnswerInput{Question: "?", Source: sample(t)})
		for _, err := range []error{sortErr, answerErr} {
			if err == nil || strings.Contains(err.Error(), sentinel) {
				t.Errorf("%s: error = %v, want one that quotes nothing", name, err)
			}
		}
		if (sorted.Usage.NanoUSD == 0) != tc.free || (answered.Usage.NanoUSD == 0) != tc.free {
			t.Errorf("%s: counted at %d and %d, free = %t", name, sorted.Usage.NanoUSD, answered.Usage.NanoUSD, tc.free)
		}
	}
}

func TestWithNoKeyTheFakeAnswersEverywhereButOnCloudRun(t *testing.T) {
	local := question.LoadModel(env0(), nil)
	for words, want := range map[string]question.Kind{
		priceAsked: question.KindProduct, "Help with labor": question.KindCare, "Is it legally so": question.KindLaw,
		"I can't sign in": question.KindPerson, "Tell a joke in Ohio": question.KindElse,
	} {
		got, err := local.Sort(t.Context(), question.SortInput{Question: words, Places: map[string]string{ohio: ohioName}})
		if err != nil || got.Kind != want || (got.Place == ohio) != strings.Contains(words, ohioName) {
			t.Errorf("%q = %+v, %v, want %s", words, got, err, want)
		}
	}
	deployed := question.LoadModel(env0("K_SERVICE", "doula-api"), nil)
	if _, err := deployed.Sort(t.Context(), question.SortInput{}); !errors.Is(err, question.ErrSortFailed) {
		t.Errorf("on Cloud Run, Sort = %v, want a failure", err)
	}
	if _, err := deployed.Answer(t.Context(), question.AnswerInput{}); !errors.Is(err, question.ErrAnswerFailed) {
		t.Errorf("on Cloud Run, Answer = %v, want a failure", err)
	}
}
