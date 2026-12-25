package contracts

import (
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/contractnotice"
	"doula-cloud/api/internal/staffauth"
)

// PostTakeBackContractHandler turns engagement :engagementId's Sent Contract
// back into a Draft (#4718), so a mistake in it can be changed and the same
// Contract sent again. The Client can no longer read or sign it, and is
// emailed that it was taken back where a mail about it had reached them.
//
// What the send stamped, and the Client's first open of it, go with it: the
// Activity keeps who sent it, who opened it and who took it back. The
// Contract's version moves (contracts_count_version), so a signature on the
// copy that was taken back is refused.
//
// Owner and Admin only, declared at the mount, as a void is. Must be mounted
// through idempotency.Router.ExemptGated.
func PostTakeBackContractHandler() apierr.Endpoint[ContractResponse] {
	return lockedContractHandler(func(w apierr.Reply[ContractResponse], r *http.Request, c staffauth.Call, ct contractRow) {
		if ok, refusal := TransitionTakeBack.Check(ct.Status); !ok {
			apierr.WriteError(w, refusal, http.StatusConflict)
			return
		}
		if _, err := c.Tx.ExecContext(r.Context(),
			`UPDATE contracts SET status = 'draft', sent_at = NULL, sent_by = NULL, opened_at = NULL WHERE id = $1`, ct.ID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionContractTakenBack, nil, activity.About(activity.DiffKeyContractID, ct.ID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := contractnotice.Queue(r.Context(), c.Tx, c.PracticeID, ct.ID, contractnotice.KindTakenBack, c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		back, ok := requireLockedContract(w, r, c.Tx, c.EngagementID)
		if !ok {
			// coverage:ignore reason: this transaction holds the row it has just written
			return
		}
		writeContract(w, r, c, http.StatusOK, contractBody(c.EngagementID, back))
	}, staffauth.Engagement())
}
