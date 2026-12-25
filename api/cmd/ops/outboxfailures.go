package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
)

const outboxFailuresShown = 100

const (
	msgOutboxRowNotFailed  = "This row is not failed any more. It may already be queued again."
	msgOutboxRowNoFields   = "Send nothing with this. The address says which row it is, and who queued it comes from your sign-in."
	msgOutboxRowNoToken    = "The link in this message was erased when it failed, so it can't be sent again. For a new link, start again from the screen that sent it."
	msgOutboxRowClaim      = "Claims are sent again by the Practice, from the Claim."
	msgOutboxRowSuperseded = "This row was not queued. A newer one for the same thing is already waiting or sent, or this one changed since you opened it."
)

var outboxBlockMessages = map[opsapi.OutboxBlock]string{
	opsapi.OutboxBlockTokenCleared: msgOutboxRowNoToken,
	opsapi.OutboxBlockClaim:        msgOutboxRowClaim,
}

func readOutboxFailures(ctx context.Context, tx *sql.Tx, outbox, id *string, limit int) (opsapi.OutboxFailures, error) {
	var out opsapi.OutboxFailures
	var err error
	out.Items, err = queryAll(ctx, tx, func(f *opsapi.OutboxFailure) []any {
		return []any{&f.Outbox, &f.ID, &f.Attempts, &f.FailedAt, &f.BlockedBy, &out.Total}
	}, `SELECT outbox, id, attempts, failed_at, blocked_by, total FROM ops_outbox_failures($1, $2, $3)`, outbox, id, limit)
	return out, err
}

func outboxFailureList(db *sql.DB) apierr.Endpoint[opsapi.OutboxFailures] {
	return apierr.Respond(func(w apierr.Reply[opsapi.OutboxFailures], r *http.Request) {
		tx, ok := dbtx.BeginReadOnly(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		out, err := readOutboxFailures(r.Context(), tx, nil, nil, outboxFailuresShown)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		w.JSON(http.StatusOK, out)
	})
}

// failedRowOf reads the row the path names, answering 404 itself when that
// row is not a failed one.
func failedRowOf(w http.ResponseWriter, r *http.Request, tx *sql.Tx) (opsapi.OutboxFailure, bool) {
	outbox, id := r.PathValue("outbox"), r.PathValue("rowId")
	if uuid.Validate(id) != nil {
		apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, msgOutboxRowNotFailed, nil)
		return opsapi.OutboxFailure{}, false
	}
	found, err := readOutboxFailures(r.Context(), tx, &outbox, &id, 1)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		writeInternal(w)
		return opsapi.OutboxFailure{}, false
	}
	if len(found.Items) == 0 {
		apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, msgOutboxRowNotFailed, nil)
		return opsapi.OutboxFailure{}, false
	}
	return found.Items[0], true
}

func outboxFailureRead(db *sql.DB) apierr.Endpoint[opsapi.OutboxFailure] {
	return apierr.Respond(func(w apierr.Reply[opsapi.OutboxFailure], r *http.Request) {
		tx, ok := dbtx.BeginReadOnly(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		if row, ok := failedRowOf(w, r, tx); ok {
			w.JSON(http.StatusOK, row)
		}
	})
}

// outboxRequeueAct puts a failed row back to pending, with all its attempts
// ahead of it (#4197). The drain sends it on its next run.
func outboxRequeueAct(db *sql.DB) apierr.Endpoint[opsapi.OutboxRowRequeued] {
	return apierr.Respond(func(w apierr.Reply[opsapi.OutboxRowRequeued], r *http.Request) {
		requestKey, ok := requestKeyOf(w, r, "row")
		if !ok || !decodeDeclared(w, r, nil, msgOutboxRowNoFields, &struct{}{}) {
			return
		}
		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		op := signedIn(r)
		var prior opsapi.OutboxRowRequeued
		err := tx.QueryRowContext(r.Context(),
			`SELECT details->>'outbox', created_at FROM operator_acts
			  WHERE operator_id = $1 AND action = $2 AND details->>'rowId' = $3 AND details->>'requestKey' = $4`,
			op.ID, opsapi.ActOutboxRowRequeued, r.PathValue("rowId"), requestKey).Scan(&prior.Outbox, &prior.QueuedAt)
		if err == nil {
			prior.QueuedAt = prior.QueuedAt.UTC()
			w.JSON(http.StatusOK, prior)
			return
		}
		if !errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}

		row, ok := failedRowOf(w, r, tx)
		if !ok {
			return
		}
		if row.BlockedBy != nil {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, outboxBlockMessages[*row.BlockedBy], nil)
			return
		}
		now := clock.Now(r.Context()).UTC()
		var queued bool
		if err := tx.QueryRowContext(r.Context(), `SELECT ops_requeue_outbox_row($1, $2, $3)`, row.Outbox, row.ID, now).Scan(&queued); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !queued {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgOutboxRowSuperseded, nil)
			return
		}
		if _, err := recordAct(r.Context(), tx, op, nil, opsapi.OutboxRowRequeuedDetails{
			RequestKey: requestKey, Outbox: row.Outbox, RowID: row.ID, Attempts: row.Attempts, FailedAt: row.FailedAt,
		}, nil, now); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		w.JSON(http.StatusOK, opsapi.OutboxRowRequeued{Outbox: row.Outbox, QueuedAt: now})
	})
}
