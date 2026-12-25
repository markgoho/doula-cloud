package staffauth

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authmail"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/authtoken"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/contact"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/tasknudge"
)

// fieldNewEmail is ChangeEmailRequest's own json tag, which every refusal
// about the address is written under.
const fieldNewEmail = "newEmail"

// The refusals a new account address can draw, in GOV.UK's wording
// (ADR-0021).
const (
	MsgNewEmailNeeded    = "Enter your new email address"
	MsgNewEmailMalformed = "Enter an email address in the correct format, like name@example.com"
	MsgNewEmailSame      = "Enter an email address that is different from your current one"
	MsgNewEmailInUse     = "This email address already has an account. Enter a different one."
)

// ChangeEmailRequest is the body of a Staff email change: the address to
// change to.
type ChangeEmailRequest struct {
	NewEmail string `json:"newEmail"`
}

// ChangeEmailHandler lets a signed-in Staff member change her account
// address. The write goes through the Admin SDK (UpdateUser(Email(...))),
// which also clears emailVerified -- ADR-0004/#613's account surface
// enumerates EmailVerified(true), Password, and Email as the only writes
// this ticket gives the BFF, "nothing else"; clearing the flag on an
// address change is a fourth one, added deliberately (recorded on #613,
// not silently) because the alternative -- an account Identity Platform
// still calls verified for an address nobody has ever proven -- is worse
// than the ticket's own account-enumeration reasoning. A changed address
// therefore goes back through verification the same way self-signup
// does: a fresh authtoken.Mint + authmail.QueueTokenMail for the *new*
// address, right alongside the notice to the old one.
//
// staff.email is kept in step with the Admin SDK write in the same
// transaction, closing the drift #614 found, and the *old* address is
// notified through the outbox (authmail.QueueEmailChangeNotice), never
// the new one: the old address's owner is who needs to know if she did
// not make this change.
//
// The Admin SDK write runs before any Postgres write, so a rejected
// change (a duplicate address, or the Admin SDK being unreachable) rolls
// back the whole request cleanly. The reverse is not true: the Admin SDK
// write cannot itself be rolled back, so a Postgres failure *after* it
// succeeds leaves staff.email stale against the account's real address --
// reproducing #614's drift rather than closing it, for as long as that
// row goes uncorrected. Outbox recipient resolution is unaffected (it
// reads the account live, never staff.email); only a stale roster read
// would show it.
//
// Guarded by RequireRecentAuth (#1650): whoever holds the address can reset
// the password, so an unlocked, signed-in browser must not be enough to move
// it. That step-up is also why an address in use is said plainly here, where
// the sign-in endpoints stay silent about it.
//
// Mounted outside the Practice-scoped middleware, like
// UpdateWorkStateHandler and RequestVerificationHandler: an email
// address is a fact about the person, not about a Membership.
func ChangeEmailHandler(verifier authn.Verifier, accounts authn.AccountManager, db *sql.DB, enq tasknudge.Enqueuer) apierr.Endpoint[apierr.NoBody] {
	return apierr.Bind[apierr.NoBody](authn.Handler(db, authn.TierStaff, func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, uid string) {
		var req ChangeEmailRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		newAddress := NormalizeAddress(req.NewEmail)
		if newAddress == "" {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldNewEmail, MsgNewEmailNeeded)
			return
		}
		if !contact.Email(newAddress) {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldNewEmail, MsgNewEmailMalformed)
			return
		}

		// #1182: this route used to reach Identity Platform first and
		// discover only afterwards, from a zero rows-affected on its own
		// UPDATE, that the caller had no `staff` row. That left her
		// login holding a changed, now-unverified address while the
		// Postgres side rolled back -- the Staff-only act performed for
		// a caller who is not a Staff member that #1024 is about, in a
		// second copy. The guard runs first now, so nothing outside this
		// transaction has moved when it refuses.
		self, ok := requireSelf(w, r, tx, uid)
		if !ok {
			return
		}

		if !RequireRecentAuth(w, r, verifier, tx, self.ID) {
			return
		}

		err := changeEmail(r.Context(), tx, accounts, self, uid, newAddress)
		switch {
		case errors.Is(err, errSameEmail):
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldNewEmail, MsgNewEmailSame)
			return
		case errors.Is(err, authn.ErrEmailInUse):
			apierr.WriteFieldError(w, http.StatusConflict, apierr.CodeConflict, fieldNewEmail, MsgNewEmailInUse)
			return
		case err != nil:
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		dbtx.CommitWith(w, tx, http.StatusNoContent)
		tasknudge.Fire(enq, tasknudge.StaffTokenMail)(r.Context())
	}))
}

