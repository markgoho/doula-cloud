package outbox

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/pgerr"
)

// DrainPath is the one endpoint Cloud Scheduler is provisioned against:
// a single job on a fixed cadence that runs every registered outbox.
//
// ADR-0010 asked for "a separate internal endpoint, invoked by Cloud
// Scheduler on a fixed cadence", and this repository read that as one job
// per outbox. Provisioned by hand against a console, that shape drifts:
// #481 found ten of thirteen outboxes with no job at all, four of which
// were added after the ticket was filed and never provisioned. Draining
// from the registry instead means a fourteenth outbox gets its backstop
// by being registered, with no console change at all.
//
// The per-outbox endpoints stay mounted beside it -- they are ADR-0013's
// nudge targets, and the address a person invokes by hand.
const DrainPath = "/api/internal/outboxes/drain"

// DrainWorkerTimeout bounds one worker's turn, so a single wedged outbox
// cannot eat the whole attempt deadline and starve every outbox after
// it. No row is started after it; a row already started has RowTimeout. Cloud Scheduler's job allows 180 seconds and thirteen workers at 30
// apiece could exceed that, which is the intended trade: the request's
// own context ends the drain, every worker that finished has committed
// its own transaction, and the ones that never ran are picked up on the
// next tick.
const DrainWorkerTimeout = 30 * time.Second

// RowTimeout bounds one row's transaction. It does not end with the request
// or the worker's turn: a mail that has gone while its row's transaction is
// canceled would be sent again.
const RowTimeout = 30 * time.Second

// turn is what one transaction claimed. HandlePending, finding one on its
// context, claims a single row and notes it here.
type turn struct {
	worker Worker
	row    RowMeta
	now    time.Time
}

type turnKey struct{}

// runOutbox runs one worker, one row to a transaction, so that what is sent
// for a row is committed before the next row is touched, and no failure can
// send it again. A worker that claims no row (a sweep, or the site build)
// runs once. It stops at a row it has already handled in this run.
func runOutbox(ctx context.Context, db *sql.DB, worker Processor, door string) error {
	handled := map[string]bool{}
	for range MaxBatch {
		if err := ctx.Err(); err != nil {
			return fmt.Errorf("outbox: turn ended: %w", err)
		}
		t, err := runTurn(ctx, db, worker, door)
		if err != nil {
			return err
		}
		if t.row.ID == "" || handled[t.row.ID] {
			return nil
		}
		handled[t.row.ID] = true
	}
	return nil
}

// runTurn runs worker in one transaction. When that transaction is lost with
// a row in hand (its connection dropped, or RowTimeout ended it) the attempt
// is recorded in a second one, or the row would stay first in line and hold
// up every row after it. For the same reason a third records it without
// OnDeadLettered when that is what fails.
func runTurn(ctx context.Context, db *sql.DB, worker Processor, door string) (*turn, error) {
	t := &turn{}
	err := inTx(context.WithValue(ctx, turnKey{}, t), db, door, worker.ProcessPending)
	if err == nil || t.row.ID == "" {
		return t, err
	}
	w := t.worker
	record := func(ctx context.Context, tx *sql.Tx) error { return w.recordFailure(ctx, tx, t.row, err, t.now) }
	recordErr := inTx(ctx, db, door, record)
	if errors.Is(recordErr, errDeadLetterHook) {
		log.Printf("outbox: %s row %s: given up on without its dead-letter hook: %v", w.Table, t.row.ID, pgerr.Loggable(recordErr))
		w.OnDeadLettered = nil
		recordErr = inTx(ctx, db, door, record)
	}
	if recordErr != nil && !errors.Is(recordErr, ErrNotInState) {
		return t, errors.Join(err, recordErr)
	}
	return t, nil
}

// inTx runs fn inside its own transaction, with its door set for the length
// of it, and commits.
//
// door is the Postgres session variable that licenses the outbox's own
// staff/practice_memberships (or equivalent) SELECT policies for reading
// recipients at send time -- each kind's own migration adds the policy,
// this sets the variable every one of them checks. Empty for an outbox
// that is not under RLS, which should not be handed a door it has no use
// for.
//
// door is a compile-time constant a Registration names, never request
// data, so building it into SQL carries no injection risk -- the same
// reasoning Worker.Table already rests on.
func inTx(ctx context.Context, db *sql.DB, door string, fn func(context.Context, *sql.Tx) error) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), RowTimeout)
	defer cancel()
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("outbox: begin: %w", err)
	}
	committed := false
	defer func() {
		if !committed {
			_ = tx.Rollback()
		}
	}()

	if door != "" {
		if _, err := tx.ExecContext(ctx, fmt.Sprintf(`SELECT set_config('%s', 'true', true)`, door)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("outbox: set door %s: %w", door, err)
		}
	}

	if err := fn(ctx, tx); err != nil {
		return fmt.Errorf("outbox: process pending: %w", err)
	}

	if err := tx.Commit(); err != nil {
		// coverage:ignore reason: DB commit failure, not exercised by unit tests
		return fmt.Errorf("outbox: commit: %w", err)
	}
	committed = true
	return nil
}

// DrainHandler is ADR-0013's durability backstop: the endpoint one Cloud
// Scheduler job calls on a fixed cadence to run every registered outbox
// in turn. It authenticates the caller against auth rather than a
// session, exactly as the per-outbox endpoints beside it do.
//
// Every outbox gets its turn regardless of what the ones before it did.
// Each runs in its own transactions, so a worker that fails rolls back
// only its own work and the drain carries on to the next one, and each
// failure is logged against the outbox it belongs to -- one job's
// last-run status is now the only place thirteen outboxes report from,
// and a broken one must not disappear into a green tick.
//
// The response tells Cloud Scheduler what the log tells a person: 200
// only when every outbox succeeded, and 500 naming the ones that did not,
// so the job shows red and its retry policy fires.
func DrainHandler(db *sql.DB, auth *internalauth.Guard, registrations []Registration) apierr.Endpoint[apierr.NoBody] {
	return apierr.Respond(func(w apierr.Reply[apierr.NoBody], r *http.Request) {
		if !auth.Require(w, r) {
			return
		}

		var failed []string
		for _, reg := range registrations {
			ctx, cancel := context.WithTimeout(r.Context(), DrainWorkerTimeout)
			err := runOutbox(ctx, db, reg.Worker, reg.Door)
			cancel()
			if err != nil {
				log.Printf("outbox: drain %s: %v", reg.Path, pgerr.Loggable(err))
				failed = append(failed, reg.Path)
			}
		}

		if len(failed) > 0 {
			apierr.WriteError(w, "The outbox drain failed: "+strings.Join(failed, ", "), http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusOK)
	})
}
