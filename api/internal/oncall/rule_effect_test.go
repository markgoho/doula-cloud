package oncall_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/reqtest"
)

const (
	effectWeek39  = "?startRule=gestational_week&startWeek=39"
	effectGranted = "?startRule=attachment_granted"
)

func (e *env) ruleEffectURL(query string) string { return e.birthURL("/on-call-rule/effect" + query) }

func (e *env) ruleEffect(query string) oncall.RuleEffect {
	e.T.Helper()
	return reqtest.Expect[oncall.RuleEffect](e.T, http.MethodGet, e.ruleEffectURL(query), http.StatusOK, e.SignedIn)
}

func TestRuleEffect_IsTheWindowTheSaveWouldGive(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE engagement_attachments SET attached_at = '2026-06-01T16:00:00Z' WHERE engagement_id = $1`, e.Birth.ID)
	week, own, granted := 39, oncall.StartGestationalWeek, oncall.StartAttachmentGranted

	for _, tt := range []struct {
		name, query, start string
		save               oncall.RuleRequest
	}{
		{"a week of its own", effectWeek39, octTwentyThree, oncall.RuleRequest{StartRule: &own, StartWeek: &week}},
		{"the Practice's rule, from an override", "", windowStart, oncall.RuleRequest{}},
		{"the day a Doula took the birth", effectGranted, grantedOn, oncall.RuleRequest{StartRule: &granted}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			before := *e.panel().Window
			got := e.ruleEffect(tt.query)
			if got.Window == nil || *got.Window != (oncall.Window{Start: tt.start, End: windowEnd}) || got.NoWindowReason != "" {
				t.Fatalf("effect = %+v, want %s to %s", got, tt.start, windowEnd)
			}
			if after := *e.panel().Window; after != before {
				t.Fatalf("a preview moved the window from %+v to %+v", before, after)
			}

			e.putRule(tt.save, http.StatusOK)
			panel := e.panel()
			if *panel.Window != *got.Window {
				t.Errorf("saved window = %+v, want the previewed %+v", *panel.Window, *got.Window)
			}
			if panel.Rule.Practice != (oncall.Settings{StartRule: oncall.StartGestationalWeek, StartWeek: 37, GraceDays: 14}) {
				t.Errorf("rule.practice = %+v, want the Practice's own whatever the birth carries", panel.Rule.Practice)
			}
		})
	}
	if n := len(e.activityActors("on_call_rule_changed")); n != 3 {
		t.Errorf("rule entries = %d, want one for each save and none from a preview", n)
	}
}

func TestRuleEffect_SaysWhyThereWouldBeNoWindow(t *testing.T) {
	e := newEnv(t)

	e.Exec(`UPDATE engagements SET due_date = NULL WHERE id = $1`, e.Birth.ID)
	if got := e.ruleEffect(effectWeek39); got.Window != nil || got.NoWindowReason != oncall.NoWindowNoDueDate {
		t.Errorf("effect = %+v, want no window for want of a due date", got)
	}

	e.Exec(`UPDATE engagements SET status = 'completed', ending_reason = 'care_complete', birth_outcome = 'unknown' WHERE id = $1`, e.Birth.ID)
	if got := e.ruleEffect(effectWeek39); got.Window != nil || got.NoWindowReason != oncall.NoWindowCompleted {
		t.Errorf("effect = %+v, want no window because care ended", got)
	}

	e.Exec(`UPDATE engagements SET kind = 'postpartum' WHERE id = $1`, e.Birth.ID)
	reqtest.ExpectStatus(t, http.MethodGet, e.ruleEffectURL(effectWeek39), http.StatusConflict, e.SignedIn)
}

func TestRuleEffect_RefusesWhatTheWriteRefusesUnderTheSameKeys(t *testing.T) {
	e := newEnv(t)

	for _, tt := range []struct{ name, query, field, want string }{
		{"a week out of range", "?startRule=gestational_week&startWeek=12", fieldWeek, oncall.MsgStartWeekRange},
		{"a week that is not a number", "?startRule=gestational_week&startWeek=abc", fieldWeek, oncall.MsgStartWeekRange},
		{"a week with no rule", "?startWeek=39", fieldWeek, oncall.MsgWeekWithoutRule},
		{"an unknown rule", "?startRule=whenever", fieldRule, oncall.MsgUnknownStartRule},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got := reqtest.Expect[refusal](t, http.MethodGet, e.ruleEffectURL(tt.query), http.StatusBadRequest, e.SignedIn)
			if got.Message != oncall.MsgEffectNotShown || got.Details[tt.field] != tt.want {
				t.Errorf("refusal = %+v, want %q under %q", got, tt.want, tt.field)
			}
		})
	}

	unknown := e.PracticeURL("/engagements/00000000-0000-0000-0000-000000000000/on-call-rule/effect")
	reqtest.ExpectStatus(t, http.MethodGet, unknown, http.StatusNotFound, e.SignedIn)
}

func TestEngagementRule_OnlyAnOwnerOrAnAdminSetsOrPreviewsIt(t *testing.T) {
	e := newEnv(t)
	granted := oncall.StartAttachmentGranted
	body := reqtest.JSON(oncall.RuleRequest{StartRule: &granted})

	asDoula := e.As(e.Doula)
	reqtest.ExpectStatus(t, http.MethodPut, e.ruleURL(), http.StatusForbidden, asDoula, body)
	reqtest.ExpectStatus(t, http.MethodGet, e.ruleEffectURL(effectGranted), http.StatusForbidden, asDoula)
	if n := len(e.activityActors("on_call_rule_changed")); n != 0 || e.panel().Rule.Overridden {
		t.Fatalf("a refused write left %d entries and overridden = %t", n, e.panel().Rule.Overridden)
	}

	admin := e.Colleague(fixture.StaffName("Dee Admin"), fixture.Admin())
	asAdmin := e.As(admin)
	reqtest.ExpectStatus(t, http.MethodGet, e.ruleEffectURL(effectGranted), http.StatusOK, asAdmin)
	reqtest.ExpectStatus(t, http.MethodPut, e.ruleURL(), http.StatusOK, asAdmin, body)
	if actors := e.activityActors("on_call_rule_changed"); len(actors) != 1 || actors[0] != admin.ID {
		t.Errorf("actors = %v, want the Admin who made the change", actors)
	}
}
