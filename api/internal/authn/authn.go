// Package authn owns the browser session: it reads the __session cookie
// off a request, verifies it against Postgres, renews it, and opens the
// request-scoped transaction the rest of the BFF runs in (see store.go
// and ADR-0004). GCP Identity Platform remains the identity provider,
// behind two small interfaces: Verifier (VerifyIDToken) and, since #613,
// AccountManager (reading and writing the account records Identity
// Platform still owns as credential store) -- both fakeable so HTTP
// handlers can be tested without a live Identity Platform project.
package authn

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	firebase "firebase.google.com/go/v4"
	"firebase.google.com/go/v4/auth"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
)

// SessionCookieName is the name of the session cookie Begin reads. It
// must be exactly this value: since #139 the deployed app reaches the
// BFF through a Firebase Hosting rewrite of /api/** to Cloud Run, and
// Hosting strips every incoming Cookie header on that hop except one
// named exactly "__session". Any other name fails only in production --
// local `vite dev` and the Playwright preview server both proxy /api
// without stripping anything. Defined here, rather than in package
// session, so this package's own credential-reading seam does not
// depend on session, which already depends on authn for the session
// store, Verifier, and BearerToken.
const SessionCookieName = "__session"

// SessionLifetime is how long a newly minted or renewed Staff session is
// valid for. #138 fixed this at 12 hours; #618/ADR-0026 keeps it for
// Staff deliberately -- they share a laptop at a birth center and read
// many people's health records, so the short session is the point, not
// an inconsistency with the Client lifetime below. It is both the
// session row's expiry window and the cookie's MaxAge, so the browser
// and Postgres agree on when a session ends.
const SessionLifetime = 12 * time.Hour

// PortalSessionLifetime is how long a newly minted or renewed Client
// portal session is valid for -- 30 days, rolling on every renewal
// exactly as a Staff session is (#618, ADR-0026). A Client uses the
// portal occasionally across a nine-month relationship, so a 12-hour
// session would mean "check your email" at nearly every visit -- the
// cost of a passwordless portal landing on the person least willing to
// pay it.
const PortalSessionLifetime = 30 * 24 * time.Hour

// SessionLifetimeFor is how long a session minted or renewed for
// identityUID is valid for, chosen from TierOf's namespace-prefix test
// rather than a column on `sessions` (ADR-0026: "the prefix is the
// namespace it was issued in", not a hint read alongside the value).
func SessionLifetimeFor(identityUID string) time.Duration {
	if TierOf(identityUID) == TierPortal {
		return PortalSessionLifetime
	}
	return SessionLifetime
}

// NewSessionCookie builds the *http.Cookie every session cookie -- newly
// minted or renewed -- is sent as, wrapping the session's token with the
// shared name, attributes, and lifetime as MaxAge. lifetime comes from
// SessionLifetimeFor, chosen per population (ADR-0026).
func NewSessionCookie(token string, lifetime time.Duration) *http.Cookie {
	return &http.Cookie{
		Name:     SessionCookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   int(lifetime.Seconds()),
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	}
}

// ExpiredSessionCookie is the cookie that tells a browser to drop its
// session, sent when every session the browser held has just ended.
func ExpiredSessionCookie() *http.Cookie {
	return &http.Cookie{
		Name:     SessionCookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	}
}

// BearerToken extracts the token from an HTTP Authorization header of the
// form "Bearer <token>". It returns ("", false) if the header is missing,
// malformed, or contains an empty token.
func BearerToken(r *http.Request) (string, bool) {
	const prefix = "Bearer "
	header := r.Header.Get("Authorization")
	if !strings.HasPrefix(header, prefix) {
		return "", false
	}
	token := strings.TrimPrefix(header, prefix)
	if token == "" {
		return "", false
	}
	return token, true
}

