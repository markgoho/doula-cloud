package contracts

import (
	"context"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/contractnotice"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/staffauth"
)

// msgRemindedToday is what a Staff member sees when a reminder is refused
// because the Client was already emailed about a Contract today (#2951):
// by a reminder, or by the Contract being sent.
const msgRemindedToday = "This Client was already emailed about a Contract today. You can send a reminder tomorrow."

// PostRemindContractHandler emails the Client of engagement :engagementId's
// Sent Contract a reminder, and pushes to her subscriptions the way a send
// does (#2951). It leaves the Contract Sent and records contract_reminded
// against the Engagement with the Staff member who asked, the act. Whether
// the mail arrived is the outbox row's, which the Engagement reads back
// (#2978).
//
// A Client is emailed about a Contract at most once in a Practice day (the
// day the list reads, in the Practice's zone): a second reminder, or one on
// the day the Contract was sent, is refused 409 and writes nothing. Mail
// that dead-lettered never reached her and does not hold the day. The day
// is counted across all of her Contracts, and the check and the write sit
// behind one lock per Client, so two Staff pressing at once cannot both
// pass. Refused first, before any write: a Contract that is not Sent (which
// an erased Client's never is, #2990), a Client merged away, and a Client who
// cannot reach the portal.
// Declared staffauth.AnyStaff at the mount, as send is, and mounted
// through idempotency.Router.ReplayableGated, since a replay must not mail
// her again.
func PostRemindContractHandler(pusher push.Pusher) apierr.Endpoint[ContractResponse] {
	return contractHandler(func(w apierr.Reply[ContractResponse], r *http.Request, c staffauth.Call, ct contractRow) {
		if ok, refusal := TransitionRemind.Check(ct.Status); !ok {
			apierr.WriteError(w, refusal, http.StatusConflict)
			return
		}
		rule, err := remindRuleFor(r.Context(), c)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !rule.Can {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, rule.Refusal, nil)
			return
		}

		ctx := r.Context()
		if err := activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionContractReminded, nil, activity.About(activity.DiffKeyContractID, ct.ID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if err := contractnotice.Queue(ctx, c.Tx, c.PracticeID, ct.ID, contractnotice.KindReminder, c.StaffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		notifyClient(ctx, c.Tx, pusher, c.EngagementID)

		writeContract(w, r, c, http.StatusOK, contractBody(c.EngagementID, ct))
	}, staffauth.Engagement())
}

// remindRuleFor is the rule for this Contract's reminder. It first takes a
// transaction-scoped advisory lock keyed on the Client, so a second request
// for her waits for this one to commit and then sees its queued mail.
func remindRuleFor(ctx context.Context, c staffauth.Call) (remindRule, error) {
	zone, err := practicetimezone.Load(ctx, c.Tx, c.PracticeID)
	if err != nil {
		return remindRule{}, fmt.Errorf("contracts: load practice zone: %w", err)
	}
	t, err := sentTarget(ctx, c.Tx, c.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return remindRule{}, err
	}
	if _, err := c.Tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, "contract-remind:"+t.ClientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return remindRule{}, fmt.Errorf("contracts: lock client for reminder: %w", err)
	}
	rules, err := remindRules(ctx, c.Tx, []remindTarget{t}, zone)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return remindRule{}, err
	}
	return rules[t.ContractID], nil
}
