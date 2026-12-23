package main

import (
	"database/sql"
	"log"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/opsapi"
)

const (
	// Six missed ticks of the five-minute drain.
	dueTooLong = 30 * time.Minute
	// Longer than the nine hours each night the alert policies are off, so a
	// row that failed at night is still reported when they come back on.
	failedRowReportedFor = 12 * time.Hour
)

// The alert policies in terraform/monitoring.tf match these lines.
const (
	logRetriesExhausted = "doula-ops: check: signal=outbox_retries_exhausted outbox=%s rows=%d"
	logOverdue          = "doula-ops: check: signal=outbox_overdue outbox=%s due_since=%s"
)

type failedOutbox struct {
	name string
	rows int
}

// check is Cloud Scheduler's, not an operator's (ADR-0062): it logs one line
// for each outbox with a failing signal, and one line for the run.
func check(db *sql.DB, guard *internalauth.Guard) apierr.Endpoint[opsapi.CheckResult] {
	return apierr.Respond(func(w apierr.Reply[opsapi.CheckResult], r *http.Request) {
		if !guard.Require(w, r) {
			return
		}
		ctx, now := r.Context(), clock.Now(r.Context())
		tx, ok := dbtx.BeginReadOnly(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		failed, err := queryAll(ctx, tx, func(f *failedOutbox) []any { return []any{&f.name, &f.rows} },
			`SELECT outbox, dead_lettered FROM ops_outbox_retries_exhausted($1)`, now.Add(-failedRowReportedFor))
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		overdue, err := queryAll(ctx, tx, func(o *opsapi.OutboxView) []any { return []any{&o.Name, &o.OldestDueAt} },
			`SELECT outbox, oldest_due_at FROM ops_outbox_status($1) WHERE oldest_due_at < $2 ORDER BY outbox`, now, now.Add(-dueTooLong))
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		failing := 0
		for _, f := range failed {
			failing++
			log.Printf(logRetriesExhausted, f.name, f.rows)
		}
		for _, o := range overdue {
			failing++
			log.Printf(logOverdue, o.Name, o.OldestDueAt.UTC().Format(time.RFC3339))
		}
		log.Printf("doula-ops: check: ran, %d failing", failing)
		w.JSON(http.StatusOK, opsapi.CheckResult{Failing: failing})
	})
}
