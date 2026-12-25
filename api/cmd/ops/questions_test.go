package main

import (
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/question"
	"doula-cloud/api/internal/testdb"
)

const (
	questionsPath = "/api/questions/"
	searchPath    = questionsPath + "search"
	fixWords      = "Say it is per birth."
	markActKey    = "mark-key"
	argFilter     = "filters"
	argWords      = "words"
	questionKind  = string(opsapi.SubjectQuestion)
	noKey         = "no key"
)

var asked = time.Date(2026, 10, 1, 14, 0, 0, 0, time.UTC)

// questionStack is a run of three questions, and one asked alone that was
// turned away.
type questionStack struct {
	*opsStack
	cookie               string
	first, second, third string
	alone                string
}

func newQuestionStack(t *testing.T) *questionStack {
	t.Helper()
	s := &questionStack{opsStack: newOpsStack(t, false)}
	s.cookie = s.signedInCookie()
	s.first = s.question("What does it cost?", "$50 per birth.", 0, "")
	s.second = s.question("And for twins?", "One Credit covers 100% of it.", time.Minute, s.first)
	s.third = s.question("And later?", "Another Credit.", 2*time.Minute, s.second)
	s.alone = s.question("Who is my senator?", "The Q&A answers questions about DoulaCloud.", time.Hour, "")
	s.exec(`UPDATE qa_questions SET kind = 'else', outcome = 'turned_away', answer_model = NULL, answer_host = NULL, answer_cost_nanousd = 0, pages = '{}', pressed_name = NULL WHERE id = $1`, s.alone)
	s.exec(`INSERT INTO qa_spend_days (day, spent_nanousd) VALUES ('2026-10-01', 1500000000), ('2026-10-02', 500000000)`)
	return s
}

func (s *questionStack) question(words, answer string, after time.Duration, previous string) string {
	s.t.Helper()
	return testdb.Scalar[string](s.t, s.db.Admin,
		`INSERT INTO qa_questions (id, question, answer, pages, asked_at, pressed_name, kind, outcome, source_version,
		                           sort_model, sort_cost_nanousd, answer_model, answer_host, answer_cost_nanousd, previous_id)
		 VALUES (gen_random_uuid(), $1, $2, '{/pricing,facts}', $3, 'cost', 'product', 'answered', 'v1', 'sorter', 100, 'answerer', 'Fireworks', 2000, NULLIF($4, '')::uuid)
		 RETURNING id`, words, answer, asked.Add(after), previous)
}

func (s *questionStack) search(body map[string]any) opsapi.QuestionPage {
	s.t.Helper()
	return bodyOf[opsapi.QuestionPage](s.t, s.send(http.MethodPost, searchPath, s.cookie, nil, body))
}

func (s *questionStack) found(body map[string]any) []string {
	s.t.Helper()
	ids := []string{}
	for _, item := range s.search(body).Items {
		ids = append(ids, item.ID)
	}
	return ids
}

func (s *questionStack) open(id string) opsapi.QuestionView {
	s.t.Helper()
	return bodyOf[opsapi.QuestionView](s.t, s.send(http.MethodGet, questionsPath+id, s.cookie, nil, nil))
}

func (s *questionStack) mark(id, key string, body map[string]any) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.postKeyed(questionsPath+id+"/marks", s.cookie, key, body)
}

func (s *questionStack) remove(id, key string, others ...string) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.postKeyed(questionsPath+id+"/deletion", s.cookie, key, map[string]any{"others": others})
}

func fixThis() map[string]any {
	return map[string]any{fieldMark: opsapi.MarkFixThis, "on": true, fieldNote: "  " + fixWords + " "}
}

func writeAbout(on bool) map[string]any {
	return map[string]any{fieldMark: opsapi.MarkWriteAboutThis, "on": on}
}

func TestQuestions_ListsEachQuestionNewestFirstWithWhatItFollowedAndTheSpending(t *testing.T) {
	s := newQuestionStack(t)

	page := s.search(map[string]any{})

	if got := s.found(map[string]any{argFilter: []string{}}); !slices.Equal(got, []string{s.alone, s.third, s.second, s.first}) {
		t.Fatalf("list = %v", got)
	}
	if page.SpentNanoUSD != 2_000_000_000 || page.LimitNanoUSD != 50_000_000_000 || page.HasMore {
		t.Errorf("page = spent %d of %d, more %v", page.SpentNanoUSD, page.LimitNanoUSD, page.HasMore)
	}
	third, first := page.Items[1], page.Items[3]
	if third.PreviousQuestion != "And for twins?" || third.Question != "And later?" || !third.AskedAt.Equal(asked.Add(2*time.Minute)) ||
		third.Kind != question.KindProduct || third.Outcome != question.OutcomeAnswered || len(third.Marks) != 0 {
		t.Errorf("follow-up = %+v", third)
	}
	if first.PreviousQuestion != "" {
		t.Errorf("the first question says it followed %q", first.PreviousQuestion)
	}
}

