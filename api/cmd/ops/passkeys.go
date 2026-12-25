package main

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"
	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/ratelimit"
)

const (
	challengeLife       = 5 * time.Minute
	maxPasskeyNameLen   = 60
	maxChallengesAnHour = 120
	fieldChallengeID    = "challengeId"
	fieldCredential     = "credential"
)

const (
	msgPasskeySignInRefused = "That passkey didn't work here. Try again, or sign in with your password."
	msgPasskeyStepUpRefused = "That passkey didn't confirm it is you. Try again, or use your password and a code."
	msgPasskeyNotSaved      = "The passkey wasn't saved. Try again."
	msgPasskeyFields        = "Send the passkey's answer and the challenge it is for, and nothing else."
	msgPasskeyNotFound      = "There is no passkey at this address."
	msgPasskeyNameMissing   = "Enter a name"
	msgPasskeyNameLong      = "Enter a name of 60 characters or fewer"
)

// errPasskeyRefused is an answer that does not prove a passkey: a spent or
// expired challenge, another site's, or a signature that does not verify.
var errPasskeyRefused = errors.New("the passkey was not verified")

// passkeyHolder is an operator as the WebAuthn library reads one.
type passkeyHolder struct {
	operator
	handle      []byte
	credentials []webauthn.Credential
}

func (h passkeyHolder) WebAuthnID() []byte                         { return h.handle }
func (h passkeyHolder) WebAuthnName() string                       { return h.Email }
func (h passkeyHolder) WebAuthnDisplayName() string                { return h.Name }
func (h passkeyHolder) WebAuthnCredentials() []webauthn.Credential { return h.credentials }

// A passkey belongs to the host ops is served from, which is every origin's host.
func (d Deps) relyingParty() (*webauthn.WebAuthn, error) {
	host := ""
	if len(d.Origins) > 0 {
		if origin, err := url.Parse(d.Origins[0]); err == nil {
			host = origin.Hostname()
		}
	}
	rp, err := webauthn.New(&webauthn.Config{
		RPID:                  host,
		RPDisplayName:         "DoulaCloud operations",
		RPOrigins:             d.Origins,
		AttestationPreference: protocol.PreferNoAttestation,
		AuthenticatorSelection: protocol.AuthenticatorSelection{
			ResidentKey:        protocol.ResidentKeyRequirementRequired,
			RequireResidentKey: protocol.ResidentKeyRequired(),
			// The face, fingerprint or PIN is the second factor the code was.
			UserVerification: protocol.VerificationRequired,
		},
	})
	if err != nil {
		return nil, fmt.Errorf("passkey settings: %w", err)
	}
	return rp, nil
}

func saveChallenge(ctx context.Context, db *sql.DB, options any, session *webauthn.SessionData) (opsapi.PasskeyChallenge, error) {
	now := clock.Now(ctx)
	rawOptions, err := json.Marshal(options)
	if err != nil {
		// coverage:ignore reason: the library's own options always encode
		return opsapi.PasskeyChallenge{}, fmt.Errorf("encode passkey options: %w", err)
	}
	rawSession, err := json.Marshal(session)
	if err != nil {
		// coverage:ignore reason: the library's own session always encodes
		return opsapi.PasskeyChallenge{}, fmt.Errorf("encode passkey session: %w", err)
	}
	made := opsapi.PasskeyChallenge{Options: rawOptions}
	if _, err := db.ExecContext(ctx, `DELETE FROM operator_passkey_challenges WHERE expires_at <= $1`, now); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.PasskeyChallenge{}, fmt.Errorf("sweep passkey challenges: %w", err)
	}
	if err := db.QueryRowContext(ctx,
		`INSERT INTO operator_passkey_challenges (session, expires_at) VALUES ($1, $2) RETURNING id`,
		rawSession, now.Add(challengeLife)).Scan(&made.ID); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.PasskeyChallenge{}, fmt.Errorf("save passkey challenge: %w", err)
	}
	return made, nil
}

// spendChallenge takes the challenge out, so an answer to it works once.
func spendChallenge(ctx context.Context, tx *sql.Tx, id string) (webauthn.SessionData, error) {
	var session webauthn.SessionData
	if _, err := uuid.Parse(id); err != nil {
		return session, errPasskeyRefused
	}
	var raw []byte
	err := tx.QueryRowContext(ctx,
		`DELETE FROM operator_passkey_challenges WHERE id = $1 AND expires_at > $2 RETURNING session`,
		id, clock.Now(ctx)).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return session, errPasskeyRefused
	}
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return session, fmt.Errorf("spend passkey challenge: %w", err)
	}
	if err := json.Unmarshal(raw, &session); err != nil {
		// coverage:ignore reason: saveChallenge wrote it
		return session, fmt.Errorf("read passkey challenge: %w", err)
	}
	return session, nil
}

