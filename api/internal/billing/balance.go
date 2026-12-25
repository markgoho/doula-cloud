package billing

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/legal"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/staffauth"
)

// pageSize is the fixed number of credit_ledger rows returned per page,
// matching message.pageSize's reasoning.
const pageSize = 30

// LedgerEntry is one row of a Practice's credit_ledger: where credits came
// from (or went to), the signed quantity, and when it happened.
type LedgerEntry struct {
	ID        string    `json:"-"`
	Origin    string    `json:"origin"`
	Quantity  int       `json:"quantity"`
	CreatedAt time.Time `json:"createdAt"`
	// EngagementID and ClientName say whose care a consumed Credit went to
	// (#3651). Both are absent together: a Credit that was not spent on an
	// Engagement, an Engagement the reader's RLS does not reach, and a
	// Client who has been erased.
	EngagementID string `json:"engagementId,omitempty"`
	ClientName   string `json:"clientName,omitempty"`
}

// LedgerPage is the cursor-pagination envelope from docs/api-design.md
// section 4, nested under BalanceResponse.Ledger -- the response can't
// literally be PaginatedResponse[T] at the top level because it also
// carries Balance, so the envelope moves down one level instead of being
// flattened into a shape docs/api-design.md doesn't define.
type LedgerPage struct {
	Items      []LedgerEntry `json:"items"`
	NextCursor *string       `json:"nextCursor,omitempty"`
	HasMore    bool          `json:"hasMore"`
}

// Dispute is a bank's dispute of one of the Practice's Credit purchases.
type Dispute struct {
	OpenedAt    time.Time    `json:"openedAt"`
	ClosedAt    *time.Time   `json:"closedAt,omitempty"`
	State       DisputeState `json:"state"`
	AmountCents int64        `json:"amountCents"`
}

// disputes lists a Practice's disputes, the newest first. There are few
// enough that they are not paged.
func disputes(ctx context.Context, tx *sql.Tx, practiceID string) ([]Dispute, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT opened_at, closed_at, state, amount_cents FROM credit_disputes
		  WHERE practice_id = $1 ORDER BY opened_at DESC, id DESC`, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("billing: list disputes: %w", err)
	}
	defer func() { _ = rows.Close() }()
	list := []Dispute{}
	for rows.Next() {
		var d Dispute
		if err := rows.Scan(&d.OpenedAt, &d.ClosedAt, &d.State, &d.AmountCents); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("billing: scan dispute: %w", err)
		}
		list = append(list, d)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("billing: iterate disputes: %w", err)
	}
	return list, nil
}

// BalanceResponse is the body of GetBalanceHandler's response: a Practice's
// current derived balance plus one page of the ledger rows that produced
// it, most recent first, the price checkout charges for a Credit today,
// and, while a change to it has been announced and has not started, the
// new price and its date (#1834). Both prices come from the version of
// the Terms in force, the same reading checkout makes, so the screen and
// the charge cannot disagree, and neither needs Stripe to answer.
type BalanceResponse struct {
	Balance     int                `json:"balance"`
	Ledger      LedgerPage         `json:"ledger"`
	Disputes    []Dispute          `json:"disputes"`
	Price       CreditPrice        `json:"price"`
	ComingPrice *ComingCreditPrice `json:"comingPrice,omitempty"`
}

// Balance returns a Practice's current billing credit balance, derived by
// summing its credit_ledger rows -- the balance is never stored, per
// 00015_credit_ledger.sql. Exported so other packages and the BFF can look
// up a Practice's balance without duplicating the query.
func Balance(ctx context.Context, tx *sql.Tx, practiceID string) (int, error) {
	var balance int
	err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(SUM(quantity), 0) FROM credit_ledger WHERE practice_id = $1`,
		practiceID,
	).Scan(&balance)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, fmt.Errorf("billing: sum credit_ledger: %w", err)
	}
	return balance, nil
}

// ledgerHistory lists one page of a Practice's credit_ledger rows, most
// recent first, cursor-paginated -- (created_at, id) DESC is the ordering
// 00015_credit_ledger.sql's own comment chose in advance so this could
// adopt cursors without changing row order underneath existing callers.
func ledgerHistory(ctx context.Context, tx *sql.Tx, practiceID string, after *pagecursor.Cursor) ([]LedgerEntry, error) {
	query := `SELECT l.id, l.origin, l.quantity, l.created_at,
	            CASE WHEN c.id IS NOT NULL THEN e.id::text END, c.given_name, c.preferred_name, c.family_name
	          FROM credit_ledger l
	          LEFT JOIN engagements e ON e.id = l.consumed_engagement_id
	          LEFT JOIN clients c ON c.id = e.client_id AND c.standing IN ('live', 'merged')
	          WHERE l.practice_id = $1`
	args := []any{practiceID}
	if after != nil {
		query += ` AND (l.created_at, l.id) < ($2, $3) ORDER BY l.created_at DESC, l.id DESC LIMIT $4`
		args = append(args, after.At, after.ID, pageSize+1)
	} else {
		query += ` ORDER BY l.created_at DESC, l.id DESC LIMIT $2`
		args = append(args, pageSize+1)
	}

	rows, err := tx.QueryContext(ctx, query, args...)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return nil, fmt.Errorf("billing: list credit_ledger: %w", err)
	}
	defer func() { _ = rows.Close() }()

	entries := []LedgerEntry{}
	for rows.Next() {
		var e LedgerEntry
		var engagementID, given, preferred, family sql.NullString
		if err := rows.Scan(&e.ID, &e.Origin, &e.Quantity, &e.CreatedAt, &engagementID, &given, &preferred, &family); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("billing: scan credit_ledger row: %w", err)
		}
		if engagementID.Valid {
			e.EngagementID = engagementID.String
			e.ClientName = personname.Full(given.String, preferred.String, family.String)
		}
		entries = append(entries, e)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("billing: iterate credit_ledger rows: %w", err)
	}
	return entries, nil
}

// GetBalanceHandler reads a Practice's billing credit balance and ledger
// history, plus the price of a Credit under terms. Owner and Admin only
// (ADR-0008's read table) -- a Doula never reaches it, enforced by the
// "owner","admin" role declaration on this route's GatedRouter mount in
// main.go, not inside this handler. Must be mounted behind
// staffauth.Middleware.
//
// terms is the version history the price is read from: legal.Terms in
// production, a fixture in a test.
func GetBalanceHandler(terms legal.Document) apierr.Endpoint[BalanceResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[BalanceResponse], r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		var balance int
		page, ok := pagecursor.Fetch(w, r, "This page of the list can't be found. Load the list again.", pageSize,
			func(after *pagecursor.Cursor) ([]LedgerEntry, error) {
				var err error
				if balance, err = Balance(ctx, c.Tx, c.PracticeID); err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					return nil, err
				}
				return ledgerHistory(ctx, c.Tx, c.PracticeID, after)
			},
			func(v LedgerEntry) (time.Time, string) { return v.CreatedAt, v.ID })
		if !ok {
			return
		}
		ledger := LedgerPage{Items: page.Items, HasMore: page.HasMore, NextCursor: page.Next}

		pricing, ok := requireCreditPrice(w, r, c.Tx, terms)
		if !ok {
			return
		}

		disputed, err := disputes(ctx, c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		w.JSON(http.StatusOK, BalanceResponse{Balance: balance, Ledger: ledger, Disputes: disputed, Price: pricing.today, ComingPrice: pricing.coming})
	})
}
