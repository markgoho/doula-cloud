package main

import (
	"log"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
)

const (
	// Six missed ticks of the five-minute drain.
	dueTooLong = 30 * time.Minute
	// Longer than the nine hours each night the alert policies are off, so a
	// row that failed at night is still reported when they come back on.
	failedRowReportedFor = 12 * time.Hour
	// Stripe is still delivering an event younger than this.
	undeliveredTooLong = 15 * time.Minute
)

// The alert policies in terraform/monitoring.tf match these lines.
const (
	logRetriesExhausted = "doula-ops: check: signal=outbox_retries_exhausted outbox=%s rows=%d"
	logOverdue          = "doula-ops: check: signal=outbox_overdue outbox=%s due_since=%s"
	logUndelivered      = "doula-ops: check: signal=stripe_undelivered events=%d"
	logLivemodeRefused  = "doula-ops: check: signal=stripe_livemode_refused route=%s refused=%d"
	logStediNoticeOwed  = "doula-ops: check: signal=stedi_notice_owed notices=%d"
)

type namedCount struct {
	name string
	rows int
}

// check is Cloud Scheduler's, not an operator's (ADR-0062): it logs one line
// for each failing signal, and one line for the run. Stripe is asked first,
// with no database connection held, as systemRead does. An answer Stripe
// could not give counts as failing and has no alert of its own, so the other
// signals are still read.
func check(d Deps) apierr.Endpoint[opsapi.CheckResult] {
	return apierr.Respond(func(w apierr.Reply[opsapi.CheckResult], r *http.Request) {
		if !d.Internal.Require(w, r) {
			return
		}
		ctx, now := r.Context(), clock.Now(r.Context())
		undelivered, stripeErr := d.Stripe.Main.UndeliveredEventCount(ctx, now.AddDate(0, 0, -systemWindowDays), now.Add(-undeliveredTooLong), undeliveredCountLimit)

		tx, ok := dbtx.BeginReadOnly(w, r, d.DB)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		failed, err := queryAll(ctx, tx, func(f *namedCount) []any { return []any{&f.name, &f.rows} },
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
		refusing, err := queryAll(ctx, tx, func(f *namedCount) []any { return []any{&f.name, &f.rows} },
			`SELECT route, livemode_refused FROM ops_webhook_routes($1) WHERE livemode_refused > 0 ORDER BY route`, now.Add(-failedRowReportedFor))
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		notices, _, err := readOwedNotices(ctx, tx, nil, clearinghouseNoticesShown)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		failing := 0
		switch {
		case stripeErr != nil:
			failing++
			log.Printf("doula-ops: check: undelivered events could not be read: %v", stripeErr)
		case undelivered > 0:
			failing++
			log.Printf(logUndelivered, undelivered)
		}
		for _, f := range refusing {
			failing++
			log.Printf(logLivemodeRefused, f.name, f.rows)
		}
		owed := 0
		for _, n := range notices {
			if !n.ForTesting {
				owed++
			}
		}
		if owed > 0 {
			failing++
			log.Printf(logStediNoticeOwed, owed)
		}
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