func holderOf(ctx context.Context, tx *sql.Tx, op operator) (passkeyHolder, error) {
	id, err := uuid.Parse(op.ID)
	if err != nil {
		// coverage:ignore reason: operators.id is a uuid
		return passkeyHolder{}, fmt.Errorf("operator id: %w", err)
	}
	holder := passkeyHolder{operator: op, handle: id[:]}
	rows, err := tx.QueryContext(ctx,
		`SELECT credential_id, public_key, sign_count, backup_eligible FROM operator_passkeys WHERE operator_id = $1`, op.ID)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return holder, fmt.Errorf("read passkeys: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var c webauthn.Credential
		if err := rows.Scan(&c.ID, &c.PublicKey, &c.Authenticator.SignCount, &c.Flags.BackupEligible); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			return holder, fmt.Errorf("scan passkey: %w", err)
		}
		holder.credentials = append(holder.credentials, c)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return holder, fmt.Errorf("read passkeys: %w", err)
	}
	return holder, nil
}

type passkeyAnswer struct {
	ChallengeID string         `json:"challengeId"`
	Credential  jsontext.Value `json:"credential"`
}

func passkeyAnswerOf(w http.ResponseWriter, r *http.Request) (passkeyAnswer, bool) {
	var answer passkeyAnswer
	ok := decodeDeclared(w, r, map[string]bool{fieldChallengeID: true, fieldCredential: true}, msgPasskeyFields, &answer)
	return answer, ok
}

