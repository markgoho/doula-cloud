package main

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/pagecursor"
)

const practicePageSize = 50

// standingActive is practice_standing's 'active': a Practice nobody has
// asked to delete.
const standingActive = "active"

const msgBadCursor = "This page of the list cannot be found. Start from the first page."

func listCursor(w http.ResponseWriter, r *http.Request) (afterAt, afterID any, ok bool) {
	afterAt, afterID, err := cursorFrom(r.URL.Query().Get("cursor"))
	if err != nil {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgBadCursor, nil)
		return nil, nil, false
	}
	return afterAt, afterID, true
}

func cursorFrom(raw string) (afterAt, afterID any, err error) {
	if raw == "" {
		return nil, nil, nil
	}
	c, err := pagecursor.Decode(raw)
	if err == nil {
		_, err = uuid.Parse(c.ID)
	}
	if err != nil {
		return nil, nil, fmt.Errorf("read cursor: %w", err)
	}
	return c.At, c.ID, nil
}

func scanPractice(rows *sql.Rows) (opsapi.PracticeRow, error) {
	var p opsapi.PracticeRow
	var owners []byte
	var requirements []byte
	var grantCredits sql.NullInt64
	var grantBy sql.NullString
	var grantAt sql.NullTime
	var standing string
	var requestedAt, finalizesAt, deletedAt sql.NullTime
	err := rows.Scan(&p.ID, &p.Name, &p.SignedUpAt, &owners, &p.StaffCount,
		&p.StripeConnect.Connected, &p.StripeConnect.CardPayments, &p.StripeConnect.Payouts,
		&requirements, &p.StripeConnect.UpdatedAt,
		&p.CreditsHeld, &p.EngagementsStarted, &grantCredits, &grantBy, &grantAt,
		&standing, &requestedAt, &finalizesAt, &deletedAt, &p.OpenFeedback, &p.ForTesting)
	if err != nil {
		// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
		return p, fmt.Errorf("scan practice: %w", err)
	}
	_ = json.Unmarshal(owners, &p.Owners)
	_ = json.Unmarshal(requirements, &p.StripeConnect.RequirementsDue)
	if grantCredits.Valid {
		p.FoundingGrant = &opsapi.PracticeGrant{Credits: int(grantCredits.Int64), GivenAt: grantAt.Time}
		if grantBy.Valid {
			p.FoundingGrant.GivenBy = &grantBy.String
		}
	}
	if standing != standingActive {
		p.Deletion = &opsapi.PracticeDeletion{
			Standing:    opsapi.DeletionStanding(standing),
			RequestedAt: requestedAt.Time,
			FinalizesAt: finalizesAt.Time,
		}
		if deletedAt.Valid {
			p.Deletion.DeletedAt = &deletedAt.Time
		}
	}
	return p, nil
}

// Owners' contacts are shown, so the page is recorded as an owner_contact_read row in the same transaction.
func practiceList(db *sql.DB, deleted bool) apierr.Endpoint[opsapi.PracticePage] {
	list := opsapi.ContactListPractices
	if deleted {
		list = opsapi.ContactListDeleted
	}
	return apierr.Respond(func(w apierr.Reply[opsapi.PracticePage], r *http.Request) {
		afterAt, afterID, ok := listCursor(w, r)
		if !ok {
			return
		}

		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		page, err := readPracticePage(r.Context(), tx, deleted, afterAt, afterID)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}

		read := opsapi.OwnerContactReadDetails{List: list, PracticeIDs: []string{}}
		for _, p := range page.Items {
			read.PracticeIDs = append(read.PracticeIDs, p.ID)
		}
		if !recordRead(w, r, tx, nil, read) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		w.JSON(http.StatusOK, page)
	})
}

func readPracticePage(ctx context.Context, tx *sql.Tx, deleted bool, afterAt, afterID any) (opsapi.PracticePage, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT id, name, signed_up_at, owners, staff_count, connected, card_payments_status, payouts_status,
		        requirements_due, connect_updated_at, credits_held, engagements_started, grant_credits, grant_given_by,
		        grant_given_at, standing, deletion_requested_at, deletion_finalize_at, deleted_at, open_feedback,
		        for_testing
		   FROM ops_practice_list($1, $2, $3, $4, $5)`, deleted, clock.Now(ctx), afterAt, afterID, practicePageSize+1)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.PracticePage{}, fmt.Errorf("read practice list: %w", err)
	}
	defer func() { _ = rows.Close() }()
	page := opsapi.PracticePage{Items: []opsapi.PracticeRow{}}
	for rows.Next() {
		p, err := scanPractice(rows)
		if err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return opsapi.PracticePage{}, err
		}
		page.Items = append(page.Items, p)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.PracticePage{}, fmt.Errorf("read practice list: %w", err)
	}
	page.Items, page.NextCursor, page.HasMore = pagecursor.Cut(page.Items, practicePageSize, func(v opsapi.PracticeRow) (time.Time, string) { return v.SignedUpAt, v.ID })
	return page, nil
}
