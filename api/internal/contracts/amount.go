package contracts

import (
	"encoding/json/v2"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
)

// PutContractAmountRequest is PutContractAmountHandler's body: the new
// amount, in cents, to override a Contract's rate-card-derived amount
// to.
type PutContractAmountRequest struct {
	AmountCents int64 `json:"amountCents"`
}

// ContractAmountResponse is PutContractAmountHandler's body.
type ContractAmountResponse struct {
	AmountCents int64 `json:"amountCents"`
}

// PutContractAmountHandler lets a Practice Owner or Admin override the
// amount a Contract carries -- #967's AC: "An Owner or an Admin may
// override a Contract's amount for a Client whose situation is unusual.
// A Doula may not." Also sets amount_overridden (#968,
// 00098_contracts_reprice.sql), so practicerate.PutRateHandler's reprice
// pass leaves this Contract's amount alone from here on, and
// amount_changed_at, so GetContractHandler can surface when the amount
// last moved. Gated by TransitionOverrideAmount: only a Draft
// Contract's amount may be overridden, the same precondition every other
// merge-field edit already carries (TransitionEdit) -- once Sent or
// beyond, nothing about the Contract is editable through these routes,
// which satisfies #967's AC ("a signed Contract's amount never changes
// for any reason") with room to spare. Idempotent by construction, the
// same "records an audit event only when the value actually changes"
// rule PutRateHandler follows: a retry with the same amount writes
// nothing and records nothing new. Must be mounted behind
// staffauth.Middleware.
//
// Owner and Admin is declared at the mount, not checked here (#970): the
// handler no longer calls RequireOwnerOrAdmin, because a Doula is refused
// by the gate before this runs. Widening or narrowing this route means
// editing its ir.ExemptGated role list in mount.go, the same way
// PutTemplateHandler's Owner-only rule moved there.
func PutContractAmountHandler() apierr.Endpoint[ContractAmountResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ContractAmountResponse], r *http.Request, c staffauth.Call) {
		var req PutContractAmountRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if req.AmountCents <= 0 {
			apierr.WriteError(w, "amountCents must be a positive integer", http.StatusBadRequest)
			return
		}

		ct, ok := requireContract(w, r, c.Tx, c.EngagementID)
		if !ok {
			return
		}
		if ok, refusal := TransitionOverrideAmount.Check(ct.Status); !ok {
			apierr.WriteError(w, refusal, http.StatusConflict)
			return
		}

		if ct.AmountCents != req.AmountCents {
			if _, err := c.Tx.ExecContext(r.Context(),
				`UPDATE contracts SET amount_cents = $1, amount_overridden = true, amount_changed_at = now() WHERE id = $2`,
				req.AmountCents, ct.ID,
			); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}

			diffJSON, err := json.Marshal(activity.AmountDiff{AmountCentsBefore: ct.AmountCents, AmountCentsAfter: req.AmountCents})
			if err != nil {
				// coverage:ignore reason: marshal of a fixed, always-serializable struct never fails
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}

			if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionContractAmountOverridden, diffJSON, activity.About(activity.DiffKeyContractID, ct.ID)); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		apierr.WriteJSON(w, http.StatusOK, ContractAmountResponse(req))
	}, staffauth.Engagement())
}
