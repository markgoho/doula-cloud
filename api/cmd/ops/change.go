package main

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
)

const (
	msgChangeOtherField = "Send only what this change asks for. Who makes it comes from your sign-in."
	msgChangeKeyReused  = "This Idempotency-Key was already used for a different change. Nothing has changed."
	msgChangeCheck      = "Check the change and send it again."
)

// changeRefusedError is a change that was not made, and why.
type changeRefusedError struct {
	status  int
	code    apierr.Code
	message string
	details map[string]string
}

func (e *changeRefusedError) Error() string { return e.message }

func refuseField(field, message string) error {
	return &changeRefusedError{status: http.StatusBadRequest, code: apierr.CodeInvalidArgument, message: msgChangeCheck, details: map[string]string{field: message}}
}

func already(subject, state string, is bool) string {
	if !is {
		state = "not " + state
	}
	return fmt.Sprintf("%s is already %s, so nothing has changed.", subject, state)
}

func writeChangeError(w http.ResponseWriter, err error) {
	if refused, ok := errors.AsType[*changeRefusedError](err); ok {
		apierr.Write(w, refused.status, refused.code, refused.Error(), refused.details)
		return
	}
	if errors.Is(err, errNoSegment) {
		apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, msgSegmentNotFound, nil)
		return
	}
	// coverage:ignore reason: DB failure, not exercised by unit tests
	writeInternal(w)
}

// changeRequest reads the Idempotency-Key and the body every change sends.
func changeRequest(w http.ResponseWriter, r *http.Request, fields map[string]bool, req any) (string, bool) {
	requestKey, ok := requestKeyOf(w, r, "change")
	return requestKey, ok && decodeDeclared(w, r, fields, msgChangeOtherField, req)
}

// change is one step-up-gated change to a Flag or a Segment.
type change[T any] struct {
	action     opsapi.LogAction
	requestKey string
	// same is what an earlier act under the same key has to hold to be this
	// change sent again.
	same map[string]any
	// make makes the change, and says what to record of it.
	make func(context.Context, *sql.Tx) (*actSubject, opsapi.ActDetails, error)
	// view answers the change, made now or earlier, from what was recorded.
	view func(context.Context, *sql.Tx, opsapi.ActDetails) (T, error)
}

// takeChange makes c and its operator act in one transaction, spending the
// step-up. The same request under the same key changes nothing again.
func takeChange[T any](w apierr.Reply[T], r *http.Request, db *sql.DB, c change[T]) {
	op := signedIn(r)
	tx, ok := beginSpentAct(w, r, db, op, c.action, c.requestKey)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return
	}
	defer dbtx.Rollback(tx)
	answer, err := c.take(r.Context(), tx, op)
	if err != nil {
		writeChangeError(w, err)
		return
	}
	if !dbtx.Commit(w, tx) {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return
	}
	w.JSON(http.StatusOK, answer)
}

func (c change[T]) take(ctx context.Context, tx *sql.Tx, op operator) (T, error) {
	var none T
	details, err := c.earlier(ctx, tx, op)
	if err != nil {
		return none, err
	}
	if details == nil {
		var subject *actSubject
		if subject, details, err = c.make(ctx, tx); err != nil {
			return none, err
		}
		if _, err := recordAct(ctx, tx, op, subject, details, op.StepUpAt, clock.Now(ctx)); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			return none, err
		}
	}
	return c.view(ctx, tx, details)
}

// earlier is what this operator's act under the same key recorded, or nil.
func (c change[T]) earlier(ctx context.Context, tx *sql.Tx, op operator) (opsapi.ActDetails, error) {
	same, _ := json.Marshal(c.same)
	var raw []byte
	var isSame bool
	err := tx.QueryRowContext(ctx,
		`SELECT details, details || jsonb_build_object('practiceId', subject_id) @> $4::jsonb FROM operator_acts
		  WHERE operator_id = $1 AND action = $2 AND details->>'requestKey' = $3`,
		op.ID, c.action, c.requestKey, string(same)).Scan(&raw, &isSame)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil //nolint:nilnil // no earlier act is an answer, not a failure
	}
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, fmt.Errorf("read earlier %s: %w", c.action, err)
	}
	if !isSame {
		return nil, &changeRefusedError{status: http.StatusUnprocessableEntity, code: apierr.CodeInvalidArgument, message: msgChangeKeyReused}
	}
	return opsapi.DecodeDetails(c.action, raw) //nolint:wrapcheck // it names the action itself
}

// applyChange runs one of the write functions, refusing with unchanged when
// there was nothing to change.
func applyChange(ctx context.Context, tx *sql.Tx, unchanged, query string, args ...any) error {
	var changed bool
	if err := tx.QueryRowContext(ctx, query, args...).Scan(&changed); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("make change: %w", err)
	}
	if !changed {
		return &changeRefusedError{status: http.StatusConflict, code: apierr.CodeConflict, message: unchanged}
	}
	return nil
}
