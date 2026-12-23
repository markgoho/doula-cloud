package staffauth

import (
	"context"
	"database/sql"
	"errors"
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
	msgVouchForSelf         = "You cannot send a recovery code for your own account. Ask another Owner, or use your saved recovery codes if you are the only Owner."
	msgNothingToRecover     = "There is nothing to recover. This Staff member has not set up two-factor authentication, and can sign in with a password alone."
	msgSecondFactorUnproven = "DoulaCloud could not check whether this Staff member has two-factor authentication, so no recovery code was sent. Try again."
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
// ok=false for a person with no Membership here, and for a check that failed.
func memberSecondFactor(w http.ResponseWriter, r *http.Request, c Call, accounts authn.AccountManager, staffID string) (identityUID string, enrolled, ok bool) {
	err := c.Tx.QueryRowContext(r.Context(),
		`SELECT s.identity_uid FROM staff s
		 JOIN practice_memberships pm ON pm.staff_id = s.id
		 WHERE pm.practice_id = $1 AND pm.staff_id = $2`,
		c.PracticeID, staffID,
	).Scan(&identityUID)
	if errors.Is(err, sql.ErrNoRows) {
		apierr.WriteError(w, "no membership found for that staff member at this practice", http.StatusNotFound)
		return "", false, false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", false, false
	}
	enrolled, err = holdsSecondFactor(r.Context(), accounts, identityUID)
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

// GetMFARecoveryHandler tells an Owner whether a Staff member has a second
// factor for a recovery code to clear, so the member's page offers a code
// only then (#4180). Drawing only: VouchHandler asks again. Owner-only at the
// mount, the same people who may vouch.
func GetMFARecoveryHandler(accounts authn.AccountManager) apierr.Endpoint[MFARecoveryResponse] {
	return HandlerOf(func(w apierr.Reply[MFARecoveryResponse], r *http.Request, c Call) {
		if _, enrolled, ok := memberSecondFactor(w, r, c, accounts, c.ID("staffId")); ok {
			w.JSON(http.StatusOK, MFARecoveryResponse{HasSecondFactor: enrolled})
		}
	}, PathID("staff", "staffId"))
}

// VouchHandler lets a Practice Owner vouch for any other Staff member
// holding a Membership at her Practice (#605 §4.2.1.3, #615's AC, and
// #4168 for why never herself): a single-use,
// 24-hour recovery code is minted for the target and delivered to the
// *Owner's own* address, never the target's -- she is a recovery
// contact, not someone clearing the factor herself. Owner-only (not
// Admin, matching #167's "the Owner throws the switch"), requires both
// RequireConfirmed's client-signaled confirmation and
// RequireRecentAuth's genuine step-up re-authentication, since this is
// the one recovery path an already-signed-in person can trigger for
// someone else. Must be mounted behind staffauth.Middleware.
//
// That Owner-only rule is declared at the mount, not checked here
// (#1028, following #970, #990 and #1016): this handler no longer calls
// RequireOwner, because an Admin or a Doula is refused by the gate
// before it runs. Widening or narrowing this route means editing its
// role list in mount.go.
func VouchHandler(verifier authn.Verifier, accounts authn.AccountManager, enq tasknudge.Enqueuer) apierr.Endpoint[apierr.NoBody] {
	return apierr.Bind[apierr.NoBody](Handler(func(w http.ResponseWriter, r *http.Request, c Call) {
		tx := c.Tx
		ownerStaffID := c.StaffID
		if !RequireRecentAuth(w, r, verifier, tx, ownerStaffID) {
			return
		}
		if !RequireConfirmed(w, r) {
			return
		}

		targetStaffID := c.ID("staffId")
		// Parsed, because the path may spell her own id in upper case.
		if uuid.MustParse(targetStaffID) == uuid.MustParse(ownerStaffID) {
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
			`INSERT INTO staff_mfa_recovery_vouches (token_hash, staff_id, owner_staff_id) VALUES ($1, $2, $3)`,
			authtoken.Digest(code), targetStaffID, ownerStaffID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		var ownerIdentityUID string
		if err := tx.QueryRowContext(r.Context(), `SELECT identity_uid FROM staff WHERE id = $1`, ownerStaffID).Scan(&ownerIdentityUID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := mfarecoverymail.QueueVouchedCodeMail(r.Context(), tx, ownerIdentityUID, targetStaffID, code); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		tasknudge.Register(r.Context(), tasknudge.Fire(enq, tasknudge.MFARecoveryCode))

		w.WriteHeader(http.StatusNoContent)
	}, PathID("staff", "staffId")))
}