func TestQuestions_Filters(t *testing.T) {
	s := newQuestionStack(t)
	failed := s.question("Is it down?", "Something went wrong.", 2*time.Hour, "")
	s.exec(`UPDATE qa_questions SET outcome = 'failed', failure = 'sort_failed', kind = NULL WHERE id = $1`, failed)
	bare := s.question("Does it do payroll?", "This site doesn't say.", 3*time.Hour, "")
	s.exec(`UPDATE qa_questions SET outcome = 'not_covered' WHERE id = $1`, bare)
	s.mark(s.first, "a", fixThis())
	s.mark(s.second, "b", writeAbout(true))

	for filters, want := range map[string][]string{
		"answered":                  {s.third, s.second, s.first},
		"turned_away":               {bare, failed, s.alone},
		"answered turned_away":      {bare, failed, s.alone, s.third, s.second, s.first},
		"fix_this":                  {s.first},
		"write_about_this":          {s.second},
		"answered fix_this":         {s.first},
		"turned_away fix_this":      {},
		"fix_this write_about_this": {},
	} {
		if got := s.found(map[string]any{argFilter: strings.Fields(filters)}); !slices.Equal(got, want) {
			t.Errorf("%s = %v, want %v", filters, got, want)
		}
	}
	marks := s.search(map[string]any{argFilter: []opsapi.QuestionMark{opsapi.MarkFixThis}}).Items[0].Marks
	if !slices.Equal(marks, []opsapi.QuestionMark{opsapi.MarkFixThis}) {
		t.Errorf("marks = %v", marks)
	}
}

func TestQuestions_ASearchFindsEveryWordInTheQuestionOrTheAnswer(t *testing.T) {
	s := newQuestionStack(t)

	for words, want := range map[string][]string{
		"TWINS":        {s.second},
		"credit twins": {s.second},
		"100%":         {s.second},
		"credit":       {s.third, s.second},
		"_":            {},
		"  ":           {s.alone, s.third, s.second, s.first},
	} {
		if got := s.found(map[string]any{argWords: words}); !slices.Equal(got, want) {
			t.Errorf("%q found %v, want %v", words, got, want)
		}
	}
}

func TestQuestions_PagesByCursor(t *testing.T) {
	s := newQuestionStack(t)
	for i := range questionPageSize {
		s.question("Filler", "Filler.", time.Duration(i+2)*time.Hour, "")
	}

	page := s.search(map[string]any{})
	if len(page.Items) != questionPageSize || !page.HasMore || page.NextCursor == nil {
		t.Fatalf("first page = %d items, more %v", len(page.Items), page.HasMore)
	}
	if got := s.found(map[string]any{argCursor: *page.NextCursor}); !slices.Equal(got, []string{s.alone, s.third, s.second, s.first}) {
		t.Errorf("second page = %v", got)
	}
}

func TestQuestions_RefusesASearchItCannotMake(t *testing.T) {
	s := newQuestionStack(t)

	for name, body := range map[string]map[string]any{
		argFilter: {argFilter: []string{"best"}},
		argWords:  {argWords: strings.Repeat("a", maxSearchRunes+1)},
		argCursor: {argCursor: "nonsense"},
		"field":   {"order": "oldest"},
	} {
		if w := s.send(http.MethodPost, searchPath, s.cookie, nil, body); w.Code != http.StatusBadRequest {
			t.Errorf("%s: status = %d, want 400", name, w.Code)
		}
	}
}

func TestQuestion_ShowsEverythingKeptAndItsWholeRunAndRecordsNothing(t *testing.T) {
	s := newQuestionStack(t)
	before := s.count(`SELECT count(*) FROM operator_acts`)

	v := s.open(s.second)

	if v.Answer != "One Credit covers 100% of it." || !slices.Equal(v.Pages, []string{"/pricing", "facts"}) || v.PressedName != "cost" ||
		v.SourceVersion != "v1" || v.Failure != "" || len(v.Marks) != 0 {
		t.Errorf("question = %+v", v)
	}
	if *v.Sorted != (opsapi.ModelRun{Model: "sorter", CostNanoUSD: 100}) || *v.Answered != (opsapi.ModelRun{Model: "answerer", Host: "Fireworks", CostNanoUSD: 2000}) {
		t.Errorf("models = %+v, %+v", v.Sorted, v.Answered)
	}
	for _, id := range []string{s.first, s.second, s.third} {
		run := []string{}
		for _, line := range s.open(id).Run {
			run = append(run, line.ID)
		}
		if !slices.Equal(run, []string{s.first, s.second, s.third}) {
			t.Errorf("run of %s = %v", id, run)
		}
	}
	if after := s.count(`SELECT count(*) FROM operator_acts`); after != before {
		t.Errorf("opening questions wrote %d acts", after-before)
	}
}

