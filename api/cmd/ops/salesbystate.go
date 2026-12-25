package main

import (
	"database/sql"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/practicetimezone"
)

// The state DoulaCloud is registered in (#388).
const registeredState = "NY"

// Three quarters of 200 sales or $100,000 in a year, the lowest line a state commonly draws: time to
// read that state's own rule before the line, not after it.
const (
	nearSales       = 150
	nearAmountCents = 75_000_00
)

func nearTaxLine(sales int, amountCents int64) bool {
	return sales >= nearSales || amountCents >= nearAmountCents
}

func salesByState(db *sql.DB) apierr.Endpoint[opsapi.SalesByStateRead] {
	return apierr.Respond(func(w apierr.Reply[opsapi.SalesByStateRead], r *http.Request) {
		tx, ok := dbtx.BeginReadOnly(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		year := practicetimezone.DayOf(clock.Now(r.Context()), businessZone).Time().Year()
		yearStart := time.Date(year, time.January, 1, 0, 0, 0, 0, businessZone)
		rows, err := tx.QueryContext(r.Context(),
			`SELECT state, sales, amount_cents, last_year_sales, last_year_amount_cents FROM ops_sales_by_state($1, $2, $3)`,
			yearStart.AddDate(-1, 0, 0), yearStart, yearStart.AddDate(1, 0, 0))
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		defer func() { _ = rows.Close() }()
		read := opsapi.SalesByStateRead{Year: year, States: []opsapi.StateSales{}}
		for rows.Next() {
			var s opsapi.StateSales
			if err := rows.Scan(&s.State, &s.Sales, &s.AmountCents, &s.LastYearSales, &s.LastYearAmountCents); err != nil {
				// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
				writeInternal(w)
				return
			}
			s.Registered = s.State != nil && *s.State == registeredState
			s.NearTaxLine = s.State != nil && !s.Registered &&
				(nearTaxLine(s.Sales, s.AmountCents) || nearTaxLine(s.LastYearSales, s.LastYearAmountCents))
			read.States = append(read.States, s)
		}
		if err := rows.Err(); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		w.JSON(http.StatusOK, read)
	})
}
