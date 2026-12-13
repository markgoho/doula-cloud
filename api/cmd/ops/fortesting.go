package main

import (
	"database/sql"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
)

const (
	msgForTestingOtherField = "Send only whether the Practice is for testing. Who changes it comes from your sign-in."
	msgForTestingKeyReused  = "This Idempotency-Key was already used to change this mark the other way. Nothing has changed."
	msgAlreadyForTesting    = "This Practice is already for testing, so nothing has changed."
	msgAlreadyNotForTesting = "This Practice is already not for testing, so nothing has changed."
	msgForTestingRaced      = "This Practice's mark changed while this change was being made, so nothing has changed. Check the Practice again."
)

var forTestingFields = map[string]bool{"forTesting": true}

type forTestingRequest struct {
	ForTesting bool `json:"forTesting"`
}

type forTestingView struct {
	PracticeName string `json:"practiceName"`
	ForTesting   bool   `json:"forTesting"`
}

type forTestingActDetails struct {
	RequestKey string `json:"requestKey"`
}

func readForTesting(r *http.Request, tx *sql.Tx, practiceID string) (forTestingView, error) {
	var v forTestingView
	err := tx.QueryRowContext(r.Context(),
		`SELECT practice_name, for_testing FROM ops_practice_for_testing($1)`, practiceID,
	).Scan(&v.PracticeName, &v.ForTesting)
	if errors.Is(err, sql.ErrNoRows) {
		return v, errNoPractice
	}
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return v, fmt.Errorf("read for testing: %w", err)
	}
	return v, nil
}

func forTestingCheckRead(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		practiceID, ok := practiceIDFrom(w, r)
		if !ok {
			return
		}
		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		v, err := readForTesting(r, tx, practiceID)
		if errors.Is(err, errNoPractice) {
			apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, msgPracticeNotFound, nil)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, v)
	}
}

func forTestingAct(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		practiceID, ok := practiceIDFrom(w, r)
		if !ok {
			return
		}
		requestKey, ok := requestKeyOf(w, r, "change")
		if !ok {
			return
		}
		var req forTestingRequest
		if !decodeDeclared(w, r, forTestingFields, msgForTestingOtherField, &req) {
			return
		}

		op := signedIn(r)
		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		v, err := readForTesting(r, tx, practiceID)
		if errors.Is(err, errNoPractice) {
			apierr.Write(w, http.StatusNotFound, apierr.CodeNotFound, msgPracticeNotFound, nil)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}

		var priorAction string
		err = tx.QueryRowContext(r.Context(),
			`SELECT action FROM operator_acts
			  WHERE operator_id = $1 AND subject_id = $2 AND action IN ($3, $4) AND details->>'requestKey' = $5`,
			op.ID, practiceID, actMarkedForTesting, actUnmarkedForTesting, requestKey).Scan(&priorAction)
		if err == nil {
			if (priorAction == actMarkedForTesting) != req.ForTesting {
				apierr.Write(w, http.StatusUnprocessableEntity, apierr.CodeInvalidArgument, msgForTestingKeyReused, nil)
				return
			}
			apierr.WriteJSON(w, http.StatusOK, forTestingView{PracticeName: v.PracticeName, ForTesting: req.ForTesting})
			return
		}
		if !errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}

		if v.ForTesting == req.ForTesting {
			msg := msgAlreadyNotForTesting
			if v.ForTesting {
				msg = msgAlreadyForTesting
			}
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msg, nil)
			return
		}

		action := actUnmarkedForTesting
		if req.ForTesting {
			action = actMarkedForTesting
		}
		if _, err := recordAct(r.Context(), tx, op, action, practiceSubject(practiceID), forTestingActDetails{RequestKey: requestKey}, nil, clock.Now(r.Context())); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		var changed bool
		if err := tx.QueryRowContext(r.Context(), `SELECT ops_set_practice_for_testing($1, $2)`,
			practiceID, req.ForTesting).Scan(&changed); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !changed {
			// coverage:ignore reason: another change committed between this request's read and its update; the function's WHERE is what refuses it
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgForTestingRaced, nil)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		apierr.WriteJSON(w, http.StatusOK, forTestingView{PracticeName: v.PracticeName, ForTesting: req.ForTesting})
	}
}
