package claimsagreement

import (
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/medicaidbilling"
	"doula-cloud/api/internal/staffauth"
)

// AcceptRequest names the versions the Owner read. The server records its
// own versions, never the request's: a mismatch means the page is stale.
type AcceptRequest struct {
	BAAVersion     string `json:"baaVersion"`
	ConsentVersion string `json:"consentVersion"`
}

// GetHandler answers the Practice's agreement status. Owner and Admin,
// declared at the mount.
func GetHandler() apierr.Endpoint[Status] {
	return staffauth.HandlerOf(func(w apierr.Reply[Status], r *http.Request, c staffauth.Call) {
		st, err := Read(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, st)
	})
}

// change writes one act when due says the status calls for it, then answers
// the status as it stands: an act the status does not call for records
// nothing and answers the same.
func change(w apierr.Reply[Status], r *http.Request, c staffauth.Call, due func(Status) bool, write func() error) {
	st, err := Read(r.Context(), c.Tx, c.PracticeID)
	if err == nil && due(st) {
		if err = write(); err == nil {
			st, err = Read(r.Context(), c.Tx, c.PracticeID)
		}
	}
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	w.JSON(http.StatusOK, st)
}

// AcceptHandler records the Owner accepting the agreement and consenting,
// in one act. Owner only, declared at the mount. Pressing it when the
// agreement stands and the consent is not withdrawn records nothing new;
// pressing it after a withdrawal gives the consent again and records both
// versions again.
func AcceptHandler() apierr.Endpoint[Status] {
	return staffauth.HandlerOf(func(w apierr.Reply[Status], r *http.Request, c staffauth.Call) {
		var req AcceptRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if req.BAAVersion != BAAVersion || req.ConsentVersion != ConsentVersion {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgStaleVersions, nil)
			return
		}
		change(w, r, c, func(st Status) bool { return !st.Accepted || st.ConsentWithdrawn }, func() error {
			return accept(r.Context(), c.Tx, r, c.PracticeID, c.StaffID)
		})
	})
}

// WithdrawHandler records the Owner withdrawing the consent for the
// clearinghouse to sign for the Practice. Owner only, declared at the
// mount. The agreement itself stands; a new Payer enrollment is refused
// until the Owner accepts again. Withdrawing a consent that is not given
// records nothing.
func WithdrawHandler() apierr.Endpoint[Status] {
	return staffauth.HandlerOf(func(w apierr.Reply[Status], r *http.Request, c staffauth.Call) {
		change(w, r, c, func(st Status) bool { return st.Accepted && !st.ConsentWithdrawn }, func() error {
			return withdraw(r.Context(), c.Tx, c.PracticeID, c.StaffID)
		})
	})
}

// Mount registers Billing setup's agreement (#3465). Owner and Admin read
// it; an Owner alone accepts and withdraws, declared here so the role is
// visible at the route table.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router) {
	g.Get("/api/practices/{practiceId}/billing-setup/agreement", staffauth.OwnerAndAdmin, GetHandler())
	medicaidbilling.Behind(ir).ExemptGated("POST /api/practices/{practiceId}/billing-setup/agreement",
		"state-guarded: when the agreement stands and the consent is not withdrawn, the press records nothing and answers the same status",
		false, staffauth.OwnerOnly, AcceptHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/billing-setup/signing-consent/withdraw",
		"state-guarded: when the consent is already withdrawn, or was never given, the press records nothing and answers the same status",
		false, staffauth.OwnerOnly, WithdrawHandler())
}
