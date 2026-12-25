package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
)

const connectorKeyLife = 90 * 24 * time.Hour

// connectorNeedsNoCode is the acts behind a fresh code that a connector key
// can take without one (#4632, #4585). Every other such act is refused to a key even
// if a tool for it were added by mistake.
var connectorNeedsNoCode = map[opsapi.LogAction]bool{opsapi.ActFlagPracticeChanged: true, opsapi.ActFlagEveryoneChanged: true}

const (
	msgConnectorKeyOtherField = "Send no fields. Whose key it is comes from your sign-in."
	msgConnectorKeyShownOnce  = "This key was made, but it can be shown only once. Make another one, which turns this one off."
	msgConnectorKeyNoneOn     = "There is no key to turn off, so nothing has changed."
	msgConnectorKeyRefused    = "This key is not on. Make a new one in ops, on the Claude connector page."
)

func connectorKeyRead(d Deps) apierr.Endpoint[opsapi.ConnectorKeyView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.ConnectorKeyView], r *http.Request) {
		answerRead(w, r, d.DB, func(ctx context.Context, tx *sql.Tx) (opsapi.ConnectorKeyView, error) {
			var key opsapi.ConnectorKey
			err := tx.QueryRowContext(ctx,
				`SELECT created_at, expires_at, expires_at <= $2, last_used_at
				   FROM operator_connector_keys WHERE operator_id = $1 AND turned_off_at IS NULL`,
				signedIn(r).ID, clock.Now(ctx)).Scan(&key.MadeAt, &key.ExpiresAt, &key.Expired, &key.LastUsedAt)
			if errors.Is(err, sql.ErrNoRows) {
				return opsapi.ConnectorKeyView{Address: d.connectorAddress()}, nil
			}
			if err != nil {
				// coverage:ignore reason: DB failure, not exercised by unit tests
				return opsapi.ConnectorKeyView{}, fmt.Errorf("read connector key: %w", err)
			}
			return opsapi.ConnectorKeyView{Address: d.connectorAddress(), Key: &key}, nil
		})
	})
}

func turnOffConnectorKey(ctx context.Context, tx *sql.Tx, op operator, now time.Time) (bool, error) {
	res, err := tx.ExecContext(ctx,
		`UPDATE operator_connector_keys SET turned_off_at = $2 WHERE operator_id = $1 AND turned_off_at IS NULL`, op.ID, now)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return false, fmt.Errorf("turn off connector key: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// An operator has one key at a time: making one turns off the one before.
func connectorKeyMakeAct(d Deps) apierr.Endpoint[opsapi.ConnectorKeyMade] {
	return apierr.Respond(func(w apierr.Reply[opsapi.ConnectorKeyMade], r *http.Request) {
		requestKey, ok := requestKeyOf(w, r, "key")
		if !ok || !decodeDeclared(w, r, nil, msgConnectorKeyOtherField, &struct{}{}) {
			return
		}
		op := signedIn(r)
		tx, ok := beginSpentAct(w, r, d.DB, op, opsapi.ActConnectorKeyMade, requestKey)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		made, err := makeConnectorKey(r.Context(), tx, op, requestKey)
		if err != nil {
			writeChangeError(w, err)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		made.Address = d.connectorAddress()
		w.JSON(http.StatusOK, made)
	})
}

func makeConnectorKey(ctx context.Context, tx *sql.Tx, op operator, requestKey string) (opsapi.ConnectorKeyMade, error) {
	replay, err := isReplay(ctx, tx, op, opsapi.ActConnectorKeyMade, requestKey)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.ConnectorKeyMade{}, err
	}
	if replay {
		return opsapi.ConnectorKeyMade{}, &changeRefusedError{status: http.StatusConflict, code: apierr.CodeConflict, message: msgConnectorKeyShownOnce}
	}
	now := clock.Now(ctx)
	if _, err := turnOffConnectorKey(ctx, tx, op, now); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.ConnectorKeyMade{}, err
	}
	made := opsapi.ConnectorKeyMade{Token: newSessionToken(), ExpiresAt: now.Add(connectorKeyLife)}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO operator_connector_keys (operator_id, token_hash, created_at, expires_at) VALUES ($1, $2, $3, $4)`,
		op.ID, tokenHash(made.Token), now, made.ExpiresAt); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.ConnectorKeyMade{}, fmt.Errorf("make connector key: %w", err)
	}
	_, err = recordAct(ctx, tx, op, nil, opsapi.ConnectorKeyMadeDetails{RequestKey: requestKey, ExpiresAt: made.ExpiresAt}, op.StepUpAt, now)
	return made, err
}

// It asks for no fresh code: turning a key off only takes access away.
func connectorKeyTurnOffAct(d Deps) apierr.Endpoint[opsapi.ConnectorKeyView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.ConnectorKeyView], r *http.Request) {
		requestKey, ok := requestKeyOf(w, r, "change")
		if !ok || !decodeDeclared(w, r, nil, msgConnectorKeyOtherField, &struct{}{}) {
			return
		}
		tx, ok := dbtx.Begin(w, r, d.DB)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)
		if err := takeConnectorKeyOff(r.Context(), tx, signedIn(r), requestKey); err != nil {
			writeChangeError(w, err)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		w.JSON(http.StatusOK, opsapi.ConnectorKeyView{Address: d.connectorAddress()})
	})
}

func takeConnectorKeyOff(ctx context.Context, tx *sql.Tx, op operator, requestKey string) error {
	replay, err := isReplay(ctx, tx, op, opsapi.ActConnectorKeyTurnedOff, requestKey)
	if err != nil || replay {
		return err
	}
	now := clock.Now(ctx)
	wasOn, err := turnOffConnectorKey(ctx, tx, op, now)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return err
	}
	if !wasOn {
		return &changeRefusedError{status: http.StatusConflict, code: apierr.CodeConflict, message: msgConnectorKeyNoneOn}
	}
	_, err = recordAct(ctx, tx, op, nil, opsapi.ConnectorKeyTurnedOffDetails{RequestKey: requestKey}, nil, now)
	return err
}

// requireConnectorKey admits a key that is on, as the operator who made it.
// It reads no cookie, so a session never opens the connector and a key never
// opens a screen.
func requireConnectorKey(db *sql.DB, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token, ok := authn.BearerToken(r)
		if !ok {
			apierr.Write(w, http.StatusUnauthorized, apierr.CodeUnauthorized, msgConnectorKeyRefused, nil)
			return
		}
		var op operator
		err := db.QueryRowContext(r.Context(),
			`WITH used AS (
			     UPDATE operator_connector_keys SET last_used_at = $2
			      WHERE token_hash = $1 AND turned_off_at IS NULL AND expires_at > $2
			  RETURNING id, operator_id)
			 SELECT o.id, o.name, o.email, o.identity_uid, used.id
			   FROM used JOIN operators o ON o.id = used.operator_id`,
			tokenHash(token), clock.Now(r.Context())).Scan(&op.ID, &op.Name, &op.Email, &op.identityUID, &op.connectorKeyID)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.Write(w, http.StatusUnauthorized, apierr.CodeUnauthorized, msgConnectorKeyRefused, nil)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), operatorKey{}, op)))
	})
}
