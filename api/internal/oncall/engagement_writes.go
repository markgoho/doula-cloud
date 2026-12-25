package oncall

import (
	"database/sql"
	"errors"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
)

// The refusals the per-Engagement writes own.
const (
	MsgNotABirth      = "Only a birth has an on-call window."
	MsgEngagementGone = "This Engagement can't be found"
)

// RuleRequest is an Engagement's own start rule. A null StartRule clears
// the override, and the Practice's rule applies again.
type RuleRequest struct {
	StartRule *StartRule `json:"startRule"`
	StartWeek *int       `json:"startWeek"`
}

// RuleResponse is the rule as stored, a value left out when there is none.
type RuleResponse struct {
	StartRule *StartRule `json:"startRule,omitzero"`
	StartWeek *int       `json:"startWeek,omitzero"`
}

// PutRuleHandler sets or clears an Engagement's own on-call start rule,
// overriding the Practice's. Owner and Admin only, declared at the
// mount: the Practice's rule is theirs to state, and so is a departure
// from it. Recorded in the Engagement's Activity log.
//
// Must be mounted behind staffauth.Middleware.
func PutRuleHandler() apierr.Endpoint[RuleResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[RuleResponse], r *http.Request, c staffauth.Call) {
		var req RuleRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if details := validateRule(req); len(details) > 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "We couldn't save the on-call rule.", details)
			return
		}

		var kind string
		var beforeRule sql.NullString
		var beforeWeek sql.NullInt64
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT kind::text, on_call_start_rule::text, on_call_start_week
			   FROM engagements WHERE id = $1 AND practice_id = $2 FOR UPDATE`,
			c.EngagementID, c.PracticeID,
		).Scan(&kind, &beforeRule, &beforeWeek)
		switch {
		case errors.Is(err, sql.ErrNoRows):
			apierr.WriteError(w, MsgEngagementGone, http.StatusNotFound)
			return
		case err != nil:
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		case kind != KindBirth:
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgNotABirth, nil)
			return
		}

		before := RuleRequest{StartWeek: intPtr(beforeWeek)}
		if beforeRule.Valid {
			rule := StartRule(beforeRule.String)
			before.StartRule = &rule
		}
		if !sameRule(before, req) {
			if !updateAndRecord(w, r, c, activity.ActionOnCallRuleChanged, map[string]RuleRequest{diffBefore: before, diffAfter: req},
				`UPDATE engagements SET on_call_start_rule = $2, on_call_start_week = $3 WHERE id = $1`,
				c.EngagementID, req.StartRule, req.StartWeek) {
				// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
				return
			}
		}
		w.JSON(http.StatusOK, RuleResponse(req))
	}, staffauth.EngagementID())
}

// validateRule is what is wrong with an Engagement's own start rule, by field.
func validateRule(req RuleRequest) map[string]string {
	details := map[string]string{}
	switch {
	case req.StartRule == nil && req.StartWeek != nil:
		details["startWeek"] = MsgWeekWithoutRule
	case req.StartRule == nil:
	case *req.StartRule == StartAttachmentGranted && req.StartWeek != nil:
		details["startWeek"] = MsgWeekWithoutRule
	case *req.StartRule == StartGestationalWeek:
		if req.StartWeek == nil || *req.StartWeek < minStartWeek || *req.StartWeek > maxStartWeek {
			details["startWeek"] = MsgStartWeekRange
		}
	case *req.StartRule != StartAttachmentGranted:
		details["startRule"] = MsgUnknownStartRule
	}
	return details
}

// updateAndRecord runs one on-call UPDATE and writes the Engagement ledger
// row for it on the same transaction, answering 500 itself and reporting
// false when either fails.
func updateAndRecord(w http.ResponseWriter, r *http.Request, c staffauth.Call, action activity.EngagementAction, diff any, query string, args ...any) bool {
	if _, err := c.Tx.ExecContext(r.Context(), query, args...); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), action, diff); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	return true
}

func sameRule(a, b RuleRequest) bool {
	return sameString((*string)(a.StartRule), (*string)(b.StartRule)) && sameInt(a.StartWeek, b.StartWeek)
}

func sameString(a, b *string) bool { return (a == nil) == (b == nil) && (a == nil || *a == *b) }
func sameInt(a, b *int) bool       { return (a == nil) == (b == nil) && (a == nil || *a == *b) }

func intPtr(v sql.NullInt64) *int {
	if !v.Valid {
		return nil
	}
	n := int(v.Int64)
	return &n
}
