package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/feedback"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/question"
)

const (
	questionPageSize = 50
	maxSearchRunes   = 200
	maxNoteRunes     = 2000
)

const (
	msgQuestionNotFound    = "There is no question at this address. It may have been deleted, or it was asked more than 24 months ago."
	msgBadQuestionFilter   = "The list can't be narrowed that way."
	msgSearchTooLong       = "Search for 200 characters or fewer."
	msgSearchOtherField    = "Send only filters, words and a cursor."
	msgMarkOtherField      = "Send only the mark, whether it is on, and the note. Who makes it comes from your sign-in."
	msgBadMark             = "A question can be marked only Fix this or Write about this."
	msgNoteNeeded          = "Enter what to fix"
	msgNoteTooLong         = "What to fix must be 2,000 characters or fewer"
	msgNoteNotTaken        = "Only Fix this takes a note."
	msgAlreadyMarked       = "This question already has that mark, so nothing has changed."
	msgAlreadyUnmarked     = "This question doesn't have that mark, so nothing has changed."
	msgDeleteOtherField    = "Send only which others to delete. Who deletes them comes from your sign-in."
	msgDeleteOutsideTheRun = "Only questions asked with this one can be deleted with it. Nothing has changed."
)

const (
	fieldMark = "mark"
	fieldNote = "note"
)

var (
	searchFields   = map[string]bool{"filters": true, "words": true, "cursor": true}
	markFields     = map[string]bool{fieldMark: true, "on": true, fieldNote: true}
	deletionFields = map[string]bool{"others": true}

	questionFilters = []opsapi.QuestionFilter{opsapi.QuestionsAnswered, opsapi.QuestionsTurnedAway, opsapi.QuestionsToFix, opsapi.QuestionsToWrite}
	questionMarks   = []opsapi.QuestionMark{opsapi.MarkFixThis, opsapi.MarkWriteAboutThis}
)

type searchRequest struct {
	Filters []opsapi.QuestionFilter `json:"filters"`
	Words   string                  `json:"words"`
	Cursor  string                  `json:"cursor"`
}

// questionList is a POST because the words searched for are in its body: an
// address is logged. It names nobody, so it writes no read row.
func questionList(db *sql.DB) apierr.Endpoint[opsapi.QuestionPage] {
	return apierr.Respond(func(w apierr.Reply[opsapi.QuestionPage], r *http.Request) {
		req := searchRequest{Filters: []opsapi.QuestionFilter{}}
		if !decodeDeclared(w, r, searchFields, msgSearchOtherField, &req) {
			return
		}
		if slices.ContainsFunc(req.Filters, func(f opsapi.QuestionFilter) bool { return !slices.Contains(questionFilters, f) }) {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgBadQuestionFilter, nil)
			return
		}
		if utf8.RuneCountInString(req.Words) > maxSearchRunes {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgSearchTooLong, map[string]string{"words": msgSearchTooLong})
			return
		}
		afterAt, afterID, err := cursorFrom(req.Cursor)
		if err != nil {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgBadCursor, nil)
			return
		}
		tx, ok := dbtx.BeginReadOnly(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		page, err := readQuestionPage(r.Context(), tx, req, afterAt, afterID)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		w.JSON(http.StatusOK, page)
	})
}

func lineColumns(l *opsapi.QuestionLine) []any {
	return []any{&l.ID, &l.Question, &l.AskedAt, &l.Kind, &l.Outcome}
}

func readQuestionPage(ctx context.Context, tx *sql.Tx, req searchRequest, afterAt, afterID any) (opsapi.QuestionPage, error) {
	page := opsapi.QuestionPage{LimitNanoUSD: question.KeyLimit}
	type row struct {
		opsapi.QuestionSummary
		toFix, toWrite bool
	}
	rows, err := queryAll(ctx, tx, func(q *row) []any {
		return append(lineColumns(&q.QuestionLine), &q.PreviousQuestion, &q.toFix, &q.toWrite)
	}, `SELECT id, question, asked_at, COALESCE(kind, ''), outcome, COALESCE(previous_question, ''), fix_this, write_about_this
	      FROM ops_qa_question_list($1, $2, $3, $4, $5)`,
		req.Filters, strings.Fields(req.Words), afterAt, afterID, questionPageSize+1)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return page, err
	}
	page.Items = make([]opsapi.QuestionSummary, 0, len(rows))
	for _, q := range rows {
		q.Marks = []opsapi.QuestionMark{}
		if q.toFix {
			q.Marks = append(q.Marks, opsapi.MarkFixThis)
		}
		if q.toWrite {
			q.Marks = append(q.Marks, opsapi.MarkWriteAboutThis)
		}
		page.Items = append(page.Items, q.QuestionSummary)
	}
	page.Items, page.NextCursor, page.HasMore = pagecursor.Cut(page.Items, questionPageSize,
		func(v opsapi.QuestionSummary) (time.Time, string) { return v.AskedAt, v.ID })
	if err := tx.QueryRowContext(ctx, `SELECT ops_qa_spent()`).Scan(&page.SpentNanoUSD); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return page, fmt.Errorf("read spending: %w", err)
	}
	return page, nil
}

