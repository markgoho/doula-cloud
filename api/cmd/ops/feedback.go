package main

import (
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/feedback"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/pagecursor"
)

const feedbackPageSize = 50

const (
	msgFeedbackNotFound = "There is no piece of Feedback at this address. It may have been erased, or destroyed 24 months after it was sent."
	msgBadIssueFilter   = "The list can be narrowed only to Feedback whose issue did not open."
)

// It shows nobody's name, so it writes no read row.
func feedbackList(db *sql.DB, repo string) apierr.Endpoint[opsapi.FeedbackPage] {
	return apierr.Respond(func(w apierr.Reply[opsapi.FeedbackPage], r *http.Request) {
		filter := r.URL.Query().Get("issue")
		if filter != "" && filter != "unopened" {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgBadIssueFilter, nil)
			return
		}
		afterAt, afterID, ok := listCursor(w, r)
		if !ok {
			return
		}
		page, err := readFeedbackPage(r, db, repo, filter == "unopened", afterAt, afterID)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		w.JSON(http.StatusOK, page)
	})
}

func readFeedbackPage(r *http.Request, db *sql.DB, repo string, unopened bool, afterAt, afterID any) (opsapi.FeedbackPage, error) {
	rows, err := db.QueryContext(r.Context(),
		`SELECT id, kind, route_id, sent_at, issue_number, job_status, attempt_count, last_error, dead_letter_reason
		   FROM ops_feedback_list($1, $2, $3, $4)`, unopened, afterAt, afterID, feedbackPageSize+1)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.FeedbackPage{}, fmt.Errorf("read feedback list: %w", err)
	}
	defer func() { _ = rows.Close() }()
	page := opsapi.FeedbackPage{Items: []opsapi.FeedbackSummary{}}
	for rows.Next() {
		var s opsapi.FeedbackSummary
		var number sql.NullInt64
		var job feedback.OpenJob
		if err := rows.Scan(&s.ID, &s.Kind, &s.RouteID, &s.SentAt, &number,
			&job.Status, &job.Attempts, &job.LastError, &job.DeadLetterReason); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return opsapi.FeedbackPage{}, fmt.Errorf("scan feedback: %w", err)
		}
		s.Issue = feedback.IssueOf(repo, number, job)
		page.Items = append(page.Items, s)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.FeedbackPage{}, fmt.Errorf("read feedback list: %w", err)
	}
	page.Items, page.NextCursor, page.HasMore = pagecursor.Cut(page.Items, feedbackPageSize, func(v opsapi.FeedbackSummary) (time.Time, string) { return v.SentAt, v.ID })
	return page, nil
}

// The read row is written in the same transaction, so a piece is never shown without its record, and never holds the content.
func feedbackRead(db *sql.DB, repo string) apierr.Endpoint[opsapi.FeedbackPiece] {
	return apierr.Respond(func(w apierr.Reply[opsapi.FeedbackPiece], r *http.Request) {
		id := r.PathValue("feedbackId")
		if uuid.Validate(id) != nil {
			apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, msgFeedbackNotFound, nil)
			return
		}
		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		piece, err := readFeedbackPiece(r, tx, repo, id)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, msgFeedbackNotFound, nil)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !recordRead(w, r, tx, feedbackSubject(piece.ID), opsapi.FeedbackReadDetails{}) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		w.JSON(http.StatusOK, piece)
	})
}

func readFeedbackPiece(r *http.Request, tx *sql.Tx, repo, id string) (opsapi.FeedbackPiece, error) {
	var p opsapi.FeedbackPiece
	var roles, name, email, practice, practiceID sql.NullString
	var portal bool
	var number sql.NullInt64
	var job feedback.OpenJob
	err := tx.QueryRowContext(r.Context(),
		`SELECT id, kind, text, page_url, route_id, app_build, screen_width, browser, sent_at, roles, from_portal,
		        issue_number, sender_name, sender_email, practice_name, practice_id, job_status, attempt_count, last_error, dead_letter_reason
		   FROM ops_feedback_piece($1)`, id,
	).Scan(&p.ID, &p.Kind, &p.Text, &p.PageURL, &p.RouteID, &p.AppBuild, &p.ScreenWidth, &p.Browser, &p.SentAt,
		&roles, &portal, &number, &name, &email, &practice, &practiceID,
		&job.Status, &job.Attempts, &job.LastError, &job.DeadLetterReason)
	if err != nil {
		return p, fmt.Errorf("read feedback piece: %w", err)
	}
	p.Role = feedback.RoleText(portal, roles)
	p.PracticeID, p.PracticeName = practiceID.String, practice.String
	p.Sender = opsapi.FeedbackSender{Kind: opsapi.SenderStaff, Name: name.String, Email: email.String}
	if portal {
		p.Sender.Kind = opsapi.SenderClient
	}
	p.Issue = feedback.IssueOf(repo, number, job)
	return p, nil
}
