package main

import (
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/staffauth"
)

const (
	msgSignupOtherField    = "Send only the address and whether it is for testing. Who adds it comes from your sign-in."
	msgSignupAddressFormat = "Enter an email address in the correct format, like name@example.com"
	msgSignupKeyReused     = "This Idempotency-Key was already used to add a different address. Nothing has changed."
	msgSignupAlreadyAdded  = "%s is already on the signup allowlist. It was added on %s, and nothing has changed."
	msgSignupAddRaced      = "%s was added to the signup allowlist while this add was being made, so nothing has changed."
)

var signupAddressFields = map[string]bool{"address": true, "forTesting": true}

type signupAddressRequest struct {
	Address    string `json:"address"`
	ForTesting bool   `json:"forTesting"`
}

type signupAddressResult struct {
	Address    string    `json:"address"`
	ForTesting bool      `json:"forTesting"`
	AddedAt    time.Time `json:"addedAt"`
}

type signupAddressActDetails struct {
	Address    string `json:"address"`
	ForTesting bool   `json:"forTesting"`
	RequestKey string `json:"requestKey"`
}

func signupAddressAct(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		requestKey, ok := requestKeyOf(w, r, "address")
		if !ok {
			return
		}
		var req signupAddressRequest
		if !decodeDeclared(w, r, signupAddressFields, msgSignupOtherField, &req) {
			return
		}
		address := staffauth.NormalizeAddress(req.Address)
		if !staffauth.LooksLikeAddress(address) {
			apierr.Write(w, http.StatusUnprocessableEntity, apierr.CodeInvalidArgument, msgCorrectAnswers,
				map[string]string{"address": msgSignupAddressFormat})
			return
		}

		op := signedIn(r)
		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		var priorDetails []byte
		var priorAt time.Time
		err := tx.QueryRowContext(r.Context(),
			`SELECT details, created_at FROM operator_acts
			  WHERE operator_id = $1 AND action = 'signup_address_added' AND details->>'requestKey' = $2`,
			op.ID, requestKey).Scan(&priorDetails, &priorAt)
		if err == nil {
			var prior signupAddressActDetails
			_ = json.Unmarshal(priorDetails, &prior)
			if prior.Address != address || prior.ForTesting != req.ForTesting {
				apierr.Write(w, http.StatusUnprocessableEntity, apierr.CodeInvalidArgument, msgSignupKeyReused, nil)
				return
			}
			apierr.WriteJSON(w, http.StatusOK, signupAddressResult{Address: address, ForTesting: prior.ForTesting, AddedAt: priorAt})
			return
		}
		if !errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}

		var addedAt time.Time
		err = tx.QueryRowContext(r.Context(), `SELECT added_at FROM ops_signup_address_added_at($1)`, address).Scan(&addedAt)
		if err == nil {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict,
				fmt.Sprintf(msgSignupAlreadyAdded, address, businessDay(addedAt)), nil)
			return
		}
		if !errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}

		now := clock.Now(r.Context())
		actID, err := recordAct(r.Context(), tx, op, actSignupAddressAdded, nil,
			signupAddressActDetails{Address: address, ForTesting: req.ForTesting, RequestKey: requestKey}, nil, now)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		var written bool
		if err := tx.QueryRowContext(r.Context(), `SELECT ops_add_signup_address($1, $2, $3, $4)`,
			address, req.ForTesting, actID, now).Scan(&written); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !written {
			// coverage:ignore reason: a second add of the address committed between this request's read and its insert; ON CONFLICT is what refuses it
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, fmt.Sprintf(msgSignupAddRaced, address), nil)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		apierr.WriteJSON(w, http.StatusOK, signupAddressResult{Address: address, ForTesting: req.ForTesting, AddedAt: now})
	}
}
