package main

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"time"

	// The image carries no zoneinfo, and the read's months are New York's.
	_ "time/tzdata"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
)

const monthLayout = "2006-01"

const msgMonthNotClosed = "Choose a month that has ended, written as YYYY-MM."

type practiceMonth struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	CreditsBought int    `json:"creditsBought"`
	CreditsSpent  int    `json:"creditsSpent"`
	BoughtBefore  bool   `json:"boughtBefore"`
	ForTesting    bool   `json:"forTesting"`
}

type monthTotals struct {
	CreditsBought        int `json:"creditsBought"`
	CreditsSpent         int `json:"creditsSpent"`
	PracticesBoughtAgain int `json:"practicesBoughtAgain"`
}

type monthlyCreditsRead struct {
	Month     string          `json:"month"`
	Months    []string        `json:"months"`
	Practices []practiceMonth `json:"practices"`
	Totals    monthTotals     `json:"totals"`
}

func monthOf(t time.Time) time.Time {
	t = t.In(businessZone)
	return time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, businessZone)
}

// The month asked for, or the last one that has ended; the current month is refused: no figure for it is shown anywhere.
func closedMonth(w http.ResponseWriter, r *http.Request) (month, lastClosed time.Time, ok bool) {
	lastClosed = monthOf(clock.Now(r.Context())).AddDate(0, -1, 0)
	month = lastClosed
	if raw := r.URL.Query().Get("month"); raw != "" {
		parsed, err := time.ParseInLocation(monthLayout, raw, businessZone)
		if err != nil || parsed.After(lastClosed) {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgMonthNotClosed, map[string]string{"month": msgMonthNotClosed})
			return month, lastClosed, false
		}
		month = parsed
	}
	return month, lastClosed, true
}

// The months that have ended, newest first, back to the one the first Practice signed up in.
func closedMonths(ctx context.Context, tx *sql.Tx, lastClosed time.Time) ([]string, error) {
	var firstSignup sql.NullTime
	if err := tx.QueryRowContext(ctx, `SELECT ops_first_signup_at()`).Scan(&firstSignup); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, fmt.Errorf("read first signup: %w", err)
	}
	oldest := lastClosed
	if firstSignup.Valid && monthOf(firstSignup.Time).Before(lastClosed) {
		oldest = monthOf(firstSignup.Time)
	}
	var months []string
	for m := lastClosed; !m.Before(oldest); m = m.AddDate(0, -1, 0) {
		months = append(months, m.Format(monthLayout))
	}
	return months, nil
}

func monthlyCredits(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		month, lastClosed, ok := closedMonth(w, r)
		if !ok {
			return
		}

		tx, ok := dbtx.BeginReadOnly(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		read, err := readMonthlyCredits(r, tx, month, lastClosed)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, read)
	}
}

func readMonthlyCredits(r *http.Request, tx *sql.Tx, month, lastClosed time.Time) (monthlyCreditsRead, error) {
	read := monthlyCreditsRead{Month: month.Format(monthLayout), Practices: []practiceMonth{}}

	months, err := closedMonths(r.Context(), tx, lastClosed)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return read, err
	}
	read.Months = months

	rows, err := tx.QueryContext(r.Context(),
		`SELECT id, name, credits_bought, credits_spent, bought_before, for_testing FROM ops_monthly_credits($1, $2)`,
		month, month.AddDate(0, 1, 0))
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return read, fmt.Errorf("read monthly credits: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var p practiceMonth
		if err := rows.Scan(&p.ID, &p.Name, &p.CreditsBought, &p.CreditsSpent, &p.BoughtBefore, &p.ForTesting); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return read, fmt.Errorf("scan monthly credits: %w", err)
		}
		read.Practices = append(read.Practices, p)
		if p.ForTesting {
			continue
		}
		read.Totals.CreditsBought += p.CreditsBought
		read.Totals.CreditsSpent += p.CreditsSpent
		if p.BoughtBefore && p.CreditsBought > 0 {
			read.Totals.PracticesBoughtAgain++
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return read, fmt.Errorf("read monthly credits: %w", err)
	}
	return read, nil
}
