package staffauth

import (
	"database/sql"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/tasknudge"
)

// IdentityResponse is who the signed-in identity is, before it holds a
// Practice (#3377): the address it signs in with, and the name a Staff
// row already holds for it.
//
// GET /api/staff/session answers the same question for a person with a
// Staff row, and 404s for one without -- which is exactly the person
// /no-practice sends to signup, so signup needs an answer that does not.
type IdentityResponse struct {
	Email     string `json:"email"`
	FirstName string `json:"firstName"`
	LastName  string `json:"lastName"`
}

// beginSignedIn is the opening both routes below repeat: the session
// cookie's transaction, and the address Identity Platform holds for the
// identity it names -- the one the ID token would have carried to a first
// signup (#614). It writes the refusal itself, and the caller owns the
// rollback of the transaction it returns.
func beginSignedIn(w http.ResponseWriter, r *http.Request, accounts authn.AccountManager, db *sql.DB) (tx *sql.Tx, verified authn.VerifiedToken, ok bool) {
	tx, uid, secondFactor, ok := authn.Begin(w, r, db, authn.TierStaff)
	if !ok {
		return nil, authn.VerifiedToken{}, false
	}
	account, err := accounts.GetAccount(r.Context(), uid)
	if err != nil {
		dbtx.Rollback(tx)
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, authn.VerifiedToken{}, false
	}
	return tx, authn.VerifiedToken{UID: uid, Email: account.Email, SecondFactor: secondFactor}, true
}

// signedIn runs fn on the transaction and identity beginSignedIn opens,
// rolling back whatever fn leaves uncommitted.
func signedIn(accounts authn.AccountManager, db *sql.DB, fn func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, verified authn.VerifiedToken)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tx, verified, ok := beginSignedIn(w, r, accounts, db)
		if !ok {
			return
		}
		defer dbtx.Rollback(tx)
		fn(w, r, tx, verified)
	})
}

// IdentityHandler reads the signed-in identity's address off Identity
// Platform, and its name off the Staff row when there is one. It reads the
// session cookie, so it answers only the person who holds one.
func IdentityHandler(accounts authn.AccountManager, db *sql.DB) apierr.Endpoint[IdentityResponse] {
	return apierr.Bind[IdentityResponse](signedIn(accounts, db, func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, verified authn.VerifiedToken) {
		out := IdentityResponse{Email: NormalizeAddress(verified.Email)}
		self, found, err := resolveSelf(r.Context(), tx, verified.UID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if found {
			out.FirstName, out.LastName = self.FirstName, self.LastName
		}
		apierr.WriteJSON(w, http.StatusOK, out)
	}))
}

// StartPracticeHandler is POST /api/staff/signup for a person who is
// already signed in (#3377): an identity that exists in Identity Platform
// and belongs to no Practice, sent to signup by /no-practice. Same body,
// same refusals and same Practice as signup; what differs is the
// credential. The browser dropped its Identity Platform credential at
// sign-in (#149), so the Bearer ID token signup reads is not there to
// send, and the session cookie stands in for it. The address is the
// account's own, never the body's.
//
// The new session replaces the one this request came with, and carries
// the second-factor fact that session held.
func StartPracticeHandler(accounts authn.AccountManager, db *sql.DB, enq tasknudge.Enqueuer) apierr.Endpoint[SignupResponse] {
	return apierr.Bind[SignupResponse](signedIn(accounts, db, func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, verified authn.VerifiedToken) {
		createPractice(w, r, tx, enq, verified, true)
	}))
}
