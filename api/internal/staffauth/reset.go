package staffauth

import (
	"database/sql"
	"errors"
	"net/http"
	"unicode/utf8"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authmail"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/authtoken"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/tasknudge"
)

// minPasswordLength mirrors Identity Platform's own minimum -- rejecting
// a too-short password here means SpendResetHandler never has to
// distinguish "the Admin SDK rejected this" from any other failure of
// SetPassword; only length is checked server-side, and only here.
const minPasswordLength = 15

// RequestResetRequest is the body of a password-reset request: the
// address to send a reset link to.
type RequestResetRequest struct {
	Email string `json:"email"`
}

// RequestResetHandler starts a Staff password reset. Public and
// unauthenticated -- a person who forgot her password holds no
// credential to present -- and answers identically whether or not the
// address names an account: #168 named account-enumeration oracles as a
// class to refuse, and this is the same class. Rate limiting (#602) is
// applied by the route table, keyed on this request's own email field
// (ratelimit.JSONFieldRule) since there is no Bearer token or session to
// key on this early.
func RequestResetHandler(accounts authn.AccountManager, db *sql.DB, enq tasknudge.Enqueuer) apierr.Endpoint[apierr.NoBody] {
	return apierr.Bind[apierr.NoBody](http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req RequestResetRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		address := NormalizeAddress(req.Email)
		if address == "" {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldEmail, MsgOwnAddressNeeded)
			return
		}

		uid, err := accounts.GetAccountByEmail(r.Context(), address)
		if errors.Is(err, authn.ErrAccountNotFound) {
			// Identical response to the address-exists branch below --
			// nothing here may tell a caller whether an account exists. The
			// nudge has nothing to send; it is here so its time is spent on
			// both branches.
			w.WriteHeader(http.StatusAccepted)
			tasknudge.Fire(enq, tasknudge.StaffTokenMail)(r.Context())
			return
		}
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		queueLinkAndAccept(w, r, tx, enq, uid, authtoken.PurposeStaffPasswordReset, authmail.ResetLinkLifetime, authmail.KindPasswordReset)
	}))
}

// SpendResetRequest is the body of a password-reset spend: the token
// from the emailed link, and the new password.
type SpendResetRequest struct {
	Token       string `json:"token"`
	NewPassword string `json:"newPassword"`
}

// SpendResetHandler turns a reset link into a new password. Public,
// pre-account, and reads no Bearer token: the person spending it has, by
// definition, forgotten her credential, so the link's own token is the
// whole proof, the same shape SpendVerificationHandler and
// offer.ReadHandler's pre-account read use.
//
// This deliberately does not mint a session -- Identity Platform's own
// reset does not sign you in either, and one that did would walk
// straight past #167's enforced MFA. It does end every existing session
// for the identity (endAllSessionsAndNotify, shared with
// EndSessionsHandler), because a password only a compromised session
// away from being reset is not meaningfully reset at all.
func SpendResetHandler(accounts authn.AccountManager, db *sql.DB) apierr.Endpoint[apierr.NoBody] {
	return apierr.Bind[apierr.NoBody](http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		req, ok := authtoken.DecodeSpend(w, r, func(q *SpendResetRequest) *string { return &q.Token })
		if !ok {
			return
		}
		if utf8.RuneCountInString(req.NewPassword) < minPasswordLength {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "newPassword", MsgPasswordTooShort)
			return
		}
		// #1539: before the token is spent, so a refused password leaves the
		// link usable for a second try.
		if isPasswordTooCommon(req.NewPassword) {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "newPassword", MsgPasswordTooCommon)
			return
		}

		tx, ok := dbtx.Begin(w, r, db)
		if !ok {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
			return
		}
		defer dbtx.Rollback(tx)

		uid, ok := authtoken.SpendOrRefuse(w, r, tx, req.Token, authtoken.PurposeStaffPasswordReset, clock.Now(r.Context()))
		if !ok {
			return
		}

		if err := accounts.SetPassword(r.Context(), uid, req.NewPassword); err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if err := endAllSessionsAndNotify(r.Context(), tx, uid); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		dbtx.CommitWith(w, tx, http.StatusNoContent)
	}))
}
