package superbill

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
)

// MsgNotVoidable is the refusal of a void of a Superbill that is a draft or
// already voided.
const MsgNotVoidable = "Only an issued Superbill can be voided."

// MsgVoidReasonRequired is the refusal of a void with no reason.
const MsgVoidReasonRequired = "A reason is required to void a Superbill."

// MsgVoidReasonTooLong is the refusal of a reason past MaxVoidReasonRunes.
const MsgVoidReasonTooLong = "The reason is too long."

// DetailReason is the key a void refusal's details carry for the reason field.
const DetailReason = "reason"

// MaxVoidReasonRunes is the longest reason a void takes.
const MaxVoidReasonRunes = 500

// VoidRequest is the reason an Owner or an Admin gives for voiding.
type VoidRequest struct {
	Reason string `json:"reason"`
}

const diffLineCount = "lineCount"

// voidDiff names the Superbill by id, so the Staff feed can read its reason
// from the row while the row still holds one, and carries no free text.
func voidDiff(superbillID, reference string, totalCents int64, lineCount int) []byte {
	diff, err := json.Marshal(map[string]any{"superbillId": superbillID, "reference": reference, "totalCents": totalCents, diffLineCount: lineCount})
	if err != nil {
		// coverage:ignore reason: a map of strings and numbers always marshals cleanly
		return []byte("{}")
	}
	return diff
}

func refuseReason(w http.ResponseWriter, message, detail string) {
	apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, message, map[string]string{DetailReason: detail})
}

// VoidHandler voids an issued Superbill: it stamps who, when and why, frees
// the lines' Visits for another draft, and writes an Activity entry. The
// reason lives on the Superbill only, so Erasure can blank it; the Activity
// diff carries no free text. It runs behind idempotency.Wrap, so a repeated
// key replays the first answer.
func VoidHandler() apierr.Endpoint[DraftView] {
	return staffauth.HandlerOf(func(w apierr.Reply[DraftView], r *http.Request, c staffauth.Call) {
		var req VoidRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		reason := strings.TrimSpace(req.Reason)
		switch {
		case reason == "":
			refuseReason(w, MsgVoidReasonRequired, "Say why this Superbill is being voided")
			return
		case utf8.RuneCountInString(reason) > MaxVoidReasonRunes:
			refuseReason(w, MsgVoidReasonTooLong, "Use 500 characters or fewer")
			return
		}
		ctx, tx := r.Context(), c.Tx
		if err := lockEngagement(ctx, tx, c.EngagementID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		status, ok := resolveDraft(w, r, c)
		if !ok {
			return
		}
		if status != StatusIssued {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgNotVoidable, nil)
			return
		}
		superbillID := c.ID("superbillId")
		if _, err := tx.ExecContext(ctx,
			`UPDATE superbill_lines SET live = false WHERE superbill_id = $1`, superbillID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		var reference string
		var total int64
		var lineCount int
		if err := tx.QueryRowContext(ctx,
			`SELECT s.reference, COALESCE(SUM(l.charge_cents), 0)::bigint, COUNT(l.id)::int
			   FROM superbills s LEFT JOIN superbill_lines l ON l.superbill_id = s.id
			  WHERE s.id = $1 GROUP BY s.id`, superbillID).Scan(&reference, &total, &lineCount); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE superbills SET status = 'voided', voided_at = $2, voided_by = $3, void_reason = $4 WHERE id = $1`,
			superbillID, clock.Now(ctx), c.StaffID, reason); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionSuperbillVoided, voidDiff(superbillID, reference, total, lineCount), activity.About(activity.DiffKeySuperbillID, superbillID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		writeView(ctx, w, tx, superbillID)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("Superbill", "superbillId"))
}
