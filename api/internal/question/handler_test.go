package question_test

import (
	"context"
	"database/sql"
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/clientip"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/question"
	"doula-cloud/api/internal/testdb"
)

// answers makes the fake give one written answer.
func answers(a question.Answered) func(context.Context, question.AnswerInput) (question.Answered, error) {
	return func(context.Context, question.AnswerInput) (question.Answered, error) { return a, nil }
}

func sorts(s question.Sorted, err error) func(context.Context, question.SortInput) (question.Sorted, error) {
	return func(context.Context, question.SortInput) (question.Sorted, error) { return s, err }
}

func TestAnAnswerIsRecordedAsShownWithThePagesItCameFrom(t *testing.T) {
	e := newEnv(t)
	e.model.SortFunc = sorts(question.Sorted{Kind: question.KindProduct, Usage: question.Usage{Model: "sorter", Host: "Google", NanoUSD: 13_200}}, nil)
	e.model.AnswerFunc = answers(question.Answered{
		Covered: true, Text: aBirth, Sources: []string{question.SourceFacts, pricingPath, pricingPath}, Also: question.AlsoNone,
		Usage: question.Usage{Model: "writer", Host: hostName, NanoUSD: oneCall},
	})

	got := e.ask("  " + priceAsked + " ")
	got.want(t, question.OutcomeAnswered, aBirth)
	if len(got.Pages) != 1 || got.Pages[0] != (question.Page{Path: pricingPath, Title: "Pricing"}) {
		t.Errorf("pages = %v, want Pricing once", got.Pages)
	}

	var asked, shown, pages, kind, outcome, version, sorter, writer, host string
	var pressed, failure, previous sql.NullString
	var sortCost, answerCost int64
	if err := e.db.Admin.QueryRowContext(t.Context(),
		`SELECT question, answer, array_to_string(pages, ','), kind, outcome, source_version, sort_model, answer_model, answer_host,
		        pressed_name, failure, previous_id, sort_cost_nanousd, answer_cost_nanousd
		   FROM qa_questions WHERE id = $1 AND asked_at = $2`, got.ID, opened,
	).Scan(&asked, &shown, &pages, &kind, &outcome, &version, &sorter, &writer, &host, &pressed, &failure, &previous, &sortCost, &answerCost); err != nil {
		t.Fatalf("read the record: %v", err)
	}
	record := []string{asked, shown, pages, kind, outcome, version, sorter, writer, host}
	want := []string{priceAsked, aBirth, question.SourceFacts + "," + pricingPath, "product", "answered", sampleVersion, "sorter", "writer", hostName}
	if !slices.Equal(record, want) || pressed.Valid || failure.Valid || previous.Valid || sortCost != 13_200 || answerCost != oneCall {
		t.Errorf("record = %v %v %v %v %d %d, want %v and nothing else", record, pressed, failure, previous, sortCost, answerCost, want)
	}
	if spent := e.spentNanos(); spent != oneCall+13_200 {
		t.Errorf("spent = %d, want both calls", spent)
	}
}

func TestAQuestionTheFirstModelTurnsAwayGetsItsFixedLineAndNoSecondCall(t *testing.T) {
	e := newEnv(t)
	for kind, name := range map[question.Kind]string{
		question.KindCare: "care", question.KindLaw: "law", question.KindPerson: "person", question.KindElse: "else",
	} {
		e.model.SortFunc = sorts(question.Sorted{Kind: kind}, nil)
		got := e.ask("Something to turn away")
		got.want(t, question.OutcomeTurnedAway, line(t, name))
		if got.ID == "" || len(got.Pages) != 0 {
			t.Errorf("%s: id %q and pages %v, want an id to follow up and no pages", kind, got.ID, got.Pages)
		}
	}
	if n := len(e.model.Answers()); n != 0 {
		t.Errorf("the second model was asked %d times, want never", n)
	}
	if e.kept() != 4 {
		t.Errorf("kept %d, want each question turned away", e.kept())
	}
}