// Begin resolves the caller's session cookie, opens a transaction on db,
// and returns the transaction, the caller's UID, and whether that
// session carries a second factor (#606 -- read once here, off the
// session row, rather than re-derived per caller). The session
// cookie is the only credential it reads: since #151 no route behind
// Begin accepts a Bearer ID token, so no request on this path costs a
// network verify against Identity Platform. The three bootstrap
// endpoints, which run before a session exists, use BeginBootstrap
// instead. A cookie past half its life is renewed on the way through
// (#147). Begin writes the appropriate HTTP error (401 for a missing,
// invalid, ended, or expired session; 500 for a DB failure), rolls the
// transaction back, and returns ok=false if any step fails. Callers must
// ensure a returned transaction is rolled back or committed.
//
// population names the one this caller serves, and a session issued in
// the other one is refused here (#1024). Every call site has to name it
// to compile, which is what makes the check total rather than a rule
// each new route has to remember: `sessions` holds both populations'
// rows and TierOf is the only thing that tells them apart. Before this
// argument existed the only thing standing between a Client portal
// session and a /api/staff/* route was each handler happening to look
// its caller up in `staff` and find nothing -- fail-closed by accident,
// and POST /api/staff/verify-email/request, which looked nothing up,
// was the case that proved it.
//
// The credential is read, and renewed, on the pool before the
// transaction opens, so a request never holds two connections at once
// (#2432).
func Begin(w http.ResponseWriter, r *http.Request, db *sql.DB, population Tier) (*sql.Tx, string, bool, bool) {
	uid, secondFactor, ok := sessionCredential(w, r, db, population)
	if !ok {
		return nil, "", false, false
	}

	tx, ok := beginTx(w, r, db)
	if !ok {
		// coverage:ignore reason: DB connection failure, not exercised by unit tests
		return nil, "", false, false
	}

	return tx, uid, secondFactor, true
}

// Handler is the opening every route outside the Practice-scoped
// middleware repeats: Begin for the population, a rollback when fn
// returns without committing, and fn run on the open transaction and the
// signed-in person's uid. fn commits itself, with dbtx.Commit, when it
// has something to keep.
func Handler(db *sql.DB, population Tier, fn func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, uid string)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tx, uid, _, ok := Begin(w, r, db, population)
		if !ok {
			return
		}
		defer dbtx.Rollback(tx)
		fn(w, r, tx, uid)
	})
}

// BeginBootstrap is Begin for the endpoints that cannot read a session
// cookie because they run before the session they need exists: Staff
// signup, Staff invitation acceptance, Client portal invitation
// acceptance, and -- since #606 -- finishing a TOTP enrollment, which
// deliberately mints a fresh session from the just-enrolled token rather
// than trusting whatever session cookie the caller already holds. They
// read a Bearer ID token and verify it against Identity Platform, which
// costs a network round trip while the transaction is held open --
// acceptable at these seams because each is a once-per-person or
// once-per-enrollment event, not a per-request cost, and unacceptable
// everywhere else, which is why Begin no longer offers it. There is no
// cookie fallback: a caller with nothing to bootstrap has no reason to
// be here.
func BeginBootstrap(w http.ResponseWriter, r *http.Request, verifier Verifier, db *sql.DB) (*sql.Tx, VerifiedToken, bool) {
	tx, ok := beginTx(w, r, db)
	if !ok {
		// coverage:ignore reason: DB connection failure, not exercised by unit tests
		return nil, VerifiedToken{}, false
	}

	verified, ok := idTokenCredential(w, r, verifier)
	if !ok {
		_ = tx.Rollback()
		return nil, VerifiedToken{}, false
	}

	return tx, verified, true
}

// BootstrapHandler is Handler for the BeginBootstrap routes: a rollback when
// fn returns without committing, and fn run on the open transaction and the
// verified ID token.
func BootstrapHandler(verifier Verifier, db *sql.DB, fn func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, verified VerifiedToken)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tx, verified, ok := BeginBootstrap(w, r, verifier, db)
		if !ok {
			return
		}
		defer dbtx.Rollback(tx)
		fn(w, r, tx, verified)
	})
}

// beginTx opens the request-scoped transaction both entry points run
// their credential check inside, writing a 500 if the database cannot be
// reached at all.
func beginTx(w http.ResponseWriter, r *http.Request, db *sql.DB) (*sql.Tx, bool) {
	return dbtx.Begin(w, r, db)
}

// MsgInvalidSession is the one thing a caller is told when the __session
// cookie it presented is not a credential for the route it presented it
// to: it names no live session, or it names one issued in the other
// population. The two are deliberately indistinguishable, the same
// argument errNoSession's own comment makes about its three causes, and
// #1024 adds the fourth: telling a caller that her cookie is live but
// belongs to the other namespace discloses something she did not already
// prove by holding it, which is the rule eviction.go's header states.
const MsgInvalidSession = "Your session has ended. Sign in again."

