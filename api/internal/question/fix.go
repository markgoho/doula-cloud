package question

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"doula-cloud/api/internal/feedback"
	"doula-cloud/api/internal/outbox"
)

// FixLabel is what the daily check looks for in the private Feedback
// repository (docs/agents/qa-daily-check.md).
const FixLabel = "qa-fix"

const actOpen = "open"

// FixWorker opens an issue for each answer an operator marked "Fix this", and
// closes it once the mark is taken off or its question is deleted. A question
// that only ages out leaves its issue alone.
type FixWorker struct {
	Issues     feedback.IssueCreator
	OpsBaseURL string
	Now        func() time.Time
}

type fixJob struct {
	id           string
	attemptCount int
	act          string
	markID       string
	markedAt     time.Time
	issueNumber  int
}

const fixClaimQuery = `SELECT id, attempt_count, act, mark_id, marked_at, COALESCE(issue_number, 0)
	   FROM qa_fix_outbox
	  WHERE ` + outbox.ClaimDue + `
	  ORDER BY next_attempt_at, created_at
	  LIMIT $1
	  FOR UPDATE SKIP LOCKED`

func scanFixJob(rows *sql.Rows) (fixJob, error) {
	var j fixJob
	if err := rows.Scan(&j.id, &j.attemptCount, &j.act, &j.markID, &j.markedAt, &j.issueNumber); err != nil {
		// coverage:ignore reason: DB scan failure, not exercised by unit tests
		return j, fmt.Errorf("question: scan fix job: %w", err)
	}
	return j, nil
}

// ProcessPending performs every due job.
func (w FixWorker) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	inner := outbox.Worker{Now: w.Now, Table: "qa_fix_outbox"}
	if err := inner.HandlePending(ctx, tx, fixClaimQuery, scanFixJob, w.perform); err != nil {
		// coverage:ignore reason: only reached by a DB failure inside the outbox package, not exercised by unit tests
		return fmt.Errorf("question: %w", err)
	}
	return nil
}

func (w FixWorker) perform(ctx context.Context, tx *sql.Tx, inner outbox.Worker, j fixJob, now time.Time) error {
	work := w.close
	if j.act == actOpen {
		work = w.open
	}
	isDone, err := work(ctx, tx, j)
	if dbErr, ok := errors.AsType[*markError](err); ok {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return dbErr
	}
	switch {
	case err != nil:
		err = inner.MarkFailed(ctx, tx, j.id, j.attemptCount, err, now)
	case isDone:
		err = inner.MarkSent(ctx, tx, j.id, now)
	default:
		err = inner.MarkSkipped(ctx, tx, j.id, outbox.SkipAlreadyResolved, now)
	}
	if err != nil {
		// coverage:ignore reason: only reached by a DB failure inside the outbox package, not exercised by unit tests
		return fmt.Errorf("question: %w", err)
	}
	return nil
}

// markError is the database failing, which ends the run; anything else is
// GitHub's, and is tried again.
type markError struct{ err error }

func (e *markError) Error() string {
	// coverage:ignore reason: DB failure, not exercised by unit tests
	return "question: read or write a mark: " + e.err.Error()
}

func (e *markError) Unwrap() error {
	// coverage:ignore reason: DB failure, not exercised by unit tests
	return e.err
}

// open opens the mark's issue, or takes up the one an earlier attempt opened,
// and labels it. It does nothing for a mark that is gone.
func (w FixWorker) open(ctx context.Context, tx *sql.Tx, j fixJob) (bool, error) {
	var questionID, note, version string
	var kind sql.NullString
	var pages string
	err := tx.QueryRowContext(ctx, `SELECT question_id, note, kind, array_to_string(pages, E'\n'), source_version FROM qa_fix_read($1)`,
		j.markID).Scan(&questionID, &note, &kind, &pages, &version)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return false, &markError{err}
	}
	number, err := feedback.FindIssueByMarker(ctx, w.Issues, fixMarker(j.markID), j.markedAt)
	if err != nil {
		return false, fmt.Errorf("question: find fix issue: %w", err)
	}
	if number == 0 {
		body := fixBody(note, kind.String, pages, version, w.OpsBaseURL+"/questions/"+questionID, j.markID)
		if number, err = w.Issues.CreateIssue(ctx, "Fix an answer in the Q&A", body); err != nil {
			return false, fmt.Errorf("question: open fix issue: %w", err)
		}
	}
	if err := w.Issues.AddLabels(ctx, number, []string{FixLabel}); err != nil {
		return false, fmt.Errorf("question: label fix issue: %w", err)
	}
	var isMarked bool
	if err := tx.QueryRowContext(ctx, `SELECT qa_fix_opened($1, $2)`, j.markID, number).Scan(&isMarked); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return false, &markError{err}
	}
	if !isMarked {
		// The mark was taken off while GitHub was answering.
		return true, w.closeIssue(ctx, number)
	}
	return true, nil
}

func (w FixWorker) close(ctx context.Context, _ *sql.Tx, j fixJob) (bool, error) {
	number := j.issueNumber
	if number == 0 {
		var err error
		if number, err = feedback.FindIssueByMarker(ctx, w.Issues, fixMarker(j.markID), j.markedAt); err != nil {
			return false, fmt.Errorf("question: find fix issue: %w", err)
		}
	}
	if number == 0 {
		return false, nil
	}
	return true, w.closeIssue(ctx, number)
}

func (w FixWorker) closeIssue(ctx context.Context, number int) error {
	if err := w.Issues.CloseIssue(ctx, number); err != nil {
		return fmt.Errorf("question: close fix issue: %w", err)
	}
	return nil
}

func fixMarker(markID string) string { return "<!-- doula-cloud-qa-mark-id: " + markID + " -->" }

// fixBody never holds the visitor's words: nothing that reads them is given to
// it.
func fixBody(note, kind, pages, version, link, markID string) string {
	var b strings.Builder
	b.WriteString(note + "\n\n")
	if kind == "" {
		kind = "not sorted"
	}
	b.WriteString("Kind: " + kind + "\n")
	b.WriteString("Pages named: " + pagesLine(pages) + "\n")
	b.WriteString("Source version: `" + version + "`\n")
	b.WriteString("\n[Read the question](" + link + ")\n")
	b.WriteString("\n" + fixMarker(markID) + "\n")
	return b.String()
}

func pagesLine(pages string) string {
	if pages == "" {
		return "none"
	}
	return "`" + strings.ReplaceAll(pages, "\n", "`, `") + "`"
}
