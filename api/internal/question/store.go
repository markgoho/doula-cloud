package question

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"
)

// record is one row of qa_questions.
type record struct {
	id            string
	question      string
	answer        string
	pages         []string
	askedAt       time.Time
	pressed       string
	kind          Kind
	outcome       Outcome
	failure       NoAnswerError
	sourceVersion string
	sorted        Usage
	answered      Usage
	previousID    string
}

// source keeps what an answer came from, once: a page's path, or SourceFacts.
func (r *record) source(name string) {
	if !slices.Contains(r.pages, name) {
		r.pages = append(r.pages, name)
	}
}

func null(s string) sql.NullString { return sql.NullString{String: s, Valid: s != ""} }

func (r record) save(ctx context.Context, db *sql.DB) error {
	if _, err := db.ExecContext(ctx,
		`SELECT qa_question_record($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
		r.id, r.question, r.answer, r.pages, r.askedAt, null(r.pressed), null(string(r.kind)), r.outcome,
		null(string(r.failure)), r.sourceVersion, null(r.sorted.Model), r.sorted.NanoUSD,
		null(r.answered.Model), null(r.answered.Host), r.answered.NanoUSD, null(r.previousID),
	); err != nil {
		return fmt.Errorf("question: record: %w", err)
	}
	return nil
}

// earlier looks up the words of the questions asked before this one, oldest
// first, and the id of the last of them. An id that is not one, is older than
// earlierFor, or failed is left out.
func earlier(ctx context.Context, db *sql.DB, ids []string, now time.Time) (turns []Turn, last string, err error) {
	var asked []string
	for _, id := range ids[max(0, len(ids)-maxEarlier):] {
		if parsed, err := uuid.Parse(id); err == nil {
			asked = append(asked, parsed.String())
		}
	}
	if len(asked) == 0 {
		return nil, "", nil
	}
	rows, err := db.QueryContext(ctx, `SELECT id, question, answer FROM qa_questions_earlier($1::uuid[], $2)`,
		slices.Compact(asked), now.Add(-earlierFor))
	if err != nil {
		return nil, "", fmt.Errorf("question: read earlier: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var t Turn
		if err := rows.Scan(&last, &t.Question, &t.Answer); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, "", fmt.Errorf("question: scan earlier: %w", err)
		}
		turns = append(turns, t)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, "", fmt.Errorf("question: iterate earlier: %w", err)
	}
	return turns, last, nil
}

// spent reports whether either stop has been reached.
func spent(ctx context.Context, db *sql.DB, now time.Time) (bool, error) {
	var day, total int64
	if err := db.QueryRowContext(ctx, `SELECT day_nanousd, total_nanousd FROM qa_spend_read($1)`, now).Scan(&day, &total); err != nil {
		return false, fmt.Errorf("question: read spending: %w", err)
	}
	return day >= dayStop || total >= totalStop, nil
}

func spend(ctx context.Context, db *sql.DB, now time.Time, nanoUSD int64) error {
	if _, err := db.ExecContext(ctx, `SELECT qa_spend_add($1, $2)`, now, nanoUSD); err != nil {
		return fmt.Errorf("question: record spending: %w", err)
	}
	return nil
}