// sessionCredential resolves the caller's identity from the __session
// cookie, for the population named. It writes a 401 and returns
// ok=false if the cookie is absent, names no live session, or names a
// session in the other population -- but a session the database could
// not be asked about is a 500, not a 401: an unreachable database must
// not read as "you are signed out". A verified session past half its
// life is renewed before this returns (see renewIfStale); a rejected one
// never is, which is why the tier check sits above renewIfStale rather
// than after Begin returns: a refused request must not walk away with a
// freshly extended cookie.
func sessionCredential(w http.ResponseWriter, r *http.Request, db *sql.DB, population Tier) (string, bool, bool) {
	cookie, err := r.Cookie(SessionCookieName)
	if err != nil {
		apierr.WriteError(w, "Sign in to continue", http.StatusUnauthorized)
		return "", false, false
	}

	// #773's decision for this call site: session expiry is product
	// behavior, not credential verification, so it reads clock.Now
	// rather than a bare time.Now(). A session must actually age across
	// a simulated jump for #762's harness to exercise renewal and
	// expiry at all -- unlike idTokenCredential below, which verifies a
	// Bearer token against Identity Platform's own real-time check and
	// deliberately reads no clock this package injects (see
	// FirebaseVerifier.VerifyIDToken's doc comment for that exemption).
	now := clock.Now(r.Context())
	uid, expiresAt, secondFactor, err := lookupSession(r.Context(), db, cookie.Value, now)
	if errors.Is(err, errNoSession) {
		apierr.WriteError(w, MsgInvalidSession, http.StatusUnauthorized)
		return "", false, false
	}
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", false, false
	}
	if TierOf(uid) != population {
		apierr.WriteError(w, MsgInvalidSession, http.StatusUnauthorized)
		return "", false, false
	}

	renewIfStale(w, r, db, cookie.Value, uid, expiresAt, now)
	return uid, secondFactor, true
}

// CurrentSession is the one read of the session cookie that takes either
// population and refuses nobody: found is false when the cookie is absent
// or names no live session. It renews on the way through, as Begin does.
// An error is a database failure, which a caller must not report as
// signed out.
func CurrentSession(w http.ResponseWriter, r *http.Request, db *sql.DB) (uid string, secondFactor, found bool, err error) {
	cookie, err := r.Cookie(SessionCookieName)
	if err != nil {
		//nolint:nilerr // http.ErrNoCookie is "nobody is signed in", not a failure
		return "", false, false, nil
	}

	now := clock.Now(r.Context())
	uid, expiresAt, secondFactor, err := lookupSession(r.Context(), db, cookie.Value, now)
	if errors.Is(err, errNoSession) {
		return "", false, false, nil
	}
	if err != nil {
		return "", false, false, err
	}

	renewIfStale(w, r, db, cookie.Value, uid, expiresAt, now)
	return uid, secondFactor, true, nil
}

// idTokenCredential resolves the caller's identity from a Bearer ID
// token, writing a 401 if the header is absent, malformed, or carries a
// token Identity Platform rejects.
func idTokenCredential(w http.ResponseWriter, r *http.Request, verifier Verifier) (VerifiedToken, bool) {
	idToken, ok := BearerToken(r)
	if !ok {
		apierr.WriteError(w, "Sign in to continue", http.StatusUnauthorized)
		return VerifiedToken{}, false
	}

	verified, err := verifier.VerifyIDToken(r.Context(), idToken)
	if err != nil {
		apierr.WriteError(w, "That sign-in didn't work. Sign in again.", http.StatusUnauthorized)
		return VerifiedToken{}, false
	}
	if RefuseOperatorToken(w, *verified) {
		return VerifiedToken{}, false
	}
	return *verified, true
}

