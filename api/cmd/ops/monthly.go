package main

import (
	"context"
	"database/sql"
	"doula-cloud/api/internal/practicetimezone"
	"fmt"
	"net/http"
	"time"

	// The image carries no zoneinfo, and the read's months are New York's.
	_ "time/tzdata"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
)

const monthLayout = "2006-01"

const msgMonthNotClosed = "Choose a month that has ended, written as YYYY-MM."

func monthOf(t time.Time) time.Time {
	year, month, _ := practicetimezone.DayOf(t, businessZone).Time().Date()
	return time.Date(year, month, 1, 0, 0, 0, 0, businessZone)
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

func monthlyCredits(db *sql.DB) apierr.Endpoint[opsapi.MonthlyCreditsRead] {
	return apierr.Respond(func(w apierr.Reply[opsapi.MonthlyCreditsRead], r *http.Request) {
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
		w.JSON(http.StatusOK, read)
	})
}

func readMonthlyCredits(r *http.Request, tx *sql.Tx, month, lastClosed time.Time) (opsapi.MonthlyCreditsRead, error) {
	read := opsapi.MonthlyCreditsRead{Month: month.Format(monthLayout), Practices: []opsapi.PracticeMonth{}}

	months, err := closedMonths(r.Context(), tx, lastClosed)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return read, err
	}
	read.Months = months

	rows, err := tx.QueryContext(r.Context(),
		`SELECT id, name, credits_bought, credits_spent, bought_before, for_testing,
		        utm_source, utm_medium, utm_campaign, utm_content FROM ops_monthly_credits($1, $2)`,
		month, month.AddDate(0, 1, 0))
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return read, fmt.Errorf("read monthly credits: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var p opsapi.PracticeMonth
		if err := rows.Scan(&p.ID, &p.Name, &p.CreditsBought, &p.CreditsSpent, &p.BoughtBefore, &p.ForTesting,
			&p.UTMSource, &p.UTMMedium, &p.UTMCampaign, &p.UTMContent); err != nil {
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