func TestAQuestionAboutAnAccountIsPointedToSigningIn(t *testing.T) {
	e := newEnv(t)
	e.model.SortFunc = sorts(question.Sorted{Kind: question.KindPerson}, nil)
	got := e.ask("Why can't I get in?")
	if pathsOf(got.Guides) != "/help/signing-in" || !strings.Contains(got.Answer, got.Guides[0].Title) {
		t.Errorf("reply = %+v, want Signing in, named in the line", got.Response)
	}
}

func TestALawQuestionAboutAPlaceIsPointedToThatPlacesGuide(t *testing.T) {
	e := newEnv(t)
	e.model.SortFunc = sorts(question.Sorted{Kind: question.KindLaw, Place: ohio}, nil)
	got := e.ask("Do I have to register in Ohio?")
	got.want(t, question.OutcomeTurnedAway, strings.ReplaceAll(line(t, "law-guide"), "{guide}", "Doula bills in Ohio"))
	if len(got.Pages) != 0 || len(got.Guides) != 1 || got.Guides[0].Path != ohioGuide {
		t.Errorf("pages = %v, guides = %v, want Ohio's guide", got.Pages, got.Guides)
	}
}

func TestAQuestionThePagesDoNotAnswerSaysSo(t *testing.T) {
	e := newEnv(t)
	got := e.ask("Is it SOC 2 certified?")
	got.want(t, question.OutcomeNotCovered, line(t, "unknown"))
	if pathsOf(got.Guides) != "/help" || !strings.Contains(got.Answer, got.Guides[0].Title) {
		t.Errorf("guides = %v, want Help, named in the line", got.Guides)
	}
	if got.ID == "" || e.kept() != 1 {
		t.Errorf("id %q, kept %d, want it kept and open to a follow-up", got.ID, e.kept())
	}
}

func pathsOf(pages []question.Page) string {
	paths := []string{}
	for _, p := range pages {
		paths = append(paths, p.Path)
	}
	return strings.Join(paths, " ")
}

func TestAMixedQuestionGetsItsAnswerAndTheFixedLineForTheRest(t *testing.T) {
	e := newEnv(t)
	e.model.SortFunc = sorts(question.Sorted{Kind: question.KindProduct, Place: ohio}, nil)
	for also, want := range map[question.Also]struct{ name, linked string }{
		question.AlsoCare: {"care", ""}, question.AlsoAccount: {"person", "/help/signing-in"}, question.AlsoLaw: {"law-guide", ohioGuide},
	} {
		e.model.AnswerFunc = answers(question.Answered{Covered: true, Text: yes, Sources: []string{ohioGuide}, Also: also})
		got := e.ask("Does it do that, and should I?")
		got.want(t, question.OutcomeAnswered, "Yes.\n\n"+strings.ReplaceAll(line(t, want.name), "{guide}", "Doula bills in Ohio"))
		if len(got.Pages) != 1 || pathsOf(got.Guides) != want.linked {
			t.Errorf("%s: pages = %v, guides = %v, want the page used, and the one the line names", also, got.Pages, got.Guides)
		}
	}
	e.model.AnswerFunc = answers(question.Answered{Also: question.AlsoLaw})
	got := e.ask("Is it certified, and am I an employer?")
	if got.Outcome != question.OutcomeNotCovered || !strings.HasPrefix(got.Answer, line(t, "unknown")+"\n\n") || len(got.Pages) != 0 || pathsOf(got.Guides) != "/help "+ohioGuide {
		t.Errorf("reply = %+v, want both lines and the page each names", got.Response)
	}
}

func TestPersonalDetailsAreGoneBeforeAModelOrTheDatabaseSeesThem(t *testing.T) {
	e := newEnv(t)
	e.ask("I'm dana@example.com, (585) 555-0147 or +1 585.555.0148, member 123-45-6789. What do 25 births cost in 2027? Call 555-0149 or 585/555/0150.\x00")
	want := "I'm [email removed], [phone number removed] or [phone number removed], member [number removed]. What do 25 births cost in 2027? Call [phone number removed] or [phone number removed]."
	if got := e.model.Sorts()[0].Question; got != want {
		t.Errorf("the first model was sent %q, want %q", got, want)
	}
	if got := e.model.Answers()[0].Question; got != want {
		t.Errorf("the second model was sent %q, want %q", got, want)
	}
	if got := testdb.Scalar[string](t, e.db.Admin, `SELECT question FROM qa_questions`); got != want {
		t.Errorf("recorded %q, want %q", got, want)
	}
}

