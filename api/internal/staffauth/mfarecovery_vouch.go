package staffauth

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/authtoken"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/mfarecoverymail"
	"doula-cloud/api/internal/tasknudge"

	"github.com/google/uuid"
)

const (
	msgVouchForSelf         = "You can't send a recovery code for your own account. Ask an owner of this Practice, or use your saved recovery codes if you're the only Owner."
	msgNothingToRecover     = "There is nothing to recover. This Staff member hasn't set up two-factor authentication, and can sign in with a password alone."
	msgSecondFactorUnproven = "DoulaCloud couldn't check whether this Staff member has two-factor authentication, so no recovery code was sent. Try again."
)

// holdsSecondFactor asks Identity Platform whether identityUID has a second
// factor enrolled now. A lost phone is still enrolled. It does not read
// hasEnrolledSecondFactor's row, which is missing for an enrollment whose
// POST /api/staff/mfa never arrived.
func holdsSecondFactor(ctx context.Context, accounts authn.AccountManager, identityUID string) (bool, error) {
	without, err := accounts.CountWithoutSecondFactor(ctx, []string{identityUID})
	if err != nil {
		return false, fmt.Errorf("staffauth: read second factor: %w", err)
	}
	return without == 0, nil
}

// memberSecondFactor resolves staffID's identity at the caller's Practice and
// whether it holds a second factor. It writes the refusal itself and returns
// ok=false for a person memberToActOn refuses, and for a check that failed.
func memberSecondFactor(w http.ResponseWriter, r *http.Request, c Call, accounts authn.AccountManager, staffID string) (identityUID string, enrolled, ok bool) {
	identityUID, ok = memberToActOn(w, r, c, staffID)
	if !ok {
		return "", false, false
	}
	enrolled, err := holdsSecondFactor(r.Context(), accounts, identityUID)
	if err != nil {
		log.Printf("staffauth: check a member's second factor: %v", err)
		apierr.WriteError(w, msgSecondFactorUnproven, http.StatusBadGateway)
		return "", false, false
	}
	return identityUID, enrolled, true
}

// MFARecoveryResponse is GetMFARecoveryHandler's body.
type MFARecoveryResponse struct {
	HasSecondFactor bool `json:"hasSecondFactor"`
}

// GetMFARecoveryHandler tells an Owner or an Admin whether a Staff member has a second
// factor for a recovery code to clear, so the member's page offers a code
// only then (#4180). Drawing only: VouchHandler asks again. It answers the
// same people about the same people as the vouch.
func GetMFARecoveryHandler(accounts authn.AccountManager) apierr.Endpoint[MFARecoveryResponse] {
	return HandlerOf(func(w apierr.Reply[MFARecoveryResponse], r *http.Request, c Call) {
		if _, enrolled, ok := memberSecondFactor(w, r, c, accounts, c.ID("staffId")); ok {
			w.JSON(http.StatusOK, MFARecoveryResponse{HasSecondFactor: enrolled})
		}
	}, PathID("Staff member", "staffId"))
}

// VouchHandler lets an Owner vouch for any other Staff member holding a
// Membership at her Practice, and an Admin for any who is not an Owner (#605 §4.2.1.3, #615's AC, and
// #4168 for why never herself): a single-use,
// 24-hour recovery code is minted for the target and delivered to the
// *voucher's own* address, never the target's -- she is a recovery
// contact, not someone clearing the factor herself. It requires both
// RequireConfirmed's client-signaled confirmation and
// RequireRecentAuth's genuine step-up re-authentication, since this is
// the one recovery path an already-signed-in person can trigger for
// someone else. Must be mounted behind staffauth.Middleware.
//
// Owner and Admin is declared at the mount, so a Doula is refused before
// this runs. requireRosterAuthority keeps the Owner role for an Owner.
func VouchHandler(verifier authn.Verifier, accounts authn.AccountManager, enq tasknudge.Enqueuer) apierr.Endpoint[apierr.NoBody] {
	return apierr.Bind[apierr.NoBody](Handler(func(w http.ResponseWriter, r *http.Request, c Call) {
		tx := c.Tx
		voucherStaffID := c.StaffID
		if !RequireRecentAuth(w, r, verifier, tx, voucherStaffID) {
			return
		}
		if !RequireConfirmed(w, r) {
			return
		}

		targetStaffID := c.ID("staffId")
		// Parsed, because the path may spell her own id in upper case.
		if uuid.MustParse(targetStaffID) == uuid.MustParse(voucherStaffID) {
			apierr.WriteError(w, msgVouchForSelf, http.StatusBadRequest)
			return
		}

		targetIdentityUID, enrolled, ok := memberSecondFactor(w, r, c, accounts, targetStaffID)
		if !ok {
			return
		}
		if !enrolled {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, msgNothingToRecover, nil)
			return
		}

		code, err := authtoken.MintCode(r.Context(), tx, targetIdentityUID, authtoken.PurposeStaffMFARecovery, mfarecoverymail.CodeLifetime, clock.Now(r.Context()))
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if _, err := tx.ExecContext(r.Context(),
			`INSERT INTO staff_mfa_recovery_vouches (token_hash, staff_id, vouched_by_staff_id) VALUES ($1, $2, $3)`,
			authtoken.Digest(code), targetStaffID, voucherStaffID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		var voucherIdentityUID string
		if err := tx.QueryRowContext(r.Context(), `SELECT identity_uid FROM staff WHERE id = $1`, voucherStaffID).Scan(&voucherIdentityUID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := mfarecoverymail.QueueVouchedCodeMail(r.Context(), tx, voucherIdentityUID, targetStaffID, code); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		tasknudge.Register(r.Context(), tasknudge.Fire(enq, tasknudge.MFARecoveryCode))

		w.WriteHeader(http.StatusNoContent)
	}, PathID("Staff member", "staffId")))
}

// endVouchedCodes ends every recovery code staffID holds unspent, for a
// person who has just become an Owner: a code an Admin asked for while the
// person was not one must not switch off an Owner's second factor (#4250).
func endVouchedCodes(ctx context.Context, tx *sql.Tx, staffID string) error {
	var identityUID string
	if err := tx.QueryRowContext(ctx, `SELECT identity_uid FROM staff WHERE id = $1`, staffID).Scan(&identityUID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: read the new owner's identity: %w", err)
	}
	if err := authtoken.InvalidateUnspent(ctx, tx, identityUID, authtoken.PurposeStaffMFARecovery); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: end vouched codes: %w", err)
	}
	return nil
}
