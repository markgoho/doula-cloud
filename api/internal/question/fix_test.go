package question_test

import (
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/feedback"
	"doula-cloud/api/internal/question"
	"doula-cloud/api/internal/testdb"
)

const (
	visitorWords = "Can my backup see the birth plan?"
	fixNote      = "Say that a backup sees it once the birth is hers."
)

// fixEnv is one question, a fake GitHub, and the worker between them.
type fixEnv struct {
	*env
	issues     *feedback.FakeIssueCreator
	worker     question.FixWorker
	questionID string
	operatorID string
}

func newFixEnv(t *testing.T) *fixEnv {
	t.Helper()
	e := &fixEnv{env: newEnv(t), issues: feedback.NewFakeIssueCreator()}
	// The claim reads Postgres's own clock, so a retry has to be due already.
	e.now.Store(time.Now().Add(-24 * time.Hour).UnixNano())
	e.worker = question.FixWorker{Issues: e.issues, OpsBaseURL: "https://ops.example", Now: e.clock}
	e.operatorID = testdb.Scalar[string](t, e.db.Admin,
		`INSERT INTO operators (identity_uid, name, email) VALUES ('fix-op', 'Op', 'op@example.com') RETURNING id`)
	e.questionID = testdb.Scalar[string](t, e.db.Admin,
		`INSERT INTO qa_questions (id, question, answer, pages, asked_at, kind, outcome, source_version)
		 VALUES (gen_random_uuid(), $1, 'Yes, a backup can.', '{/pricing,/security}', $2, 'product', 'answered', 'v1') RETURNING id`, visitorWords, e.clock())
	return e
}

func (e *fixEnv) mark() {
	e.t.Helper()
	if !testdb.Scalar[bool](e.t, e.db.Ops, `SELECT ops_mark_qa_question($1, 'fix_this', $2, $3, $4)`, e.questionID, fixNote, e.operatorID, e.clock()) {
		e.t.Fatal("the question was not marked")
	}
}

func (e *fixEnv) unmark() {
	e.t.Helper()
	if !testdb.Scalar[bool](e.t, e.db.Ops, `SELECT ops_unmark_qa_question($1, 'fix_this')`, e.questionID) {
		e.t.Fatal("the mark was not taken off")
	}
}

func (e *fixEnv) run() {
	e.t.Helper()
	e.db.RunAsWorker(e.t, e.worker.ProcessPending)
}

func (e *fixEnv) wantJobs(want ...string) {
	e.t.Helper()
	if got := testdb.Column[string](e.t, e.db.Admin, `SELECT act || ' ' || status FROM qa_fix_outbox ORDER BY created_at, act DESC`); !slices.Equal(got, want) {
		e.t.Errorf("jobs = %v, want %v", got, want)
	}
}

func TestFixWorker_OpensALabeledIssueWithoutTheVisitorsWords(t *testing.T) {
	e := newFixEnv(t)
	e.mark()

	e.run()

	issue := e.issues.Issues[1]
	want := fixNote + "\n\nKind: product\nPages named: `/pricing`, `/security`\nSource version: `v1`\n\n[Read the question](https://ops.example/questions/" + e.questionID + ")\n"
	if !strings.HasPrefix(issue.Body, want) || !slices.Equal(issue.Labels, []string{question.FixLabel}) {
		t.Errorf("issue = %+v, want the body to start %q", issue, want)
	}
	if strings.Contains(issue.Title+issue.Body, visitorWords) || strings.Contains(issue.Body, "a backup can") {
		t.Errorf("the issue holds the question or the answer: %+v", issue)
	}
	if n := testdb.Scalar[int](t, e.db.Admin, `SELECT issue_number FROM qa_question_marks`); n != 1 {
		t.Errorf("recorded issue = %d, want 1", n)
	}
	e.wantJobs("open sent")
}

func TestFixWorker_NamesAQuestionThatWasNotSortedAndNamedNoPage(t *testing.T) {
	e := newFixEnv(t)
	e.exec(`UPDATE qa_questions SET kind = NULL, pages = '{}'`)
	e.mark()

	e.run()

	if body := e.issues.Issues[1].Body; !strings.Contains(body, "Kind: not sorted\nPages named: none\n") {
		t.Errorf("body = %q", body)
	}
}