func TestAFailureShowsOneLineAndIsKeptUnderItsName(t *testing.T) {
	covered := question.Answered{Covered: true, Text: yes, Sources: []string{pricingPath}, Usage: question.Usage{NanoUSD: oneCall}}
	product := question.Sorted{Kind: question.KindProduct}
	for name, tc := range map[string]struct {
		sorted  question.Sorted
		sortErr error
		answer  question.Answered
		err     error
	}{
		"sort_unsure":      {sortErr: question.ErrSortUnsure},
		"sort_failed":      {sortErr: errBroken},
		"sort_late":        {sortErr: context.DeadlineExceeded},
		"answer_failed":    {sorted: product, err: errBroken},
		"answer_late":      {sorted: product, err: context.DeadlineExceeded},
		"answer_cut_off":   {sorted: product, err: question.ErrAnswerCutOff},
		"answer_malformed": {sorted: product, answer: question.Answered{Covered: true, Text: " ", Sources: covered.Sources}},
		"answer_unsourced": {sorted: product, answer: question.Answered{Covered: true, Text: yes, Sources: []string{ohioGuide}}},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.model.SortFunc = sorts(tc.sorted, tc.sortErr)
			e.model.AnswerFunc = func(context.Context, question.AnswerInput) (question.Answered, error) { return tc.answer, tc.err }
			got := e.ask(sentinel)
			got.want(t, question.OutcomeFailed, line(t, "failed"))
			if got.ID != "" {
				t.Errorf("id = %q, want none: a failure can't be followed up", got.ID)
			}
			if kept := testdb.Scalar[string](t, e.db.Admin, `SELECT failure FROM qa_questions`); kept != name {
				t.Errorf("kept as %q, want %q", kept, name)
			}
			if out := e.log.String(); strings.Contains(out, sentinel) || !strings.Contains(out, name) {
				t.Errorf("log = %q, want the failure's name and none of the words", out)
			}
		})
	}
	t.Run("an answer that names nothing", func(t *testing.T) {
		e := newEnv(t)
		e.model.AnswerFunc = answers(question.Answered{Covered: true, Text: yes})
		e.ask(priceAsked).want(t, question.OutcomeFailed, line(t, "failed"))
	})
}

func TestAnAnswerThatCannotBeRecordedIsNotShown(t *testing.T) {
	for _, broken := range []string{
		`ALTER FUNCTION qa_question_record(uuid, text, text, text[], timestamptz, text, text, text, text, text, text, bigint, text, text, bigint, uuid) RENAME TO gone`,
		`ALTER FUNCTION qa_spend_add(timestamptz, bigint) RENAME TO gone`,
		`ALTER FUNCTION qa_spend_read(timestamptz) RENAME TO gone`,
		`ALTER FUNCTION qa_questions_earlier(uuid[], timestamptz) RENAME TO gone`,
	} {
		e := newEnv(t)
		e.model.SortFunc = sorts(question.Sorted{Kind: question.KindProduct, Usage: question.Usage{NanoUSD: oneCall}}, nil)
		e.exec(broken)
		got := e.ask(sentinel, "7b1f8f0e-5d0c-4a63-9f0e-1f2d3c4b5a69")
		if got.status != http.StatusInternalServerError || got.Answer != "" {
			t.Errorf("after %q: %d %q, want 500 and no answer", broken, got.status, got.Answer)
		}
		if out := e.log.String(); strings.Contains(out, sentinel) || out == "" {
			t.Errorf("log = %q, want a line with none of the words", out)
		}
	}
}

func TestAFilledHiddenFieldIsAnsweredAsIfTheSiteDidNotSay(t *testing.T) {
	e := newEnv(t)
	got := e.post(question.Request{Question: priceAsked, Website: "https://spam.example"})
	got.want(t, question.OutcomeNotCovered, line(t, "unknown"))
	if got.ID == "" || len(e.model.Sorts()) != 0 || e.kept() != 0 {
		t.Errorf("id %q, %d calls, %d kept, want an id, no call and nothing kept", got.ID, len(e.model.Sorts()), e.kept())
	}
}

