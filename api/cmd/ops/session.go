package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/opsapi"
)

const (
	idleLimit     = time.Hour
	absoluteLimit = 8 * time.Hour
)

const factorTOTP = "totp"

const (
	msgNotAnOperatorSignIn = "Sign in with an operator account."
	msgSecondFactorNeeded  = "Set up an authenticator app to sign in."
	msgNotOnTheList        = "This account is not on the list of operators."
	msgSessionEnded        = "Your session has ended. Sign in again."
)

// Identity is what a verified operator token says.
type Identity struct {
	UID          string
	Email        string
	Name         string
	SecondFactor string
	AuthTime     time.Time
}

// Verifier verifies an ID token against the operator tenant only, so a Staff token is refused.
type Verifier interface {
	Verify(ctx context.Context, idToken string) (Identity, error)
}

type operator struct {
	ID          string
	Name        string
	Email       string
	HasPasskey  bool
	StepUpAt    *time.Time
	identityUID string
	token       string
	// Set only for a request Claude made with the operator's connector key.
	connectorKeyID *string
}

type operatorKey struct{}

// The emulator has no TOTP, so its phone factor stands in while it is the identity provider.
func passedSecondFactor(provider string, acceptEmulatorFactor bool) bool {
	return provider == factorTOTP || (acceptEmulatorFactor && provider == "phone")
}

func signIn(d Deps) apierr.Endpoint[opsapi.SessionView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.SessionView], r *http.Request) {
		idToken, ok := authn.BearerToken(r)
		if !ok {
			apierr.Write(w, http.StatusUnauthorized, apierr.CodeUnauthorized, msgNotAnOperatorSignIn, nil)
			return
		}
		identity, err := d.Verifier.Verify(r.Context(), idToken)
		if err != nil {
			apierr.Write(w, http.StatusUnauthorized, apierr.CodeUnauthorized, msgNotAnOperatorSignIn, nil)
			return
		}
		if !passedSecondFactor(identity.SecondFactor, d.AcceptEmulatorFactor) {
			apierr.Write(w, http.StatusForbidden, apierr.CodeMFARequired, msgSecondFactorNeeded, nil)
			return
		}
		token := newSessionToken()
		now := clock.Now(r.Context())
		view, err := mintSession(r.Context(), d.DB, identity, token, now)
		if errors.Is(err, errNotListed) {
			apierr.Write(w, http.StatusForbidden, apierr.CodeForbidden, msgNotOnTheList, nil)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		answerSignedIn(w, token, view)
	})
}

func answerSignedIn(w apierr.Reply[opsapi.SessionView], token string, view opsapi.SessionView) {
	http.SetCookie(w, sessionCookie(token, int(absoluteLimit.Seconds())))
	w.JSON(http.StatusOK, view)
}

const hasPasskey = `EXISTS (SELECT 1 FROM operator_passkeys p WHERE p.operator_id = o.id)`

var errNotListed = errors.New("identity is not on the operators list")

// A login enters the operators list by the founder's SQL, never by signing in
// (#2610): ops_runtime holds no INSERT on operators.
func mintSession(ctx context.Context, db *sql.DB, identity Identity, token string, now time.Time) (opsapi.SessionView, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.SessionView{}, fmt.Errorf("mint operator session: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	var operatorID string
	var view opsapi.SessionView
	if err := tx.QueryRowContext(ctx,
		`SELECT o.id, o.name, o.email, `+hasPasskey+` FROM operators o WHERE o.identity_uid = $1`, identity.UID).
		Scan(&operatorID, &view.Name, &view.Email, &view.HasPasskey); errors.Is(err, sql.ErrNoRows) {
		return opsapi.SessionView{}, errNotListed
	} else if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.SessionView{}, fmt.Errorf("mint operator session: %w", err)
	}
	if err := startSession(ctx, tx, operatorID, token, opsapi.SignInDetails{}, now); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.SessionView{}, err
	}
	if err := tx.Commit(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return opsapi.SessionView{}, fmt.Errorf("mint operator session: %w", err)
	}
	return view, nil
}

func startSession(ctx context.Context, tx *sql.Tx, operatorID, token string, details opsapi.SignInDetails, now time.Time) error {
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO operator_sessions (token_hash, operator_id, idle_expires_at, expires_at, created_at)
		 VALUES ($1, $2, $3, $4, $5)`,
		tokenHash(token), operatorID, now.Add(idleLimit), now.Add(absoluteLimit), now); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("start operator session: %w", err)
	}
	_, err := recordAct(ctx, tx, operator{ID: operatorID}, nil, details, nil, now)
	return err
}

// One statement on the pool, so no request holds a second connection (#2432).
func requireSession(db *sql.DB, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie(authn.SessionCookieName)
		if err != nil {
			apierr.Write(w, http.StatusUnauthorized, apierr.CodeUnauthorized, msgSessionEnded, nil)
			return
		}
		now := clock.Now(r.Context())
		op := operator{token: cookie.Value}
		err = db.QueryRowContext(r.Context(),
			`WITH renewed AS (
			     UPDATE operator_sessions
			        SET idle_expires_at = LEAST($3, expires_at)
			      WHERE token_hash = $1 AND idle_expires_at > $2 AND expires_at > $2
			  RETURNING operator_id, step_up_at)
			 SELECT o.id, o.name, o.email, o.identity_uid, `+hasPasskey+`, renewed.step_up_at
			   FROM renewed JOIN operators o ON o.id = renewed.operator_id`,
			tokenHash(cookie.Value), now, now.Add(idleLimit)).Scan(&op.ID, &op.Name, &op.Email, &op.identityUID, &op.HasPasskey, &op.StepUpAt)
		if errors.Is(err, sql.ErrNoRows) {
			http.SetCookie(w, sessionCookie("", -1))
			apierr.Write(w, http.StatusUnauthorized, apierr.CodeUnauthorized, msgSessionEnded, nil)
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

func signedIn(r *http.Request) operator {
	op, _ := r.Context().Value(operatorKey{}).(operator)
	return op
}

func session() apierr.Endpoint[opsapi.SessionView] {
	return apierr.Respond(func(w apierr.Reply[opsapi.SessionView], r *http.Request) {
		op := signedIn(r)
		w.JSON(http.StatusOK, opsapi.SessionView{Name: op.Name, Email: op.Email, HasPasskey: op.HasPasskey})
	})
}

func signOut(db *sql.DB) apierr.Endpoint[apierr.NoBody] {
	return apierr.Respond(func(w apierr.Reply[apierr.NoBody], r *http.Request) {
		op := signedIn(r)
		now := clock.Now(r.Context())
		if err := endSession(r.Context(), db, op, now); err != nil {
			// coverage:ignore reason: DB failure, not exercised by unit tests
			writeInternal(w)
			return
		}
		http.SetCookie(w, sessionCookie("", -1))
		w.WriteHeader(http.StatusNoContent)
	})
}

func endSession(ctx context.Context, db *sql.DB, op operator, now time.Time) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("end operator session: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, `DELETE FROM operator_sessions WHERE token_hash = $1`, tokenHash(op.token)); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("end operator session: %w", err)
	}
	if _, err := recordAct(ctx, tx, op, nil, opsapi.SignOutDetails{}, nil, now); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("end operator session: %w", err)
	}
	if err := tx.Commit(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return fmt.Errorf("end operator session: %w", err)
	}
	return nil
}

// Firebase Hosting strips every cookie but __session on the /api/** rewrite.
func sessionCookie(token string, maxAge int) *http.Cookie {
	return &http.Cookie{
		Name:     authn.SessionCookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	}
}

func newSessionToken() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func tokenHash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