// beginQuestion opens a transaction and reads the question the address names,
// answering 404 or 500 itself when it cannot; the caller rolls back.
func beginQuestion(w http.ResponseWriter, r *http.Request, db *sql.DB, repo string) (*sql.Tx, opsapi.QuestionView, bool) {
	var v opsapi.QuestionView
	id := r.PathValue("questionId")
	if uuid.Validate(id) != nil {
		apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, msgQuestionNotFound, nil)
		return nil, v, false
	}
	tx, ok := dbtx.Begin(w, r, db)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return nil, v, false
	}
	v, err := readQuestion(r.Context(), tx, repo, id)
	if errors.Is(err, sql.ErrNoRows) {
		dbtx.Rollback(tx)
		apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, msgQuestionNotFound, nil)
		return nil, v, false
	}
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		dbtx.Rollback(tx)
		writeInternal(w)
		return nil, v, false
	}
	return tx, v, true
}

func readQuestion(ctx context.Context, tx *sql.Tx, repo, id string) (opsapi.QuestionView, error) {
	var v opsapi.QuestionView
	var sorted, answered opsapi.ModelRun
	var pages string
	if err := tx.QueryRowContext(ctx,
		`SELECT id, question, asked_at, COALESCE(kind, ''), outcome, answer, array_to_string(pages, ' '),
		        COALESCE(pressed_name, ''), COALESCE(failure, ''), source_version,
		        COALESCE(sort_model, ''), sort_cost_nanousd,
		        COALESCE(answer_model, ''), COALESCE(answer_host, ''), answer_cost_nanousd
		   FROM ops_qa_question($1)`, id,
	).Scan(append(lineColumns(&v.QuestionLine), &v.Answer, &pages, &v.PressedName, &v.Failure, &v.SourceVersion,
		&sorted.Model, &sorted.CostNanoUSD, &answered.Model, &answered.Host, &answered.CostNanoUSD)...); err != nil {
		return v, fmt.Errorf("read question: %w", err)
	}
	v.Pages = append([]string{}, strings.Fields(pages)...)
	if sorted.Model != "" {
		v.Sorted = &sorted
	}
	if answered.Model != "" {
		v.Answered = &answered
	}
	var err error
	if v.Run, err = queryAll(ctx, tx, lineColumns,
		`SELECT id, question, asked_at, COALESCE(kind, ''), outcome FROM ops_qa_run($1)`, id); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return v, err
	}
	v.Marks, err = readMarks(ctx, tx, repo, id)
	return v, err
}

func readMarks(ctx context.Context, tx *sql.Tx, repo, id string) ([]opsapi.MarkView, error) {
	type row struct {
		opsapi.MarkView
		number sql.NullInt64
		job    feedback.OpenJob
	}
	rows, err := queryAll(ctx, tx, func(m *row) []any {
		return []any{&m.Mark, &m.Note, &m.MarkedBy, &m.MarkedAt, &m.number,
			&m.job.Status, &m.job.Attempts, &m.job.LastError, &m.job.DeadLetterReason}
	}, `SELECT mark, COALESCE(note, ''), marked_by, marked_at, issue_number,
	           job_status, attempt_count, last_error, dead_letter_reason
	      FROM ops_qa_marks($1)`, id)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, err
	}
	marks := make([]opsapi.MarkView, 0, len(rows))
	for _, m := range rows {
		if m.Mark == opsapi.MarkFixThis {
			issue := feedback.IssueOf(repo, m.number, m.job)
			m.Issue = &issue
		}
		marks = append(marks, m.MarkView)
	}
	return marks, nil
}

// Opening a question records nothing: a row names nobody (ADR-0062).
func questionRead(db *sql.DB, repo string) apierr.Endpoint[opsapi.QuestionView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.QuestionView], r *http.Request) {
		tx, v, ok := beginQuestion(w, r, db, repo)
		if !ok {
			return
		}
		dbtx.Rollback(tx)
		w.JSON(http.StatusOK, v)
	})
}

type markRequest struct {
	Mark opsapi.QuestionMark `json:"mark"`
	On   bool                `json:"on"`
	Note string              `json:"note"`
}

// check answers what is wrong with the request, by field.
func (m markRequest) check() map[string]string {
	switch {
	case !slices.Contains(questionMarks, m.Mark):
		return map[string]string{fieldMark: msgBadMark}
	case m.Note != "" && (m.Mark != opsapi.MarkFixThis || !m.On):
		return map[string]string{fieldNote: msgNoteNotTaken}
	case m.Note == "" && m.Mark == opsapi.MarkFixThis && m.On:
		return map[string]string{fieldNote: msgNoteNeeded}
	case utf8.RuneCountInString(m.Note) > maxNoteRunes:
		return map[string]string{fieldNote: msgNoteTooLong}
	}
	return nil
}