func TestAnEmptyOrOverlongQuestionIsRefusedBesideItsField(t *testing.T) {
	e := newEnv(t)
	for words, name := range map[string]string{"\n": "empty", strings.Repeat("é", 501): "too-long"} {
		got := e.ask(words)
		if got.status != http.StatusUnprocessableEntity || got.refusal.Details["question"] != line(t, name) {
			t.Errorf("reply = %d %v, want 422 with the %s line", got.status, got.refusal.Details, name)
		}
	}
	if got := e.ask(strings.Repeat("é", 500)); got.status != http.StatusOK {
		t.Errorf("500 characters = %d, want 200", got.status)
	}
	e.site.err = errBroken
	broken := newEnv(t)
	broken.site.err = errBroken
	if got := broken.ask(""); got.status != http.StatusUnprocessableEntity || got.refusal.Details["question"] == "" {
		t.Errorf("with no source: %d %v, want 422 and a message", got.status, got.refusal.Details)
	}
}

func TestABodyThatIsNotAQuestionIsRefused(t *testing.T) {
	e := newEnv(t)
	const ip, asJSON = "172.16.9.9", "application/json"
	for name, tc := range map[string]struct {
		contentType, body string
		want              int
	}{
		"a form":     {"application/x-www-form-urlencoded", "question=hi", http.StatusUnsupportedMediaType},
		"no type":    {"", "{}", http.StatusUnsupportedMediaType},
		notJSON:      {asJSON, "{", http.StatusBadRequest},
		"over 4 KB":  {asJSON, `{"question":"` + strings.Repeat("a", question.MaxBodyBytes) + `"}`, http.StatusRequestEntityTooLarge},
		"JSON's hat": {asJSON, `["a"]`, http.StatusBadRequest},
	} {
		if got := e.send(ip, tc.contentType, tc.body); got.status != tc.want {
			t.Errorf("%s = %d, want %d", name, got.status, tc.want)
		}
	}
}

func TestTheFlagOpensItForEveryoneOrNotAtAll(t *testing.T) {
	e := newEnv(t)
	e.flag(false)
	p := fixture.Practice(t, e.db)
	e.exec(`INSERT INTO flag_practices (flag_key, practice_id) VALUES ($1, $2)`, flag.KeyQA, p.ID)
	e.ask(priceAsked).want(t, question.OutcomeUnavailable, line(t, "unavailable"))
	if len(e.model.Sorts()) != 0 || e.kept() != 0 {
		t.Errorf("%d calls and %d kept, want none", len(e.model.Sorts()), e.kept())
	}
}

// Each limit is reached before the ones behind it see the request, so an
// address over its own limit does not use up the site's.
func TestTheLimits(t *testing.T) {
	t.Cleanup(func() { clientip.SetLoadBalancerAddress("") })
	e := newEnv(t)
	const mine = "172.16.200.1"
	refused := func(ip, reason string) {
		t.Helper()
		if got := e.postFrom(ip, question.Request{Question: priceAsked}); got.status != http.StatusTooManyRequests || got.refusal.Reason != reason {
			t.Errorf("reply = %d %q, want 429 for the %s", got.status, got.refusal.Reason, reason)
		}
	}
	for hour := range 3 {
		for range 10 {
			if got := e.postFrom(mine, question.Request{Question: priceAsked}); got.status != http.StatusOK {
				t.Fatalf("hour %d: %d, want 200", hour, got.status)
			}
		}
		refused(mine, question.ReasonHour)
		e.advance(61 * 60 * 1e9)
	}
	refused(mine, question.ReasonDay)
	if e.kept() != 30 {
		t.Errorf("kept %d, want the 30 answered and none refused", e.kept())
	}
	site := `SELECT count FROM rate_limit_buckets WHERE key = 'qa_question_site:site:all'`
	if n := testdb.Scalar[int](t, e.db.Admin, site); n != 30 {
		t.Errorf("the site's counter = %d, want 30: a refused question is not in it", n)
	}
	e.exec(`UPDATE rate_limit_buckets SET count = 300 WHERE key = 'qa_question_site:site:all'`)
	refused("172.16.200.2", question.ReasonSite)
}