// renewIfStale extends the session's expiry and re-sets the cookie when
// it is already past half its lifetime (#147), the lifetime itself
// chosen per population by SessionLifetimeFor (#618, ADR-0026). The
// token value does not change, so this is an UPDATE of one row plus a
// fresh MaxAge on the browser's copy -- no Bearer ID token is involved,
// which is what keeps renewal working now that #151 has removed the
// Bearer path from every route behind Begin.
//
// The UPDATE deliberately runs on the pool rather than the request's own
// transaction. Renewal is about the credential, not about whatever the
// handler goes on to do with it, and several handlers (the two
// SessionHandlers, which only read) never commit at all -- riding their
// transaction would send the browser a cookie with a fresh MaxAge while
// expires_at silently stayed put, which is the browser/Postgres
// divergence this design exists to remove. A failed UPDATE leaves the
// existing cookie in place: the session is still valid until its
// current expiry, and the next request past half life tries again.
func renewIfStale(w http.ResponseWriter, r *http.Request, q Querier, token, identityUID string, expiresAt, now time.Time) {
	lifetime := SessionLifetimeFor(identityUID)
	if !pastHalfLife(expiresAt, now, lifetime) {
		return
	}
	if err := renewSession(r.Context(), q, token, lifetime, now); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return
	}
	SetSessionCookies(w, NewSessionCookie(token, lifetime), identityUID)
}

// pastHalfLife reports whether a session expiring at expiresAt has less
// than half of a full lifetime left at now. It is written against the
// remaining time rather than a stored issue time on purpose: renewal
// moves expires_at and nothing else, so a midpoint computed from a fixed
// creation time would drift into the past and re-renew on every request.
func pastHalfLife(expiresAt, now time.Time, lifetime time.Duration) bool {
	return !now.Before(expiresAt.Add(-lifetime / 2))
}

// VerifiedToken is the identity a Verifier extracts from a valid ID
// token. Identity Platform provides identity only -- no custom claims --
// so the BFF still resolves authorization (which Practice/Client the
// caller may act as) from the database on every request. Email is the
// one reserved claim carried alongside the uid: ADR-0008 has Staff
// invitation acceptance compare the caller's *verified* address against
// the address the Owner invited, and only the identity provider can say
// what that address is. It is empty for an identity signed in through a
// provider that reports none, which accept treats as "cannot prove you
// are the invitee".
type VerifiedToken struct {
	UID   string
	Email string
	// AuthTime is when this ID token's underlying sign-in happened, not
	// when the token was issued or refreshed -- a cached token silently
	// refreshed an hour into a 12-hour session still reports the
	// original sign-in time. #615's step-up re-auth (staffauth.
	// RequireRecentAuth) is the one caller that reads it: it requires a
	// fresh Bearer token whose AuthTime is within a few minutes of now,
	// which only a real, just-completed sign-in can produce.
	AuthTime time.Time
	// SecondFactor reports whether this sign-in challenged a second
	// factor, read from the `firebase.sign_in_second_factor` claim
	// (#606). It describes the sign-in event, not enrollment -- but
	// Identity Platform challenges the second factor on every sign-in
	// once a person has enrolled one, so it is a sound proxy for "this
	// identity has MFA". The session store carries it forward onto the
	// session row at mint, because the cookie outlives this token.
	SecondFactor bool
	// Tenant is the token's `firebase.tenant` claim: empty for a Staff or
	// Client sign-in, set for one in the operator tenant (ADR-0062).
	Tenant string
}

// MsgOperatorToken refuses a token from the operator tenant (ADR-0062),
// which signs in to ops.doula.cloud and never to a Staff session.
const MsgOperatorToken = "You signed in with an operator account. Sign in at ops.doula.cloud instead."

// RefuseOperatorToken writes a 401 and returns true when verified carries
// a tenant. It reads the claim, never a verification failure: the default
// client verifies a tenant token, and the emulator's refusal is incidental.
func RefuseOperatorToken(w http.ResponseWriter, verified VerifiedToken) bool {
	if verified.Tenant == "" {
		return false
	}
	apierr.WriteError(w, MsgOperatorToken, http.StatusUnauthorized)
	return true
}

// Verifier checks an Identity Platform ID token. Session minting,
// verification, and revocation stay Postgres-side (store.go, ADR-0004);
// AccountManager (account.go) is the other half of what #613 widens
// Identity Platform's role to.
type Verifier interface {
	// VerifyIDToken checks a raw ID token and returns the identity it
	// carries, or an error if the token is missing, expired, malformed,
	// or not signed by the configured Identity Platform project. Used
	// only by the session-exchange endpoint and the bootstrap endpoints,
	// which run before a session exists.
	VerifyIDToken(ctx context.Context, idToken string) (*VerifiedToken, error)
}

