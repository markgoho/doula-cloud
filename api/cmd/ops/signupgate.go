package main

import (
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
)

const (
	msgGateNoFields    = "Send no fields with the opening. Who opens the gate comes from your sign-in."
	msgGateAlreadyOpen = "The signup gate is already open. It was opened on %s, and nothing has changed."
	msgGateOpenRaced   = "The signup gate was opened while this opening was being made, so nothing has changed."
)

type signupGateActDetails struct {
	RequestKey string `json:"requestKey"`
}

func signupGateRead(db *sql.DB) apierr.Endpoint[opsapi.SignupGateState] {
	return apierr.Respond(func(w apierr.Reply[opsapi.SignupGateState], r *http.Request) {
		var gate opsapi.SignupGateState
		if err := db.QueryRowContext(r.Context(), `SELECT ops_signup_gate_opened_at()`).Scan(&gate.OpenedAt); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		w.JSON(http.StatusOK, gate)
	})
}

func signupGateOpenAct(db *sql.DB) apierr.Endpoint[opsapi.SignupGateState] {
	return apierr.Respond(func(w apierr.Reply[opsapi.SignupGateState], r *http.Request) {
		requestKey, ok := requestKeyOf(w, r, "opening")
		if !ok {
			return
		}
		if !decodeDeclared(w, r, map[string]bool{}, msgGateNoFields, &struct{}{}) {
			return
		}

		op := signedIn(r)
		tx, ok := beginSpentAct(w, r, db, op, actSignupGateOpened, requestKey)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		var priorAt time.Time
		err := tx.QueryRowContext(r.Context(),
			`SELECT created_at FROM operator_acts
			  WHERE operator_id = $1 AND action = 'signup_gate_opened' AND details->>'requestKey' = $2`,
			op.ID, requestKey).Scan(&priorAt)
		if err == nil {
			if !dbtx.Commit(w, tx) {
				// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
				return
			}
			w.JSON(http.StatusOK, opsapi.SignupGateState{OpenedAt: &priorAt})
			return
		}
		if !errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}

		var openedAt *time.Time
		if err := tx.QueryRowContext(r.Context(), `SELECT ops_signup_gate_opened_at()`).Scan(&openedAt); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if openedAt != nil {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict,
				fmt.Sprintf(msgGateAlreadyOpen, businessDay(*openedAt)), nil)
			return
		}

		now := clock.Now(r.Context())
		actID, err := recordAct(r.Context(), tx, op, actSignupGateOpened, nil, signupGateActDetails{RequestKey: requestKey}, op.StepUpAt, now)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		var opened bool
		if err := tx.QueryRowContext(r.Context(), `SELECT ops_open_signup_gate($1, $2)`, actID, now).Scan(&opened); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !opened {
			// coverage:ignore reason: a second opening committed between this request's read and its update; WHERE opened_at IS NULL is what refuses it
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgGateOpenRaced, nil)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		w.JSON(http.StatusOK, opsapi.SignupGateState{OpenedAt: &now})
	})
}
