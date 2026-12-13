package main

import (
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/pagecursor"
)

// Two years, not three: APL 1315(1-b) escheats at three, and the due-diligence mailing has to reach the Owner first.
const dormancyNoticeYears = 2

type dormantPractice struct {
	ID            string     `json:"id"`
	Name          string     `json:"name"`
	SignedUpAt    time.Time  `json:"signedUpAt"`
	Balance       int        `json:"balance"`
	LastContactAt *time.Time `json:"lastContactAt"`
	ForTesting    bool       `json:"forTesting"`
}

type dormantPage struct {
	Items      []dormantPractice `json:"items"`
	NextCursor *string           `json:"nextCursor,omitempty"`
	HasMore    bool              `json:"hasMore"`
}

// A Practice nobody has ever seen counts. It shows nobody's contact, so it writes no read row.
func dormantList(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		afterAt, afterID, ok := listCursor(w, r)
		if !ok {
			return
		}
		notSeenSince := businessToday(clock.Now(r.Context())).AddDate(-dormancyNoticeYears, 0, 0)

		tx, ok := dbtx.BeginReadOnly(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		page, err := readDormantPage(r, tx, notSeenSince, afterAt, afterID)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, page)
	}
}

func readDormantPage(r *http.Request, tx *sql.Tx, notSeenSince time.Time, afterAt, afterID any) (dormantPage, error) {
	rows, err := tx.QueryContext(r.Context(),
		`SELECT id, name, signed_up_at, balance, last_contact_at, for_testing FROM ops_dormant_practices($1, $2, $3, $4)`,
		notSeenSince, afterAt, afterID, practicePageSize+1)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return dormantPage{}, fmt.Errorf("read dormant practices: %w", err)
	}
	defer func() { _ = rows.Close() }()
	page := dormantPage{Items: []dormantPractice{}}
	for rows.Next() {
		var p dormantPractice
		if err := rows.Scan(&p.ID, &p.Name, &p.SignedUpAt, &p.Balance, &p.LastContactAt, &p.ForTesting); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return dormantPage{}, fmt.Errorf("scan dormant practice: %w", err)
		}
		page.Items = append(page.Items, p)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return dormantPage{}, fmt.Errorf("read dormant practices: %w", err)
	}
	page.Items, page.NextCursor, page.HasMore = pagecursor.Cut(page.Items, practicePageSize, func(v dormantPractice) (time.Time, string) { return v.SignedUpAt, v.ID })
	return page, nil
}