func TestQuestion_OneTurnedAwayHasNoAnsweringModel(t *testing.T) {
	s := newQuestionStack(t)

	v := s.open(s.alone)

	if v.Answered != nil || v.Sorted == nil || len(v.Pages) != 0 || len(v.Run) != 1 {
		t.Errorf("question = %+v", v)
	}
}

func TestQuestion_NoModelRanOnOneThatFailedFirst(t *testing.T) {
	s := newQuestionStack(t)
	s.exec(`UPDATE qa_questions SET sort_model = NULL WHERE id = $1`, s.alone)

	if v := s.open(s.alone); v.Sorted != nil {
		t.Errorf("sorted = %+v, want none", v.Sorted)
	}
}

func TestQuestion_NoneAtTheAddress(t *testing.T) {
	s := newQuestionStack(t)

	for _, id := range []string{malformedPracticeID, unknownPracticeID} {
		for name, w := range map[string]*httptest.ResponseRecorder{
			"read":   s.send(http.MethodGet, questionsPath+id, s.cookie, nil, nil),
			"mark":   s.mark(id, "k", fixThis()),
			"delete": s.remove(id, "k"),
		} {
			if w.Code != http.StatusNotFound {
				t.Errorf("%s %s: status = %d, want 404", name, id, w.Code)
			}
		}
	}
}

func TestQuestionMark_FixThisKeepsTheNoteQueuesTheIssueAndRecordsTheAct(t *testing.T) {
	s := newQuestionStack(t)

	first := s.mark(s.first, markActKey, fixThis())
	if got := bodyOf[opsapi.QuestionMarkResult](t, first); got != (opsapi.QuestionMarkResult{Mark: opsapi.MarkFixThis, On: true}) {
		t.Errorf("result = %+v", got)
	}
	requireReplay(t, first, s.mark(s.first, markActKey, fixThis()))

	marks := s.open(s.first).Marks
	if len(marks) != 1 || marks[0].Note != fixWords || marks[0].MarkedBy == "" || !marks[0].MarkedAt.Equal(opsStart) || marks[0].Issue.State != "pending" {
		t.Errorf("marks = %+v", marks)
	}
	s.requireAct("question_marked", wantAct{subjectKind: questionKind, subjectID: s.first, at: opsStart,
		details: `{"mark": "fix_this", "requestKey": "mark-key"}`})
	if n := s.count(`SELECT count(*) FROM qa_fix_outbox WHERE act = 'open'`); n != 1 {
		t.Errorf("issues queued = %d, want 1", n)
	}
	requireConflict(t, s.mark(s.first, "again", fixThis()), msgAlreadyMarked)
}

func TestQuestionMark_WriteAboutThisHasNoNoteAndNoIssue(t *testing.T) {
	s := newQuestionStack(t)

	bodyOf[opsapi.QuestionMarkResult](t, s.mark(s.first, "on", writeAbout(true)))

	if marks := s.open(s.first).Marks; len(marks) != 1 || marks[0].Note != "" || marks[0].Issue != nil {
		t.Errorf("marks = %+v", marks)
	}
	if n := s.count(`SELECT count(*) FROM qa_fix_outbox`); n != 0 {
		t.Errorf("issues queued = %d, want none", n)
	}
}

func TestQuestionMark_TakenOff(t *testing.T) {
	s := newQuestionStack(t)
	s.mark(s.first, "on", fixThis())
	s.exec(`UPDATE qa_question_marks SET issue_number = 7`)

	bodyOf[opsapi.QuestionMarkResult](t, s.mark(s.first, "off", map[string]any{fieldMark: opsapi.MarkFixThis, "on": false}))

	if marks := s.open(s.first).Marks; len(marks) != 0 {
		t.Errorf("marks = %+v, want none", marks)
	}
	if n := s.count(`SELECT issue_number FROM qa_fix_outbox WHERE act = 'close'`); n != 7 {
		t.Errorf("issue to close = %d, want 7", n)
	}
	s.requireAct("question_unmarked", wantAct{subjectKind: questionKind, subjectID: s.first, at: opsStart, details: `{"mark": "fix_this", "requestKey": "off"}`})
	requireConflict(t, s.mark(s.first, "off again", writeAbout(false)), msgAlreadyUnmarked)
}

