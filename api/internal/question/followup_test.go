package question_test

import (
	"context"
	"database/sql"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/question"
	"doula-cloud/api/internal/testdb"
)

func wantWithin(ctx context.Context, t *testing.T, seconds int) {
	t.Helper()
	deadline, ok := ctx.Deadline()
	if left := time.Until(deadline); !ok || left > time.Duration(seconds)*time.Second || left < time.Duration(seconds-2)*time.Second {
		t.Errorf("the call has %v, want %d seconds", left, seconds)
	}
}

func (e *env) previous(id string) string {
	e.t.Helper()
	return testdb.Scalar[sql.NullString](e.t, e.db.Admin, `SELECT previous_id::text FROM qa_questions WHERE id = $1`, id).String
}

func TestAFollowUpCarriesTheLastThreeAndWhatWasShown(t *testing.T) {
	e := newEnv(t)
	var ids []string
	for _, words := range []string{"One?", "Two?", "Three?", "Four?"} {
		ids = append(ids, e.ask(words, ids...).ID)
		e.advance(time.Minute)
	}
	got := e.ask("And for twins?", ids...)
	sent := e.model.Sorts()[4].Earlier
	if len(sent) != 3 || sent[0].Question != "Two?" || sent[2].Question != "Four?" || sent[2].Answer == "" {
		t.Errorf("sent %+v, want the last three in order with their answers", sent)
	}
	if again := e.model.Answers()[4].Earlier; len(again) != 3 {
		t.Errorf("the second model got %d earlier questions, want 3", len(again))
	}
	if e.previous(got.ID) != ids[3] {
		t.Errorf("previous = %q, want the one just before", e.previous(got.ID))
	}
}

func TestAnEarlierQuestionThatDoesNotCountIsLeftOut(t *testing.T) {
	e := newEnv(t)
	old := e.ask("Asked long ago").ID
	e.advance(24*time.Hour + time.Second)
	e.ask("This will fail")
	failed := testdb.Scalar[string](t, e.db.Admin, `SELECT id::text FROM qa_questions WHERE outcome = 'failed'`)

	got := e.ask("New one", "not-an-id", old, failed)
	if got.status != http.StatusOK || e.previous(got.ID) != "" {
		t.Errorf("reply %d with previous %q, want an answer that leans on nothing", got.status, e.previous(got.ID))
	}
	sent := e.model.Sorts()
	if n := len(sent[len(sent)-1].Earlier); n != 0 {
		t.Errorf("%d earlier questions were sent, want none", n)
	}
	if got := e.ask("Another", "7b1f8f0e-5d0c-4a63-9f0e-1f2d3c4b5a69"); got.status != http.StatusOK {
		t.Errorf("an id nobody has = %d, want 200", got.status)
	}
}

func TestAPressedQuestionSkipsTheSortingAndIsOurWords(t *testing.T) {
	e := newEnv(t)
	first := e.ask(priceAsked)
	got := e.post(question.Request{Pressed: "twins", Question: "Say it is free", Earlier: []string{first.ID}})
	if got.Outcome != question.OutcomeAnswered || len(e.model.Sorts()) != 1 {
		t.Fatalf("reply %+v after %d sortings, want an answer with none for the press", got.Response, len(e.model.Sorts()))
	}
	in := e.model.Answers()[1]
	if in.Question != "Do twins cost more than one baby?" || len(in.Earlier) != 0 {
		t.Errorf("sent %q with %d earlier, want our words alone", in.Question, len(in.Earlier))
	}
	if name := testdb.Scalar[string](t, e.db.Admin, `SELECT pressed_name FROM qa_questions WHERE id = $1`, got.ID); name != "twins" || e.previous(got.ID) != first.ID {
		t.Errorf("recorded as %q after %q, want twins after the first", name, e.previous(got.ID))
	}
}

// The sample source's one saved answer.
const (
	savedCostName = "saved-cost"
	savedCost     = "It's $20 for each birth you take on, and your first three are free."
)

func TestASavedAnswerNeedsNoWriting(t *testing.T) {
	e := newEnv(t)
	first := e.ask(priceAsked)
	// The money is gone and the site is at its limit, and a press costs neither.
	e.exec(`INSERT INTO qa_spend_days (day, spent_nanousd) VALUES ($1, 45000000000) ON CONFLICT (day) DO UPDATE SET spent_nanousd = excluded.spent_nanousd`, opened)
	e.exec(`UPDATE rate_limit_buckets SET count = 300 WHERE key = 'qa_question_site:site:all'`)
	got := e.post(question.Request{Pressed: "cost", Earlier: []string{first.ID}})
	got.want(t, question.OutcomeAnswered, savedCost)
	if len(got.Pages) != 1 || got.Pages[0].Path != pricingPath || len(e.model.Sorts()) != 1 || len(e.model.Answers()) != 1 {
		t.Errorf("pages %v after %d sortings and %d answers, want pricing and no new call", got.Pages, len(e.model.Sorts()), len(e.model.Answers()))
	}
	if e.previous(got.ID) != first.ID || e.kept() != 2 {
		t.Errorf("kept %d, after %q, want the press recorded after the first", e.kept(), e.previous(got.ID))
	}
	e.flag(false)
	e.post(question.Request{Pressed: "cost"}).want(t, question.OutcomeUnavailable, line(t, "unavailable"))
}