func (m markRequest) details(requestKey string) opsapi.ActDetails {
	if m.On {
		return opsapi.QuestionMarkedDetails{RequestKey: requestKey, Mark: m.Mark}
	}
	return opsapi.QuestionUnmarkedDetails{RequestKey: requestKey, Mark: m.Mark}
}

func questionMarkAct(db *sql.DB) apierr.Endpoint[opsapi.QuestionMarkResult] {
	return apierr.Respond(func(w apierr.Reply[opsapi.QuestionMarkResult], r *http.Request) {
		var req markRequest
		requestKey, ok := requestKeyOf(w, r, fieldMark)
		if !ok || !decodeDeclared(w, r, markFields, msgMarkOtherField, &req) {
			return
		}
		req.Note = strings.TrimSpace(req.Note)
		if wrong := req.check(); wrong != nil {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgChangeCheck, wrong)
			return
		}
		tx, v, ok := beginQuestion(w, r, db, "")
		if !ok {
			return
		}
		defer dbtx.Rollback(tx)
		if err := takeMark(r.Context(), tx, signedIn(r), v.ID, requestKey, req); err != nil {
			writeChangeError(w, err)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		w.JSON(http.StatusOK, opsapi.QuestionMarkResult{Mark: req.Mark, On: req.On})
	})
}

func takeMark(ctx context.Context, tx *sql.Tx, op operator, id, requestKey string, req markRequest) error {
	details := req.details(requestKey)
	replay, err := isReplay(ctx, tx, op, details.Action(), requestKey)
	if err != nil || replay {
		return err
	}
	now := clock.Now(ctx)
	if req.On {
		err = applyChange(ctx, tx, msgAlreadyMarked, `SELECT ops_mark_qa_question($1, $2, NULLIF($3, ''), $4, $5)`, id, req.Mark, req.Note, op.ID, now)
	} else {
		err = applyChange(ctx, tx, msgAlreadyUnmarked, `SELECT ops_unmark_qa_question($1, $2)`, id, req.Mark)
	}
	if err != nil {
		return err
	}
	_, err = recordAct(ctx, tx, op, questionSubject(id), details, nil, now)
	return err
}

type deletionRequest struct {
	Others []string `json:"others"`
}

// questionDeletionAct deletes the question at the address and those chosen from
// its run, with an act for each. Sent again under the same key, it answers what
// the first one did.
func questionDeletionAct(db *sql.DB) apierr.Endpoint[opsapi.QuestionDeletionResult] {
	return apierr.Respond(func(w apierr.Reply[opsapi.QuestionDeletionResult], r *http.Request) {
		var req deletionRequest
		requestKey, ok := requestKeyOf(w, r, "deletion")
		if !ok || !decodeDeclared(w, r, deletionFields, msgDeleteOtherField, &req) {
			return
		}
		var earlier int
		if err := db.QueryRowContext(r.Context(),
			`SELECT count(*) FROM operator_acts WHERE operator_id = $1 AND action = $2 AND details->>'requestKey' = $3`,
			signedIn(r).ID, opsapi.ActQuestionDeleted, requestKey).Scan(&earlier); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if earlier > 0 {
			w.JSON(http.StatusOK, opsapi.QuestionDeletionResult{Deleted: earlier})
			return
		}
		tx, v, ok := beginQuestion(w, r, db, "")
		if !ok {
			return
		}
		defer dbtx.Rollback(tx)
		ids, ok := chosenFrom(v, req.Others)
		if !ok {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgDeleteOutsideTheRun, nil)
			return
		}
		deleted, err := deleteQuestions(r.Context(), tx, signedIn(r), requestKey, ids)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		w.JSON(http.StatusOK, opsapi.QuestionDeletionResult{Deleted: deleted})
	})
}

// chosenFrom is the question and the others chosen from its run, and false when
// one of them is not in it.
func chosenFrom(v opsapi.QuestionView, others []string) ([]string, bool) {
	ids := []string{v.ID}
	for _, id := range others {
		if !slices.ContainsFunc(v.Run, func(l opsapi.QuestionLine) bool { return l.ID == id }) {
			return nil, false
		}
		if !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	return ids, true
}

func deleteQuestions(ctx context.Context, tx *sql.Tx, op operator, requestKey string, ids []string) (int, error) {
	deleted := 0
	for _, id := range ids {
		var isGone bool
		if err := tx.QueryRowContext(ctx, `SELECT ops_delete_qa_question($1)`, id).Scan(&isGone); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			return 0, fmt.Errorf("delete question: %w", err)
		}
		if !isGone {
			// coverage:ignore reason: another deletion took it between this request's read and its delete
			continue
		}
		if _, err := recordAct(ctx, tx, op, questionSubject(id), opsapi.QuestionDeletedDetails{RequestKey: requestKey}, nil, clock.Now(ctx)); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			return 0, err
		}
		deleted++
	}
	return deleted, nil
}