func TestFixWorker_ARetryTakesUpItsOwnEarlierIssue(t *testing.T) {
	e := newFixEnv(t)
	e.mark()
	e.issues.AddLabelsErr = errors.New("502")
	e.run()
	e.wantJobs("open pending")
	e.issues.AddLabelsErr = nil

	e.run()

	if len(e.issues.Issues) != 1 || !slices.Equal(e.issues.Issues[1].Labels, []string{question.FixLabel}) {
		t.Errorf("issues = %+v, want the first one, labeled", e.issues.Issues)
	}
	e.wantJobs("open sent")
}

func TestFixWorker_TriesAgainWhenGitHubRefuses(t *testing.T) {
	refused := errors.New("401")
	for name, breaks := range map[string]func(*feedback.FakeIssueCreator){
		"listing":  func(f *feedback.FakeIssueCreator) { f.ListIssuesErr = refused },
		"creating": func(f *feedback.FakeIssueCreator) { f.CreateIssueErr = refused },
	} {
		t.Run(name, func(t *testing.T) {
			e := newFixEnv(t)
			e.mark()
			breaks(e.issues)

			e.run()

			e.wantJobs("open pending")
		})
	}
}

func TestFixWorker_ClosesTheIssueOnceTheMarkIsTakenOff(t *testing.T) {
	e := newFixEnv(t)
	e.mark()
	e.run()
	e.unmark()

	e.run()

	if !e.issues.Issues[1].Closed {
		t.Error("the issue is still open")
	}
	e.wantJobs("open sent", "close sent")
}

func TestFixWorker_ClosesTheIssueOfADeletedQuestion(t *testing.T) {
	e := newFixEnv(t)
	e.mark()
	e.run()
	if !testdb.Scalar[bool](t, e.db.Ops, `SELECT ops_delete_qa_question($1)`, e.questionID) {
		t.Fatal("the question was not deleted")
	}

	e.run()

	if !e.issues.Issues[1].Closed {
		t.Error("the issue is still open")
	}
}

func TestFixWorker_AMarkTakenOffBeforeItsIssueOpenedOpensNone(t *testing.T) {
	e := newFixEnv(t)
	e.mark()
	e.unmark()

	e.run()

	if len(e.issues.Issues) != 0 {
		t.Errorf("issues = %+v, want none", e.issues.Issues)
	}
	e.wantJobs("open skipped", "close skipped")
}

func TestFixWorker_ClosesAnIssueWhoseNumberWasNeverRecorded(t *testing.T) {
	e := newFixEnv(t)
	e.mark()
	e.issues.AddLabelsErr = errors.New("502")
	e.run()
	e.unmark()

	e.run()

	if !e.issues.Issues[1].Closed {
		t.Error("the issue is still open")
	}
	e.wantJobs("open skipped", "close sent")
}

func TestFixWorker_TriesAgainWhenAnIssueCannotBeClosed(t *testing.T) {
	refused := errors.New("401")
	for name, tc := range map[string]struct {
		opened bool
		breaks func(*feedback.FakeIssueCreator)
	}{
		"finding": {false, func(f *feedback.FakeIssueCreator) { f.ListIssuesErr = refused }},
		"closing": {true, func(f *feedback.FakeIssueCreator) { f.CloseIssueErr = refused }},
	} {
		t.Run(name, func(t *testing.T) {
			e := newFixEnv(t)
			e.mark()
			if tc.opened {
				e.run()
			}
			e.unmark()
			tc.breaks(e.issues)

			e.run()

			if got := testdb.Scalar[string](t, e.db.Admin, `SELECT status::text FROM qa_fix_outbox WHERE act = 'close'`); got != "pending" {
				t.Errorf("close = %s, want it tried again", got)
			}
		})
	}
}

func TestFixWorker_ClosesAnIssueWhoseMarkWentWhileItOpened(t *testing.T) {
	e := newFixEnv(t)
	e.mark()
	e.issues.AfterCreate = func(int) { e.unmark() }

	e.run()

	if !e.issues.Issues[1].Closed {
		t.Error("the issue is still open")
	}
}

func TestFixWorker_TheRetentionSweepLeavesTheIssueAlone(t *testing.T) {
	e := newFixEnv(t)
	e.mark()
	e.run()
	e.exec(`UPDATE qa_questions SET asked_at = asked_at - interval '3 years'`)
	e.db.RunAsWorker(t, question.Sweeper{}.ProcessPending)
	if n := testdb.Scalar[int](t, e.db.Admin, `SELECT count(*) FROM qa_question_marks`); n != 0 {
		t.Fatalf("marks left = %d, want none", n)
	}

	e.run()

	if e.issues.Issues[1].Closed {
		t.Error("the sweep closed the issue")
	}
	e.wantJobs("open sent")
}