var errSameEmail = errors.New("staffauth: the new address is the current one")

// changeEmail resolves the caller's current address, changes it via the
// Admin SDK, updates staff.email to match, records the change, and queues
// the old-address notice -- in that order, so a rejected Admin SDK write leaves neither
// Postgres row touched.
func changeEmail(ctx context.Context, tx *sql.Tx, accounts authn.AccountManager, self selfStaff, uid, newAddress string) error {
	current, err := accounts.GetAccount(ctx, uid)
	if err != nil {
		return fmt.Errorf("staffauth: read account: %w", err)
	}
	oldAddress := NormalizeAddress(current.Email)
	if oldAddress == newAddress {
		if self.Email == newAddress {
			return errSameEmail
		}
		// An earlier try moved the account and then failed here, so this
		// one finishes it.
		oldAddress = self.Email
	}

	if err := accounts.SetEmail(ctx, uid, newAddress); err != nil {
		return fmt.Errorf("staffauth: set account address: %w", err)
	}

	// staff_self_update (00044) is the same self-only, pre-Practice
	// window UpdateWorkStateHandler writes through, and
	// app.current_identity_uid -- the variable that policy reads -- was
	// set by requireSelf before this function was reached. The row is
	// named by the id that resolution returned rather than by
	// identity_uid again: there is no second lookup left to disagree
	// with the first, and no rows-affected branch standing in for a
	// guard that has already run.
	//
	// Naming the row by id rather than re-stating the identity_uid
	// predicate leans on staff_self_update (00044) admitting exactly the
	// row staff_self_visibility (00006) resolved -- both are scoped to
	// app.current_identity_uid in the window where no Practice is set,
	// so the id this UPDATE holds is by construction one 00044's own
	// USING clause admits. rls_test.go is where that stays true.
	if _, err := tx.ExecContext(ctx, `UPDATE staff SET email = $1 WHERE id = $2`, newAddress, self.ID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: set staff address: %w", err)
	}

	if _, err := tx.ExecContext(ctx,
		`INSERT INTO staff_email_events (staff_id, previous_email, email, actor_staff_id) VALUES ($1, $2, $3, $1)`,
		self.ID, oldAddress, newAddress); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: record address change: %w", err)
	}

	if err := authmail.QueueEmailChangeNotice(ctx, tx, uid, oldAddress); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: queue change notice: %w", err)
	}

	// The new address just lost its verified flag above, so it gets the
	// same fresh verification link self-signup sends -- otherwise she is
	// signed in, unverified, with no link mailed and nothing to click
	// until she finds the resend button on her own.
	verifyToken, err := authtoken.Mint(ctx, tx, uid, authtoken.PurposeStaffEmailVerification, authmail.VerificationLinkLifetime, clock.Now(ctx))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: mint verification link: %w", err)
	}
	if err := authmail.QueueTokenMail(ctx, tx, uid, authmail.KindEmailVerification, verifyToken); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: queue verification link: %w", err)
	}

	return nil
}

// redactOwnEmailEvents takes both addresses off every change staffID made
// and keeps who and when, inside a login deletion (ADR-0033).
func redactOwnEmailEvents(ctx context.Context, tx *sql.Tx, staffID string) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE staff_email_events SET previous_email = NULL, email = NULL WHERE staff_id = $1`, staffID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: redact own address changes: %w", err)
	}
	return nil
}
