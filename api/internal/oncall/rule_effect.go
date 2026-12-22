package oncall

import (
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
)

// RuleEffect is the window one birth would have under a typed start rule,
// or the reason it would have none.
type RuleEffect struct {
	Window         *Window        `json:"window,omitempty"`
	NoWindowReason NoWindowReason `json:"noWindowReason,omitempty"`
}

// GetRuleEffectHandler previews PutRuleHandler: the window the birth would
// have under the startRule and startWeek in the query, or under the
// Practice's rule where the query names none. Refuses what the write
// refuses, under the same keys. A read only; nothing is saved.
//
// Must be mounted behind staffauth.Middleware.
func GetRuleEffectHandler() apierr.Endpoint[RuleEffect] {
	return staffauth.HandlerOf(func(w apierr.Reply[RuleEffect], r *http.Request, c staffauth.Call) {
		typed := typedRule(r)
		if details := validateRule(typed); len(details) > 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, MsgEffectNotShown, details)
			return
		}

		read, ok := readOneEngagement(w, r, c)
		if !ok {
			return
		}
		if read.kind != KindBirth {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgNotABirth, nil)
			return
		}

		var effect RuleEffect
		if len(read.live) == 0 {
			_, effect.NoWindowReason = DeriveWindow(WindowInput{Kind: read.kind, Status: read.status})
		} else {
			rule := read.settings.rule
			if typed.StartRule != nil {
				rule.Start = *typed.StartRule
			}
			if typed.StartWeek != nil {
				rule.Week = *typed.StartWeek
			}
			effect.Window, effect.NoWindowReason = read.live[0].under(rule)
		}
		w.JSON(http.StatusOK, effect)
	}, staffauth.EngagementID())
}

// typedRule reads the start rule off the query, a value left out being none.
func typedRule(r *http.Request) RuleRequest {
	var typed RuleRequest
	query := r.URL.Query()
	if raw := query.Get("startRule"); raw != "" {
		rule := StartRule(raw)
		typed.StartRule = &rule
	}
	if raw := query.Get("startWeek"); raw != "" {
		week := wholeNumber(raw)
		typed.StartWeek = &week
	}
	return typed
}
