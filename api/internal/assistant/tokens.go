package assistant

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/staffauth"
)

type tokenKind string

const (
	kindCode    tokenKind = "code"
	kindAccess  tokenKind = "access"
	kindRefresh tokenKind = "refresh"
)

const (
	codeLife    = 5 * time.Minute
	accessLife  = time.Hour
	refreshLife = 90 * 24 * time.Hour
	// refreshGrace is how long a replaced refresh token still works, for an
	// assistant that asked twice at once or never got the answer.
	refreshGrace = time.Minute
)

func hashOf(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// issue makes one token for a connection and keeps its hash. challenge is
// set for a code and empty for the rest.
func issue(ctx context.Context, tx *sql.Tx, connectionID string, kind tokenKind, challenge string, life time.Duration) (string, error) {
	token := rand.Text()
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO assistant_tokens (token_hash, connection_id, kind, code_challenge, expires_at)
		 VALUES ($1, $2, $3, NULLIF($4, ''), $5)`,
		hashOf(token), connectionID, kind, challenge, clock.Now(ctx).Add(life),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("assistant: issue %s: %w", kind, err)
	}
	return token, nil
}

// connection is the one a token was issued to.
type connection struct {
	id        string
	assistant ID
}

// presented is the token a request carried, as it is stored.
type presented struct {
	hash      string
	kind      tokenKind
	challenge sql.NullString
	expiresAt time.Time
	spentAt   sql.NullTime
}

type served func(w http.ResponseWriter, r *http.Request, c staffauth.Call, conn connection, token presented) (ok bool)

// behind serves a request that carries a token. The request passes every gate
// the person's own session would (staffauth.Enter), then has to be an Owner's
// or an Admin's, at a Practice that has the Flag on and assistants allowed.
//
// Whatever stands in the way, refuse writes one answer, which asks the
// assistant to have the person connect again. That takes the person to the
// app, where the reason is on the screen: a second factor to set up, Terms to
// accept, or a Practice they have left. serve reports false to have refuse
// answer too.
func (s service) behind(credential func(*http.Request) string, refuse http.HandlerFunc, serve served) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hash := hashOf(credential(r))
		var conn connection
		isServed := false
		enter := staffauth.Enter(s.db, func(w http.ResponseWriter, r *http.Request) (staffauth.Entry, bool) {
			return s.credentialOf(w, r, hash, &conn)
		})
		inner := staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
			if !staffauth.HoldsAny(c.Reader, staffauth.OwnerAndAdmin) {
				return
			}
			isOpen, err := open(r.Context(), c.Tx, c.PracticeID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			if !isOpen {
				return
			}
			token, err := readToken(r.Context(), c.Tx, hash)
			if err != nil {
				// coverage:ignore reason: the token was found a moment ago in this transaction, so only a DB failure lands here
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			isServed = serve(w, r, c, conn, token)
		})

		held := authn.Hold(w)
		enter(inner).ServeHTTP(held, r)
		if !isServed && !held.Failed() {
			refuse(w, r)
			return
		}
		held.Release(w)
	})
}

// credentialOf opens the transaction and finds whose connection the token is
// for. It writes nothing for a token nobody holds: behind answers that.
func (s service) credentialOf(w http.ResponseWriter, r *http.Request, hash string, conn *connection) (staffauth.Entry, bool) {
	tx, err := s.db.BeginTx(r.Context(), nil)
	if err != nil {
		// coverage:ignore reason: DB connection failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return staffauth.Entry{}, false
	}
	entry := staffauth.Entry{Tx: tx}
	err = tx.QueryRowContext(r.Context(),
		`SELECT connection_id, practice_id, identity_uid, assistant, second_factor FROM assistant_connection_for_token($1)`, hash,
	).Scan(&conn.id, &entry.PracticeID, &entry.IdentityUID, &conn.assistant, &entry.SecondFactor)
	if err == nil {
		return entry, true
	}
	_ = tx.Rollback()
	if !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
	}
	return staffauth.Entry{}, false
}

// open reports whether the Practice may have an assistant at all.
func open(ctx context.Context, tx *sql.Tx, practiceID string) (bool, error) {
	allowed, err := isAllowed(ctx, tx, practiceID)
	return allowed && flag.Enabled(ctx, tx, flag.Assistants, practiceID), err
}

func isAllowed(ctx context.Context, tx *sql.Tx, practiceID string) (bool, error) {
	var isOff bool
	if err := tx.QueryRowContext(ctx, `SELECT assistants_off FROM practices WHERE id = $1`, practiceID).Scan(&isOff); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("assistant: read whether assistants are off: %w", err)
	}
	return !isOff, nil
}

func readToken(ctx context.Context, tx *sql.Tx, hash string) (presented, error) {
	token := presented{hash: hash}
	if err := tx.QueryRowContext(ctx,
		`SELECT kind, code_challenge, expires_at, spent_at FROM assistant_tokens WHERE token_hash = $1`, hash,
	).Scan(&token.kind, &token.challenge, &token.expiresAt, &token.spentAt); err != nil {
		// coverage:ignore reason: the token was found a moment ago in this transaction, so only a DB failure lands here
		return presented{}, fmt.Errorf("assistant: read token: %w", err)
	}
	return token, nil
}

func (t presented) isLive(kind tokenKind, now time.Time) bool {
	return t.kind == kind && now.Before(t.expiresAt)
}

// spend marks the token used and reports whether this request is the first to
// use it. The row lock decides between two at once.
func spend(ctx context.Context, tx *sql.Tx, token presented) (first bool, err error) {
	res, err := tx.ExecContext(ctx, `UPDATE assistant_tokens SET spent_at = $2 WHERE token_hash = $1 AND spent_at IS NULL`, token.hash, clock.Now(ctx))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("assistant: spend token: %w", err)
	}
	n, err := res.RowsAffected()
	return n == 1, err //nolint:wrapcheck // pgx always knows the count
}

// end is DoulaCloud ending a connection whose code or token someone else holds.
func end(ctx context.Context, c staffauth.Call, conn connection) error {
	if _, err := c.Tx.ExecContext(ctx, `DELETE FROM assistant_connections WHERE id = $1`, conn.id); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("assistant: end connection: %w", err)
	}
	diff, err := json.Marshal(map[string]string{activity.DiffKeyAssistant: string(conn.assistant), activity.DiffKeyConnectedStaffID: c.StaffID})
	if err != nil {
		// coverage:ignore reason: two strings always marshal
		return fmt.Errorf("assistant: marshal ending: %w", err)
	}
	return activity.Record(ctx, c.Tx, activity.Entry{ //nolint:wrapcheck // activity names its own failures
		PracticeID: c.PracticeID, SubjectKind: activity.SubjectPractice, SubjectID: c.PracticeID,
		Action: string(activity.ActionAssistantDisconnected), Diff: diff, Actor: activity.SystemActor(),
	})
}
