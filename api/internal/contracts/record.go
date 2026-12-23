package contracts

import (
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
)

// stampTransition moves ct to status with stamp, which names the instant
// and the Staff member the move is stamped with, and records action. It
// writes the refusal and returns false when either write fails.
func stampTransition(w http.ResponseWriter, r *http.Request, c staffauth.Call, ct contractRow, stamp string, status Status, action activity.EngagementAction) bool {
	if _, err := c.Tx.ExecContext(r.Context(), stamp, string(status), clock.Now(r.Context()), c.StaffID, ct.ID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	// jscpd:ignore-start -- the refusal each handler writes after its own record
	if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), action, nil, activity.About(activity.DiffKeyContractID, ct.ID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	// jscpd:ignore-end
	return true
}