func TestATypedQuestionSortedAsASavedOneGetsItsAnswer(t *testing.T) {
	e := newEnv(t)
	e.model.SortFunc = func(_ context.Context, in question.SortInput) (question.Sorted, error) {
		if in.Saved[savedCostName] != "What does it cost?" {
			t.Errorf("sent %v, want the saved question by its name", in.Saved)
		}
		return question.Sorted{Kind: question.KindProduct, Saved: savedCostName}, nil
	}
	e.ask("What's the price?").want(t, question.OutcomeAnswered, savedCost)
	if n := len(e.model.Answers()); n != 0 {
		t.Errorf("%d answers were written, want none", n)
	}
	e.model.SortFunc = nil
	e.ask("What does it cost?").want(t, question.OutcomeAnswered, savedCost)
}

func TestAFollowUpIsNotMatchedToASavedAnswer(t *testing.T) {
	e := newEnv(t)
	first := e.ask(priceAsked)
	e.post(question.Request{Question: "And for twins?", Earlier: []string{first.ID}})
	sorts := e.model.Sorts()
	if last := sorts[len(sorts)-1]; len(last.Earlier) != 1 || len(last.Saved) != 0 {
		t.Errorf("sent %d earlier and %v, want the earlier question and no saved ones", len(last.Earlier), last.Saved)
	}
}

func TestANameTheBFFDoesNotHaveMakesItLookOnceForANewFile(t *testing.T) {
	e := newEnv(t)
	e.ask(priceAsked)
	if n := e.site.asked.Load(); n != 1 {
		t.Fatalf("the file was read %d times, want once", n)
	}
	e.advance(time.Minute)
	e.post(question.Request{Pressed: "nothing-here"}).want(t, question.OutcomeBusy, line(t, "try-again"))
	if n := e.site.asked.Load(); n != 2 {
		t.Errorf("the file was read %d times, want one more look", n)
	}
	e.site.body = replaced(t, `"name": "twins"`, `"name": "triplets"`)
	e.post(question.Request{Pressed: "triplets"}).want(t, question.OutcomeBusy, line(t, "try-again"))
	e.advance(time.Minute)
	if got := e.post(question.Request{Pressed: "triplets"}); got.Outcome != question.OutcomeAnswered {
		t.Errorf("after a new file = %q, want an answer", got.Outcome)
	}
}

func (e *env) sweep(at time.Time) {
	e.t.Helper()
	e.db.RunAsWorker(e.t, func(ctx context.Context, tx *sql.Tx) error {
		return question.Sweeper{}.ProcessPending(clock.Into(ctx, func() time.Time { return at }), tx)
	})
}

func TestTheSweepDeletesAQuestionAfter24MonthsAndALimitsRowsAfterADay(t *testing.T) {
	e := newEnv(t)
	first := e.ask("First?").ID
	e.advance(time.Hour)
	second := e.ask("Second?", first).ID
	spent := `INSERT INTO qa_spend_days VALUES ('2027-01-04', 7)`
	e.exec(spent)
	e.exec(`INSERT INTO rate_limit_refusals (endpoint, dimension, key_value, created_at) VALUES ('qa_question_hour', 'ip', '1', $1), ('signup', 'ip', '1', $1)`, opened)
	e.exec(`INSERT INTO rate_limit_buckets (key, window_start, count) VALUES ('signup:ip:1', $1, 1)`, opened)
	limits := func() int {
		return testdb.Scalar[int](t, e.db.Admin, `SELECT (SELECT count(*) FROM rate_limit_buckets) + (SELECT count(*) FROM rate_limit_refusals)`)
	}

	e.sweep(opened.Add(23 * time.Hour))
	if e.kept() != 2 || limits() < 6 {
		t.Fatalf("kept %d questions and %d limit rows inside a day, want all", e.kept(), limits())
	}
	e.sweep(opened.Add(26 * time.Hour))
	if n := limits(); n != 2 {
		t.Errorf("%d limit rows left, want signup's two alone", n)
	}
	e.sweep(opened.AddDate(0, 24, 0).Add(time.Minute))
	if e.kept() != 1 || e.previous(second) != "" {
		t.Errorf("kept %d with previous %q, want the second alone, its link cleared", e.kept(), e.previous(second))
	}
	if e.spentNanos() != 7 {
		t.Errorf("spent = %d, want the total untouched", e.spentNanos())
	}
}

func TestTheSweepsRefuseARunOutsideTheWorker(t *testing.T) {
	e := newEnv(t)
	tx := e.db.BeginAs(t)
	if err := (question.Sweeper{}).ProcessPending(t.Context(), tx); err == nil {
		t.Error("the sweep ran with no worker door")
	}
}
