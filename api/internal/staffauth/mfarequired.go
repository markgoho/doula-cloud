package staffauth

import (
	"encoding/json/jsontext"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
)

// mfaRequiredRequest is PutMFARequiredHandler's body -- one boolean,
// PUT semantics (replace the switch's whole state).
type mfaRequiredRequest struct {
	Required bool `json:"required"`
}

// PutMFARequiredHandler lets a Practice Owner throw or clear "require
// MFA for all staff" (#606). RequireConfirmed guards it -- #606's brief:
// the cutover is immediate, no grace period, so the confirmation is what
// makes that fair, and the client is expected to have already shown the
// affected-Staff count from GetMFAImpactHandler before asking for it.
//
// Idempotent by construction: a retry with the same body reads the same
// current value, updates nothing, and records nothing new -- the audit
// row is written only when the value actually changes, the same
// "records an audit event only for an axis that actually changed" rule
// UpdateMembershipHandler already follows.
//
// Owner-only is declared at the mount, not checked here (#1028,
// following #970, #990 and #1016): this handler no longer calls
// RequireOwner, because an Admin or a Doula is refused by the gate
// before it runs. Widening or narrowing this route means editing its
// role list in mount.go.
func PutMFARequiredHandler() apierr.Endpoint[apierr.NoBody] {
	return apierr.Bind[apierr.NoBody](Handler(func(w http.ResponseWriter, r *http.Request, c Call) {
		tx, practiceID := c.Tx, c.PracticeID

		var req mfaRequiredRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}

		var before, billing bool
		if err := tx.QueryRowContext(r.Context(),
			`SELECT p.require_mfa_for_all_staff, `+practiceSentTransactionSQL+` FROM practices p WHERE p.id = $1`, practiceID,
		).Scan(&before, &billing); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if billing && !req.Required {
			apierr.WriteError(w, "This Practice has sent an eligibility check or claim, so two-factor authentication stays on for every Staff member.", http.StatusConflict)
			return
		}

		if before != req.Required {
			if _, err := tx.ExecContext(r.Context(),
				`UPDATE practices SET require_mfa_for_all_staff = $1 WHERE id = $2`,
				req.Required, practiceID,
			); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}

			action := string(activity.ActionMFARequiredDisabled)
			if req.Required {
				action = string(activity.ActionMFARequiredEnabled)
			}
			actorStaffID := c.StaffID
			if err := activity.Record(r.Context(), tx, activity.Entry{
				PracticeID:  practiceID,
				SubjectKind: activity.SubjectPractice,
				SubjectID:   practiceID,
				Action:      action,
				Diff:        jsontext.Value("{}"),
				Actor:       activity.StaffActor(actorStaffID),
			}); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		w.WriteHeader(http.StatusNoContent)
	}, Confirmed()))
}

// MFAImpactResponse is GetMFAImpactHandler's body. Required carries the
// effective value alongside the count, so this one read is enough for
// the settings screen to render both the toggle's state and what
// throwing it would do -- nothing else exposes
// require_mfa_for_all_staff to the app. Billing is true when the
// Practice has sent an eligibility check or a Claim; Required is then
// always true and no Owner can turn it off.
type MFAImpactResponse struct {
	Required            bool `json:"required"`
	Billing             bool `json:"billing"`
	WithoutSecondFactor int  `json:"withoutSecondFactor"`
}

// GetMFAImpactHandler reports how many of a Practice's Staff currently
// hold no enrolled second factor -- what PutMFARequiredHandler's
// confirmation states before an Owner throws the switch (#606's AC).
// Mounted Owner-only (staffauth.GatedRouter.Get's role declaration), so
// no further role check is needed here.
func GetMFAImpactHandler(accounts authn.AccountManager) apierr.Endpoint[MFAImpactResponse] {
	return HandlerOf(func(w apierr.Reply[MFAImpactResponse], r *http.Request, c Call) {
		tx, practiceID := c.Tx, c.PracticeID

		var switchOn, billing bool
		if err := tx.QueryRowContext(r.Context(),
			`SELECT p.require_mfa_for_all_staff, `+practiceSentTransactionSQL+` FROM practices p WHERE p.id = $1`, practiceID,
		).Scan(&switchOn, &billing); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		required := switchOn || billing

		// Every Staff member at the Practice, not only those the switch
		// would newly bar: an Owner with no factor is already refused
		// today, and belongs in "how many Staff it will affect" just as
		// much as a Doula the switch is about to newly bar.
		rows, err := tx.QueryContext(r.Context(),
			`SELECT s.identity_uid FROM staff s
			 JOIN practice_memberships pm ON pm.staff_id = s.id
			 WHERE pm.practice_id = $1`,
			practiceID,
		)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		defer func() { _ = rows.Close() }()

		var uids []string
		for rows.Next() {
			var uid string
			if err := rows.Scan(&uid); err != nil {
				// coverage:ignore reason: DB scan failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			uids = append(uids, uid)
		}
		if err := rows.Err(); err != nil {
			// coverage:ignore reason: DB iteration failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		count, err := accounts.CountWithoutSecondFactor(r.Context(), uids)
		if err != nil {
			// coverage:ignore reason: Admin SDK failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		w.JSON(http.StatusOK, MFAImpactResponse{Required: required, Billing: billing, WithoutSecondFactor: count})
	})
}
