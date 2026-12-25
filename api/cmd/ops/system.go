package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/stripemode"
)

const (
	systemWindowDays = 7
	// Stripe's own list page size; a count that reaches it is a lower bound.
	undeliveredCountLimit = 100
	// The allowlist is a handful of addresses; the cap keeps a
	// page bounded and the total says how many there are.
	allowlistShown = 200
)

// The four webhook routes, in the order the screen lists them.
const (
	routeStripePlatform = "stripe_platform"
	routeStripeConnect  = "stripe_connect"
	routeStripeAccount  = "stripe_account"
)

// It reads service facts and the signup lists, no Practice's records and no Client's, so it writes no read row.
// Stripe is asked first, with no database connection held, so the one connection this takes is for the reads.
func systemRead(d Deps) apierr.Endpoint[opsapi.SystemView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.SystemView], r *http.Request) {
		now := clock.Now(r.Context())
		since := now.AddDate(0, 0, -systemWindowDays)
		view := opsapi.SystemView{Stripe: readStripe(r.Context(), d.Stripe.Main, d.StripeMode, since, now)}

		tx, ok := dbtx.BeginReadOnly(w, r, d.DB)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		if err := readSystemDatabase(r.Context(), tx, now, since, &view); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		w.JSON(http.StatusOK, view)
	})
}

func readStripe(ctx context.Context, client billing.StripeClient, mode stripemode.Mode, since, now time.Time) opsapi.StripeView {
	view := opsapi.StripeView{Mode: mode}
	if id, err := client.PlatformAccountID(ctx); err != nil {
		log.Printf("doula-ops: system: platform account: %v", err)
	} else {
		view.PlatformAccountID = &id
	}
	if n, err := client.UndeliveredEventCount(ctx, since, now, undeliveredCountLimit); err != nil {
		log.Printf("doula-ops: system: undelivered events: %v", err)
	} else {
		view.Undelivered = &opsapi.UndeliveredEvents{Count: n, AtLeast: n >= undeliveredCountLimit}
	}
	return view
}

// into names the columns of one row, in the order the query selects them.
func queryAll[T any](ctx context.Context, tx *sql.Tx, into func(*T) []any, query string, args ...any) ([]T, error) {
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, fmt.Errorf("read system: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := []T{}
	for rows.Next() {
		var item T
		if err := rows.Scan(into(&item)...); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return nil, fmt.Errorf("scan system: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, fmt.Errorf("read system: %w", err)
	}
	return items, nil
}

func readSystemDatabase(ctx context.Context, tx *sql.Tx, now, since time.Time, view *opsapi.SystemView) error {
	var err error
	view.Webhooks, err = queryAll(ctx, tx, func(r *opsapi.WebhookRoute) []any {
		return []any{&r.Route, &r.LastArrivalAt, &r.Refusals.Signature, &r.Refusals.Livemode, &r.Refusals.Body, &r.Refusals.Payload, &r.Refusals.Other, &r.Refusals.Failed}
	}, `SELECT route, last_arrival_at, signature_refused, livemode_refused, body_refused, payload_refused, refused, failed
	      FROM ops_webhook_routes($1)
	     ORDER BY array_position(ARRAY['stripe_platform', 'stripe_connect', 'stripe_account', 'mailgun', 'stedi'], route)`, since)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return err
	}

	seen, err := queryAll(ctx, tx, func(e *opsapi.EventTypeView) []any { return []any{&e.Route, &e.Type, &e.LastArrivalAt} }, `SELECT route, event_type, last_arrival_at FROM ops_webhook_event_types()`)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return err
	}
	view.EventTypes = handledEventTypes(seen)

	view.Outboxes, err = queryAll(ctx, tx, func(o *opsapi.OutboxView) []any {
		return []any{&o.Name, &o.Pending, &o.Sent, &o.Skipped, &o.DeadLettered, &o.Bounced, &o.Complained, &o.OldestDueAt}
	}, `SELECT outbox, pending, sent, skipped, dead_lettered, bounced, complained, oldest_due_at FROM ops_outbox_status($1)`, now)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return err
	}

	gates, err := queryAll(ctx, tx, func(g *opsapi.GateView) []any { return []any{&g.OpenedAt, &g.OpenedBy} }, `SELECT opened_at, opened_by FROM ops_signup_gate()`)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return err
	}
	view.Signup.Gate = gates[0]

	view.Signup.Allowlist.Items, err = queryAll(ctx, tx, func(e *opsapi.AllowlistEntry) []any {
		return []any{&e.Address, &e.ForTesting, &e.AddedAt, &e.AddedBy, &view.Signup.Allowlist.Total}
	}, `SELECT address, for_testing, added_at, added_by, total FROM ops_signup_allowlist($1)`, allowlistShown)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return err
	}
	return nil
}

// The handled types of each Stripe route, each with its last verified arrival, or none.
func handledEventTypes(seen []opsapi.EventTypeView) []opsapi.EventTypeView {
	last := map[[2]string]*time.Time{}
	for _, e := range seen {
		last[[2]string{e.Route, e.Type}] = e.LastArrivalAt
	}
	handled := []struct {
		route string
		types []string
	}{
		{routeStripePlatform, billing.HandledEventTypes()},
		{routeStripeConnect, payments.ConnectEventTypes()},
		{routeStripeAccount, payments.AccountEventTypes()},
	}
	out := []opsapi.EventTypeView{}
	for _, h := range handled {
		for _, typ := range h.types {
			out = append(out, opsapi.EventTypeView{Route: h.route, Type: typ, LastArrivalAt: last[[2]string{h.route, typ}]})
		}
	}
	return out
}