// FirebaseVerifier verifies tokens via the GCP Identity Platform Admin
// SDK. Identity Platform is built on the Firebase Auth backend, so the
// Firebase Admin SDK for Go is Google's supported client for verifying
// its tokens.
type FirebaseVerifier struct {
	client *auth.Client
}

// NewFirebaseVerifier creates a FirebaseVerifier scoped to the given GCP
// project, using Application Default Credentials to authenticate to the
// Admin SDK.
func NewFirebaseVerifier(ctx context.Context, projectID string) (*FirebaseVerifier, error) {
	// coverage:ignore reason: requires real GCP credentials and network access, not exercised by unit tests
	app, err := firebase.NewApp(ctx, &firebase.Config{ProjectID: projectID})
	if err != nil {
		// coverage:ignore reason: requires real GCP credentials and network access, not exercised by unit tests
		return nil, fmt.Errorf("authn: init firebase app: %w", err)
	}

	// coverage:ignore reason: requires real GCP credentials and network access, not exercised by unit tests
	client, err := app.Auth(ctx)
	if err != nil {
		// coverage:ignore reason: requires real GCP credentials and network access, not exercised by unit tests
		return nil, fmt.Errorf("authn: init auth client: %w", err)
	}

	// coverage:ignore reason: requires real GCP credentials and network access, not exercised by unit tests
	return &FirebaseVerifier{client: client}, nil
}

// VerifyIDToken verifies idToken against Identity Platform and returns
// the caller's uid.
//
// #773 exemption: this reads no injected Clock, on purpose. #762 found
// that pointing a fake clock at token verification makes every sign-in
// fail -- the Admin SDK checks a token's freshness against real wall
// time inside itself, a check no value this codebase threads can reach,
// so simulating time here would only make the check wrong rather than
// simulated. sessionCredential (authn.go, above) is the call site that
// *does* read clock.Now, for exactly the opposite reason: session
// expiry is product behavior a simulation must age, while this is a
// third party's freshness check on a credential this codebase does not
// control the clock of.
func (v *FirebaseVerifier) VerifyIDToken(ctx context.Context, idToken string) (*VerifiedToken, error) {
	// coverage:ignore reason: requires a real Identity Platform token, not exercised by unit tests
	token, err := v.client.VerifyIDToken(ctx, idToken)
	if err != nil {
		// coverage:ignore reason: requires a real Identity Platform token, not exercised by unit tests
		return nil, fmt.Errorf("authn: verify id token: %w", err)
	}
	// Identity Platform types every reserved claim except the handful
	// auth.Token names as fields into Claims, so the email claim is a
	// map lookup with a comma-ok assertion, not a struct field. A
	// provider that reports no address leaves this empty rather than
	// failing the verify -- deciding what an address-less identity may
	// do belongs to the handler, not here.
	// coverage:ignore reason: requires a real Identity Platform token, not exercised by unit tests
	email, _ := token.Claims["email"].(string)
	// coverage:ignore reason: requires a real Identity Platform token, not exercised by unit tests
	return &VerifiedToken{UID: token.UID, Email: email, AuthTime: time.Unix(token.AuthTime, 0), SecondFactor: secondFactorClaim(token.Claims), Tenant: token.Firebase.Tenant}, nil
}

// secondFactorClaim reports whether claims carries a non-empty
// `firebase.sign_in_second_factor` -- the same comma-ok map lookup the
// email claim above uses, one level deeper: `firebase` is itself a map,
// present on every Identity Platform token, that
// token_verifier.go:302 leaves unstripped in Token.Claims.
func secondFactorClaim(claims map[string]any) bool {
	// coverage:ignore reason: requires a real Identity Platform token, not exercised by unit tests
	firebase, _ := claims["firebase"].(map[string]any)
	// coverage:ignore reason: requires a real Identity Platform token, not exercised by unit tests
	factor, _ := firebase["sign_in_second_factor"].(string)
	// coverage:ignore reason: requires a real Identity Platform token, not exercised by unit tests
	return factor != ""
}
