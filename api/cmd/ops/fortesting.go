package main

import (
	"database/sql"
	"errors"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/stripemode"
)

const (
	msgForTestingOtherField = "Send only whether the Practice is for testing. Who changes it comes from your sign-in."
	msgForTestingKeyReused  = "This Idempotency-Key was already used to change this mark the other way. Nothing has changed."
	msgAlreadyForTesting    = "This Practice is already for testing, so nothing has changed."
	msgAlreadyNotForTesting = "This Practice is already not for testing, so nothing has changed."
	msgForTestingOnStripe   = "This Practice already has records at Stripe, so its mark cannot change. A Practice for testing uses the Stripe Sandbox, and every other Practice uses the live account."
	msgForTestingRaced      = "This Practice's mark changed while this change was being made, so nothing has changed. Check the Practice again."
)

var forTestingFields = map[string]bool{"forTesting": true}

type forTestingRequest struct {
	ForTesting bool `json:"forTesting"`
}

// beginForTesting opens the transaction and reads the Practice's mark,
// answering 404 or 500 itself when it cannot; the caller rolls back.
func beginForTesting(w http.ResponseWriter, r *http.Request, db *sql.DB, practiceID string) (*sql.Tx, opsapi.ForTestingView, bool) {
	var v opsapi.ForTestingView
	tx, ok := beginPracticeRead(w, r, db, `SELECT practice_name, for_testing FROM ops_practice_for_testing($1)`, practiceID,
		&v.PracticeName, &v.ForTesting)
	return tx, v, ok
}

func forTestingCheckRead(db *sql.DB) apierr.Endpoint[opsapi.ForTestingView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.ForTestingView], r *http.Request) {
		practiceID, ok := practiceIDFrom(w, r)
		if !ok {
			return
		}
		tx, v, ok := beginForTesting(w, r, db, practiceID)
		if !ok {
			return
		}
		dbtx.Rollback(tx)
		w.JSON(http.StatusOK, v)
	})
}

func forTestingAct(d Deps) apierr.Endpoint[opsapi.ForTestingView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.ForTestingView], r *http.Request) {
		var req forTestingRequest
		requestKey, ok := requestKeyOf(w, r, "change")
		if !ok || !decodeDeclared(w, r, forTestingFields, msgForTestingOtherField, &req) {
			return
		}
		practiceID, ok := practiceIDFrom(w, r)
		if !ok {
			return
		}
		tx, v, ok := beginForTesting(w, r, d.DB, practiceID)
		if !ok {
			return
		}
		defer dbtx.Rollback(tx)

		op := signedIn(r)
		var priorAction opsapi.LogAction
		err := tx.QueryRowContext(r.Context(),
			`SELECT action FROM operator_acts
			  WHERE operator_id = $1 AND subject_id = $2 AND action IN ($3, $4) AND details->>'requestKey' = $5`,
			op.ID, practiceID, opsapi.ActMarkedForTesting, opsapi.ActUnmarkedForTesting, requestKey).Scan(&priorAction)
		if err == nil {
			if (priorAction == opsapi.ActMarkedForTesting) != req.ForTesting {
				apierr.Write(w, http.StatusUnprocessableEntity, apierr.CodeInvalidArgument, msgForTestingKeyReused, nil)
				return
			}
			w.JSON(http.StatusOK, opsapi.ForTestingView{PracticeName: v.PracticeName, ForTesting: req.ForTesting})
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

		var details opsapi.ActDetails = opsapi.UnmarkedForTestingDetails{RequestKey: requestKey}
		if req.ForTesting {
			details = opsapi.MarkedForTestingDetails{RequestKey: requestKey}
		}
		if _, err := recordAct(r.Context(), tx, op, practiceSubject(practiceID), details, nil, clock.Now(r.Context())); err != nil {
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
		// Read after the update, which holds the Practice's row, so a purchase
		// or a connection made at the same moment is seen here or sees the new
		// mark.
		if d.StripeMode == stripemode.Live {
			var onStripe bool
			if err := tx.QueryRowContext(r.Context(), `SELECT on_stripe FROM ops_practice_stripe($1)`, practiceID).Scan(&onStripe); err != nil {
				// coverage:ignore reason: DB failure, not exercised by unit tests
				writeInternal(w)
				return
			}
			if onStripe {
				apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgForTestingOnStripe, nil)
				return
			}
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		w.JSON(http.StatusOK, opsapi.ForTestingView{PracticeName: v.PracticeName, ForTesting: req.ForTesting})
	})
}