func TestQuestionMark_Refuses(t *testing.T) {
	s := newQuestionStack(t)

	for name, tc := range map[string]struct {
		body        map[string]any
		field, want string
	}{
		"no note":           {map[string]any{fieldMark: string(opsapi.MarkFixThis), "on": true, fieldNote: " "}, fieldNote, msgNoteNeeded},
		"a long note":       {map[string]any{fieldMark: string(opsapi.MarkFixThis), "on": true, fieldNote: strings.Repeat("a", maxNoteRunes+1)}, fieldNote, msgNoteTooLong},
		"a note to write":   {map[string]any{fieldMark: "write_about_this", "on": true, fieldNote: "x"}, fieldNote, msgNoteNotTaken},
		"a note taking off": {map[string]any{fieldMark: string(opsapi.MarkFixThis), "on": false, fieldNote: "x"}, fieldNote, msgNoteNotTaken},
		"another mark":      {map[string]any{fieldMark: "star", "on": true}, "mark", msgBadMark},
	} {
		t.Run(name, func(t *testing.T) { requireField(t, s.mark(s.first, name, tc.body), tc.field, tc.want) })
	}
	for name, w := range map[string]*httptest.ResponseRecorder{
		noKey:           s.mark(s.first, "", fixThis()),
		"another field": s.mark(s.first, "k", map[string]any{fieldMark: string(opsapi.MarkFixThis), "by": "me"}),
	} {
		if w.Code != http.StatusBadRequest {
			t.Errorf("%s: status = %d, want 400", name, w.Code)
		}
	}
}

func TestQuestionDeletion_TakesOnlyTheChosenAndClearsTheLink(t *testing.T) {
	s := newQuestionStack(t)
	s.mark(s.second, "fix", fixThis())
	s.mark(s.second, "write", writeAbout(true))

	first := s.remove(s.second, "del")

	if got := bodyOf[opsapi.QuestionDeletionResult](t, first); got.Deleted != 1 {
		t.Errorf("deleted = %d, want 1", got.Deleted)
	}
	requireReplay(t, first, s.remove(s.second, "del"))
	if got := s.found(map[string]any{}); !slices.Equal(got, []string{s.alone, s.third, s.first}) {
		t.Errorf("left = %v", got)
	}
	if v := s.open(s.third); len(v.Run) != 1 {
		t.Errorf("the follow-up still has a run: %+v", v.Run)
	}
	if n := s.count(`SELECT count(*) FROM qa_question_marks`); n != 0 {
		t.Errorf("marks left = %d, want none", n)
	}
	if n := s.count(`SELECT count(*) FROM qa_fix_outbox WHERE act = 'close'`); n != 1 {
		t.Errorf("issues to close = %d, want 1", n)
	}
	s.requireAct("question_deleted", wantAct{subjectKind: questionKind, subjectID: s.second, at: opsStart, details: `{"requestKey": "del"}`})
	if n := s.count(`SELECT total_nanousd FROM qa_spend_read(now())`); n != 2_000_000_000 {
		t.Errorf("spent = %d, want the deletion to leave it", n)
	}
}

func TestQuestionDeletion_TakesTheOthersChosenWithAnActForEach(t *testing.T) {
	s := newQuestionStack(t)

	got := bodyOf[opsapi.QuestionDeletionResult](t, s.remove(s.first, "del", s.third, s.third, s.first))

	if got.Deleted != 2 || s.count(`SELECT count(*) FROM operator_acts WHERE action = 'question_deleted'`) != 2 {
		t.Errorf("deleted = %d", got.Deleted)
	}
	if left := s.found(map[string]any{}); !slices.Equal(left, []string{s.alone, s.second}) {
		t.Errorf("left = %v", left)
	}
}

func TestQuestionDeletion_RefusesAQuestionOutsideTheRun(t *testing.T) {
	s := newQuestionStack(t)

	for name, w := range map[string]*httptest.ResponseRecorder{
		"outside the run": s.remove(s.first, "k", s.alone),
		noKey:             s.remove(s.first, ""),
	} {
		if w.Code != http.StatusBadRequest {
			t.Errorf("%s: status = %d, want 400", name, w.Code)
		}
	}
	if n := s.count(`SELECT count(*) FROM qa_questions`); n != 4 {
		t.Errorf("questions = %d, want 4", n)
	}
}

func TestQuestions_NoActHoldsAWordOfTheQuestionOrTheNote(t *testing.T) {
	s := newQuestionStack(t)
	s.mark(s.first, "a", fixThis())
	s.remove(s.first, "b")

	for _, details := range testdb.Column[string](t, s.db.Admin, `SELECT details::text FROM operator_acts`) {
		if strings.Contains(details, "cost") || strings.Contains(details, "birth") {
			t.Errorf("details = %s", details)
		}
	}
}
