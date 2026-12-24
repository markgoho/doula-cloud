// Package medicaidbilling holds back the writes that reach a payer or the
// clearinghouse until the founder turns Medicaid billing on for the Practice
// (#4608).
package medicaidbilling

import (
	"context"
	"database/sql"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
)

// MsgOff is what a refused write says.
const MsgOff = "Medicaid billing isn't on for your Practice yet"

// On reports whether the Practice may bill Medicaid.
func On(ctx context.Context, tx *sql.Tx, practiceID string) bool {
	return flag.Enabled(ctx, tx, flag.MedicaidBilling, practiceID)
}

// Behind is ir for the writes the Flag holds back.
func Behind(ir *idempotency.Router) *idempotency.Router {
	return ir.Behind(flag.MedicaidBilling, func(next http.Handler) http.Handler {
		return staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
			if !On(r.Context(), c.Tx, c.PracticeID) {
				apierr.Write(w, http.StatusConflict, apierr.CodeMedicaidBillingOff, MsgOff, nil)
				return
			}
			next.ServeHTTP(w, r)
		})
	})
}
