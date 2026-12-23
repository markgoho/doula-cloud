package main

import (
	"database/sql"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
)

func openDisputes(db *sql.DB) apierr.Endpoint[opsapi.OpenDisputeList] {
	return apierr.Respond(func(w apierr.Reply[opsapi.OpenDisputeList], r *http.Request) {
		tx, ok := dbtx.BeginReadOnly(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		rows, err := tx.QueryContext(r.Context(),
			`SELECT practice_id, practice_name, amount_cents, opened_at, for_testing FROM ops_open_disputes()`)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		defer func() { _ = rows.Close() }()
		list := opsapi.OpenDisputeList{Items: []opsapi.OpenDispute{}}
		for rows.Next() {
			var d opsapi.OpenDispute
			if err := rows.Scan(&d.PracticeID, &d.PracticeName, &d.AmountCents, &d.OpenedAt, &d.ForTesting); err != nil {
				// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
				writeInternal(w)
				return
			}
			list.Items = append(list.Items, d)
		}
		if err := rows.Err(); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		w.JSON(http.StatusOK, list)
	})
}
