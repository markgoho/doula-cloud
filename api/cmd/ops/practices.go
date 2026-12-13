package main

import (
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/pagecursor"
)

const practicePageSize = 50

// standingActive is practice_standing's 'active': a Practice nobody has
// asked to delete.
const standingActive = "active"

const msgBadCursor = "This page of the list cannot be found. Start from the first page."

type practiceOwner struct {
	Name  string `json:"name"`
	Email string `json:"email"`
}

type practiceConnect struct {
	Connected       bool       `json:"connected"`
	CardPayments    string     `json:"cardPayments"`
	Payouts         string     `json:"payouts"`
	RequirementsDue []string   `json:"requirementsDue"`
	UpdatedAt       *time.Time `json:"updatedAt"`
}

// A grant given before ops has no giver: the column that named one is gone.
type practiceGrant struct {
	Credits int        `json:"credits"`
	GivenBy *string    `json:"givenBy"`
	GivenAt *time.Time `json:"givenAt"`
}

// Standing is the Practice's deletion standing as ops_practice_list reads
// it at the request's instant (00172's practice_standing_at): pending_deletion,
// finalize_overdue or deleted. An active Practice has no deletion at all.
type practiceDeletion struct {
	Standing    string     `json:"standing"`
	RequestedAt *time.Time `json:"requestedAt"`
	FinalizesAt *time.Time `json:"finalizesAt"`
	DeletedAt   *time.Time `json:"deletedAt"`
}

// Source is always null until #1393 records one.
type practiceRow struct {
	ID                 string            `json:"id"`
	Name               string            `json:"name"`
	SignedUpAt         time.Time         `json:"signedUpAt"`
	Owners             []practiceOwner   `json:"owners"`
	StaffCount         int               `json:"staffCount"`
	StripeConnect      practiceConnect   `json:"stripeConnect"`
	CreditsHeld        int               `json:"creditsHeld"`
	EngagementsStarted int               `json:"engagementsStarted"`
	FoundingGrant      *practiceGrant    `json:"foundingGrant"`
	Deletion           *practiceDeletion `json:"deletion"`
	Source             *string           `json:"source"`
	OpenFeedback       int               `json:"openFeedback"`
	ForTesting         bool              `json:"forTesting"`
}

type practicePage struct {
	Items      []practiceRow `json:"items"`
	NextCursor *string       `json:"nextCursor,omitempty"`
	HasMore    bool          `json:"hasMore"`
}

type ownerContactRead struct {
	List        string   `json:"list"`
	PracticeIDs []string `json:"practiceIds"`
}

func listCursor(w http.ResponseWriter, r *http.Request) (afterAt, afterID any, ok bool) {
	raw := r.URL.Query().Get("cursor")
	if raw == "" {
		return nil, nil, true
	}
	c, err := pagecursor.Decode(raw)
	if err == nil {
		_, err = uuid.Parse(c.ID)
	}
	if err != nil {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgBadCursor, nil)
		return nil, nil, false
	}
	return c.At, c.ID, true
}

func scanPractice(rows *sql.Rows) (practiceRow, error) {
	var p practiceRow
	var owners []byte
	var requirements []byte
	var grantCredits sql.NullInt64
	var grantBy sql.NullString
	var grantAt sql.NullTime
	var d practiceDeletion
	err := rows.Scan(&p.ID, &p.Name, &p.SignedUpAt, &owners, &p.StaffCount,
		&p.StripeConnect.Connected, &p.StripeConnect.CardPayments, &p.StripeConnect.Payouts,
		&requirements, &p.StripeConnect.UpdatedAt,
		&p.CreditsHeld, &p.EngagementsStarted, &grantCredits, &grantBy, &grantAt,
		&d.Standing, &d.RequestedAt, &d.FinalizesAt, &d.DeletedAt, &p.OpenFeedback, &p.ForTesting)
	if err != nil {
		// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
		return p, fmt.Errorf("scan practice: %w", err)
	}
	_ = json.Unmarshal(owners, &p.Owners)
	_ = json.Unmarshal(requirements, &p.StripeConnect.RequirementsDue)
	if grantCredits.Valid {
		p.FoundingGrant = &practiceGrant{Credits: int(grantCredits.Int64), GivenAt: &grantAt.Time}
		if grantBy.Valid {
			p.FoundingGrant.GivenBy = &grantBy.String
		}
	}
	if d.Standing != standingActive {
		p.Deletion = &d
	}
	return p, nil
}

// Owners' contacts are shown, so the page is recorded as an owner_contact_read row in the same transaction.
func practiceList(db *sql.DB, deleted bool) http.HandlerFunc {
	list := "practices"
	if deleted {
		list = "deleted"
	}
	return func(w http.ResponseWriter, r *http.Request) {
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

		page, err := readPracticePage(r, tx, deleted, afterAt, afterID)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}

		read := ownerContactRead{List: list, PracticeIDs: []string{}}
		for _, p := range page.Items {
			read.PracticeIDs = append(read.PracticeIDs, p.ID)
		}
		if !recordRead(w, r, tx, actOwnerContactRead, nil, read) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		apierr.WriteJSON(w, http.StatusOK, page)
	}
}

func readPracticePage(r *http.Request, tx *sql.Tx, deleted bool, afterAt, afterID any) (practicePage, error) {
	rows, err := tx.QueryContext(r.Context(),
		`SELECT id, name, signed_up_at, owners, staff_count, connected, card_payments_status, payouts_status,
		        requirements_due, connect_updated_at, credits_held, engagements_started, grant_credits, grant_given_by,
		        grant_given_at, standing, deletion_requested_at, deletion_finalize_at, deleted_at, open_feedback,
		        for_testing
		   FROM ops_practice_list($1, $2, $3, $4, $5)`, deleted, clock.Now(r.Context()), afterAt, afterID, practicePageSize+1)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return practicePage{}, fmt.Errorf("read practice list: %w", err)
	}
	defer func() { _ = rows.Close() }()
	page := practicePage{Items: []practiceRow{}}
	for rows.Next() {
		p, err := scanPractice(rows)
		if err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return practicePage{}, err
		}
		page.Items = append(page.Items, p)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return practicePage{}, fmt.Errorf("read practice list: %w", err)
	}
	page.Items, page.NextCursor, page.HasMore = pagecursor.Cut(page.Items, practicePageSize, func(v practiceRow) (time.Time, string) { return v.SignedUpAt, v.ID })
	return page, nil
}