func TestTheMoneyStops(t *testing.T) {
	e := newEnv(t)
	const dollar = 1_000_000_000
	e.model.AnswerFunc = func(context.Context, question.AnswerInput) (question.Answered, error) {
		return question.Answered{Usage: question.Usage{NanoUSD: 2 * dollar}}, errBroken
	}
	e.ask(priceAsked).want(t, question.OutcomeFailed, line(t, "failed"))
	e.exec(`DELETE FROM qa_questions`)
	e.ask(priceAsked).want(t, question.OutcomeUnavailable, line(t, "unavailable"))
	if n := len(e.model.Sorts()); n != 1 {
		t.Errorf("%d questions reached a model, want none past the day's $2", n)
	}

	e.advance(9 * 60 * 60 * 1e9)
	e.model.AnswerFunc = nil
	if got := e.ask(priceAsked); got.Outcome != question.OutcomeAnswered {
		t.Errorf("on the next UTC day = %q, want an answer", got.Outcome)
	}
	e.exec(`UPDATE qa_spend_days SET spent_nanousd = $1`, int64(45*dollar))
	e.advance(48 * 60 * 60 * 1e9)
	e.ask(priceAsked).want(t, question.OutcomeUnavailable, line(t, "unavailable"))
}

func TestTheNinthQuestionAtOnceIsAskedToTryAgain(t *testing.T) {
	e := newEnv(t)
	arrived, release := make(chan struct{}), make(chan struct{})
	e.model.SortFunc = func(context.Context, question.SortInput) (question.Sorted, error) {
		arrived <- struct{}{}
		<-release
		return question.Sorted{Kind: question.KindElse}, nil
	}
	done := make(chan question.Outcome)
	for range 8 {
		go func() { done <- e.ask(priceAsked).Outcome }()
	}
	for range 8 {
		<-arrived
	}
	e.ask(priceAsked).want(t, question.OutcomeBusy, line(t, "try-again"))
	close(release)
	for range 8 {
		if got := <-done; got != question.OutcomeTurnedAway {
			t.Errorf("one of the eight = %q, want it answered", got)
		}
	}
}

// A visitor who leaves is still counted: the call was made.
func TestACallIsPaidForWhenTheVisitorHasLeft(t *testing.T) {
	e := newEnv(t)
	ctx, leave := context.WithCancel(t.Context())
	recorded := make(chan error, 1)
	e.model.SortFunc = func(call context.Context, _ question.SortInput) (question.Sorted, error) {
		leave()
		recorded <- call.Err()
		return question.Sorted{Kind: question.KindElse, Usage: question.Usage{NanoUSD: oneCall}}, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, e.srv.URL+path, strings.NewReader(`{"question":"Hello"}`))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	if resp, err := e.srv.Client().Do(req); err == nil {
		_ = resp.Body.Close()
	}
	if err := <-recorded; err != nil {
		t.Errorf("the call was ended with the visit: %v", err)
	}
	e.srv.Close()
	if e.spentNanos() != oneCall || e.kept() != 1 {
		t.Errorf("spent %d and kept %d, want the call counted and the question kept", e.spentNanos(), e.kept())
	}
}

func TestEachCallHasItsOwnTime(t *testing.T) {
	e := newEnv(t)
	e.model.SortFunc = func(ctx context.Context, _ question.SortInput) (question.Sorted, error) {
		wantWithin(ctx, t, 5)
		return question.Sorted{Kind: question.KindProduct}, nil
	}
	e.model.AnswerFunc = func(ctx context.Context, _ question.AnswerInput) (question.Answered, error) {
		wantWithin(ctx, t, 20)
		return question.Answered{}, nil
	}
	e.ask(priceAsked).want(t, question.OutcomeNotCovered, line(t, "unknown"))
}

func TestTheRuntimeRoleReachesNoTable(t *testing.T) {
	e := newEnv(t)
	for _, query := range []string{`SELECT 1 FROM qa_questions`, `SELECT 1 FROM qa_spend_days`, `DELETE FROM qa_questions`} {
		if _, err := e.db.App.ExecContext(t.Context(), query); err == nil || !strings.Contains(err.Error(), "42501") {
			t.Errorf("%s = %v, want permission denied", query, err)
		}
	}
}
