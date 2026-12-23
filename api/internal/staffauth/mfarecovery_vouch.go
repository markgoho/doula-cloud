package staffauth

import (
	"database/sql"
	"errors"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/authtoken"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/mfarecoverymail"
	"doula-cloud/api/internal/tasknudge"

	"github.com/google/uuid"
)

const msgVouchForSelf = "You cannot send a recovery code for your own account. Ask another Owner, or use your saved recovery codes if you are the only Owner."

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
func VouchHandler(verifier authn.Verifier, enq tasknudge.Enqueuer) apierr.Endpoint[apierr.NoBody] {
	return apierr.Bind[apierr.NoBody](Handler(func(w http.ResponseWriter, r *http.Request, c Call) {
		tx, practiceID := c.Tx, c.PracticeID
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

		var targetIdentityUID string
		err := tx.QueryRowContext(r.Context(),
			`SELECT s.identity_uid FROM staff s
			 JOIN practice_memberships pm ON pm.staff_id = s.id
			 WHERE pm.practice_id = $1 AND pm.staff_id = $2`,
			practiceID, targetStaffID,
		).Scan(&targetIdentityUID)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, "no membership found for that staff member at this practice", http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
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