// usePasskey proves an answer against the passkey it names, marks that passkey
// used, and returns whose it is and what it is called.
func usePasskey(ctx context.Context, tx *sql.Tx, rp *webauthn.WebAuthn, answer passkeyAnswer) (op operator, name string, err error) {
	session, err := spendChallenge(ctx, tx, answer.ChallengeID)
	if err != nil {
		return operator{}, "", err
	}
	parsed, err := protocol.ParseCredentialRequestResponseBytes(answer.Credential)
	if err != nil {
		return operator{}, "", errPasskeyRefused
	}
	find := func(credentialID, _ []byte) (webauthn.User, error) {
		if err := tx.QueryRowContext(ctx,
			`SELECT o.id, o.name, o.email, p.name FROM operator_passkeys p JOIN operators o ON o.id = p.operator_id
			  WHERE p.credential_id = $1`, credentialID).Scan(&op.ID, &op.Name, &op.Email, &name); err != nil {
			return nil, fmt.Errorf("find passkey: %w", err)
		}
		return holderOf(ctx, tx, op)
	}
	_, used, err := rp.ValidatePasskeyLogin(find, session, parsed)
	if err != nil {
		return operator{}, "", errPasskeyRefused
	}
	// A count that went back means two copies of a key that cannot be copied.
	if used.Authenticator.CloneWarning {
		log.Print("doula-ops: a passkey's use count went back, so it was refused")
		return operator{}, "", errPasskeyRefused
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE operator_passkeys SET sign_count = $2, last_used_at = $3 WHERE credential_id = $1`,
		used.ID, used.Authenticator.SignCount, clock.Now(ctx)); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return operator{}, "", fmt.Errorf("mark passkey used: %w", err)
	}
	return op, name, nil
}

// passkeyChallengeLimit bounds the one write ops takes from a caller with no
// session. Every sign-in and every confirmed act asks once.
func passkeyChallengeLimit(db *sql.DB) func(http.Handler) http.Handler {
	return ratelimit.Wrap(db, "ops_passkey_challenge", []ratelimit.Rule{ratelimit.IPRule(maxChallengesAnHour, time.Hour)})
}

// passkeyChallenge serves a sign-in and a step-up alike: it names no operator,
// so it says nothing about who has a passkey.
func passkeyChallenge(d Deps) apierr.Endpoint[opsapi.PasskeyChallenge] {
	return apierr.Respond(func(w apierr.Reply[opsapi.PasskeyChallenge], r *http.Request) {
		rp, err := d.relyingParty()
		if err != nil {
			log.Printf("doula-ops: %v", err)
			writeInternal(w)
			return
		}
		options, session, err := rp.BeginDiscoverableLogin()
		if err != nil {
			// coverage:ignore reason: fails only on settings relyingParty already checked
			writeInternal(w)
			return
		}
		answerChallenge(w, r, d.DB, options.Response, session)
	})
}

func answerChallenge(w apierr.Reply[opsapi.PasskeyChallenge], r *http.Request, db *sql.DB, options any, session *webauthn.SessionData) {
	made, err := saveChallenge(r.Context(), db, options, session)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		writeInternal(w)
		return
	}
	w.JSON(http.StatusOK, made)
}

func passkeySignIn(d Deps) apierr.Endpoint[opsapi.SessionView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.SessionView], r *http.Request) {
		tx, op, name, ok := beginWithPasskey(w, r, d, func(opsapi.StepUpRefusalReason) {
			apierr.Write(w, http.StatusUnauthorized, apierr.CodeUnauthorized, msgPasskeySignInRefused, nil)
		})
		if !ok {
			return
		}
		defer dbtx.Rollback(tx)
		token := newSessionToken()
		if err := startSession(r.Context(), tx, op.ID, token, opsapi.SignInDetails{Passkey: name}, clock.Now(r.Context())); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		answerSignedIn(w, token, opsapi.SessionView{Name: op.Name, Email: op.Email, HasPasskey: true})
	})
}

// beginWithPasskey opens a transaction in which the request's passkey is
// proven and used. A passkey it cannot prove is handed to refuse, once the
// transaction is rolled back.
func beginWithPasskey(w http.ResponseWriter, r *http.Request, d Deps, refuse func(opsapi.StepUpRefusalReason)) (*sql.Tx, operator, string, bool) {
	answer, ok := passkeyAnswerOf(w, r)
	if !ok {
		return nil, operator{}, "", false
	}
	rp, err := d.relyingParty()
	if err != nil {
		writeInternal(w)
		return nil, operator{}, "", false
	}
	tx, ok := dbtx.Begin(w, r, d.DB)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return nil, operator{}, "", false
	}
	op, name, err := usePasskey(r.Context(), tx, rp, answer)
	if err == nil {
		return tx, op, name, true
	}
	dbtx.Rollback(tx)
	if errors.Is(err, errPasskeyRefused) {
		refuse(opsapi.RefusedPasskey)
		return nil, operator{}, "", false
	}
	// coverage:ignore reason: DB failure, not exercised by unit tests
	writeInternal(w)
	return nil, operator{}, "", false
}

func passkeyStepUp(d Deps) apierr.Endpoint[apierr.NoBody] {
	return apierr.Respond(func(w apierr.Reply[apierr.NoBody], r *http.Request) {
		op := signedIn(r)
		refuse := func(reason opsapi.StepUpRefusalReason) {
			refuseStepUp(w, r, d.DB, op, reason, msgPasskeyStepUpRefused)
		}
		tx, used, _, ok := beginWithPasskey(w, r, d, refuse)
		if !ok {
			return
		}
		defer dbtx.Rollback(tx)
		if used.ID != op.ID {
			dbtx.Rollback(tx)
			refuse(opsapi.RefusedOtherOperator)
			return
		}
		if err := stampStepUp(r.Context(), tx, op, clock.Now(r.Context())); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

func readPasskeys(ctx context.Context, tx *sql.Tx, op operator) (opsapi.PasskeyList, error) {
	list := opsapi.PasskeyList{Passkeys: []opsapi.Passkey{}}
	rows, err := tx.QueryContext(ctx,
		`SELECT id, name, created_at, last_used_at FROM operator_passkeys WHERE operator_id = $1 ORDER BY created_at, id`, op.ID)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return list, fmt.Errorf("list passkeys: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var p opsapi.Passkey
		if err := rows.Scan(&p.ID, &p.Name, &p.AddedAt, &p.LastUsedAt); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			return list, fmt.Errorf("scan passkey: %w", err)
		}
		list.Passkeys = append(list.Passkeys, p)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return list, fmt.Errorf("list passkeys: %w", err)
	}
	return list, nil
}

func passkeyList(db *sql.DB) apierr.Endpoint[opsapi.PasskeyList] {
	return apierr.Respond(func(w apierr.Reply[opsapi.PasskeyList], r *http.Request) {
		answerRead(w, r, db, func(ctx context.Context, tx *sql.Tx) (opsapi.PasskeyList, error) {
			return readPasskeys(ctx, tx, signedIn(r))
		})
	})
}

// newPasskeyChallenge needs the step-up and leaves it unspent: passkeyAddAct
// spends it, once the browser has made the passkey.
func newPasskeyChallenge(d Deps) apierr.Endpoint[opsapi.PasskeyChallenge] {
	return apierr.Respond(func(w apierr.Reply[opsapi.PasskeyChallenge], r *http.Request) {
		tx, ok := dbtx.BeginReadOnly(w, r, d.DB)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		holder, err := holderOf(r.Context(), tx, signedIn(r))
		dbtx.Rollback(tx)
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		rp, err := d.relyingParty()
		if err != nil {
			// coverage:ignore reason: passkeyChallenge's test covers settings that do not work
			writeInternal(w)
			return
		}
		held := webauthn.Credentials(holder.credentials).CredentialDescriptors()
		options, session, err := rp.BeginRegistration(holder, webauthn.WithExclusions(held))
		if err != nil {
			// coverage:ignore reason: fails only on settings relyingParty already checked
			writeInternal(w)
			return
		}
		answerChallenge(w, r, d.DB, options.Response, session)
	})
}

type newPasskey struct {
	passkeyAnswer
	Name string `json:"name"`
}

func passkeyAddAct(d Deps) apierr.Endpoint[opsapi.PasskeyList] {
	return apierr.Respond(func(w apierr.Reply[opsapi.PasskeyList], r *http.Request) {
		var req newPasskey
		requestKey, ok := changeRequest(w, r, map[string]bool{fieldChallengeID: true, fieldCredential: true, "name": true}, &req)
		if !ok {
			return
		}
		rp, err := d.relyingParty()
		if err != nil {
			// coverage:ignore reason: passkeyChallenge's test covers settings that do not work
			writeInternal(w)
			return
		}
		passkeyAct(w, r, d.DB, opsapi.ActPasskeyAdded, requestKey, func(ctx context.Context, tx *sql.Tx, op operator) error {
			return addPasskey(ctx, tx, rp, op, req, requestKey)
		})
	})
}

// passkeyAct makes one change to the operator's passkeys behind a fresh
// step-up, unless this key already made it, and answers with what is left.
func passkeyAct(w apierr.Reply[opsapi.PasskeyList], r *http.Request, db *sql.DB, action opsapi.LogAction, requestKey string, change func(context.Context, *sql.Tx, operator) error) {
	op := signedIn(r)
	tx, ok := beginSpentAct(w, r, db, op, action, requestKey)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return
	}
	defer dbtx.Rollback(tx)
	replay, err := isReplay(r.Context(), tx, op, action, requestKey)
	if err == nil && !replay {
		err = change(r.Context(), tx, op)
	}
	if err != nil {
		writeChangeError(w, err)
		return
	}
	list, err := readPasskeys(r.Context(), tx, op)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		writeInternal(w)
		return
	}
	if !dbtx.Commit(w, tx) {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return
	}
	w.JSON(http.StatusOK, list)
}

func addPasskey(ctx context.Context, tx *sql.Tx, rp *webauthn.WebAuthn, op operator, req newPasskey, requestKey string) error {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return refuseField("name", msgPasskeyNameMissing)
	}
	if utf8.RuneCountInString(name) > maxPasskeyNameLen {
		return refuseField("name", msgPasskeyNameLong)
	}
	notSaved := &changeRefusedError{status: http.StatusConflict, code: apierr.CodeConflict, message: msgPasskeyNotSaved}
	session, err := spendChallenge(ctx, tx, req.ChallengeID)
	if errors.Is(err, errPasskeyRefused) {
		return notSaved
	}
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return err
	}
	holder, err := holderOf(ctx, tx, op)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return err
	}
	parsed, err := protocol.ParseCredentialCreationResponseBytes(req.Credential)
	if err != nil {
		return notSaved
	}
	made, err := rp.CreateCredential(holder, session, parsed)
	if err != nil {
		return notSaved
	}
	now := clock.Now(ctx)
	res, err := tx.ExecContext(ctx,
		`INSERT INTO operator_passkeys (operator_id, name, credential_id, public_key, sign_count, backup_eligible, created_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (credential_id) DO NOTHING`,
		op.ID, name, made.ID, made.PublicKey, made.Authenticator.SignCount, made.Flags.BackupEligible, now)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("save passkey: %w", err)
	}
	if n, _ := res.RowsAffected(); n != 1 {
		return notSaved
	}
	_, err = recordAct(ctx, tx, op, nil, opsapi.PasskeyAddedDetails{RequestKey: requestKey, Name: name}, op.StepUpAt, now)
	return err
}

func passkeyRemoveAct(db *sql.DB) apierr.Endpoint[opsapi.PasskeyList] {
	return apierr.Respond(func(w apierr.Reply[opsapi.PasskeyList], r *http.Request) {
		requestKey, ok := changeRequest(w, r, nil, &struct{}{})
		if !ok {
			return
		}
		passkeyAct(w, r, db, opsapi.ActPasskeyRemoved, requestKey, func(ctx context.Context, tx *sql.Tx, op operator) error {
			return removePasskey(ctx, tx, op, r.PathValue("passkeyId"), requestKey)
		})
	})
}

func removePasskey(ctx context.Context, tx *sql.Tx, op operator, id, requestKey string) error {
	var name string
	err := tx.QueryRowContext(ctx,
		`DELETE FROM operator_passkeys WHERE id::text = $1 AND operator_id = $2 RETURNING name`, id, op.ID).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return &changeRefusedError{status: http.StatusNotFound, code: apierr.CodeNotFound, message: msgPasskeyNotFound}
	}
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("remove passkey: %w", err)
	}
	_, err = recordAct(ctx, tx, op, nil, opsapi.PasskeyRemovedDetails{RequestKey: requestKey, Name: name}, op.StepUpAt, clock.Now(ctx))
	return err
}
