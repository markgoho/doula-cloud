package oncall_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/reqtest"
)

func practiceSettings(rule oncall.StartRule, week, grace int) oncall.PracticeSettings {
	return oncall.PracticeSettings{StartRule: rule, StartWeek: week, GraceDays: grace, ChangesAt: "08:00"}
}

func (e *env) putSettings(s oncall.PracticeSettings) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.settingsURL(), http.StatusOK, e.SignedIn, reqtest.JSON(s))
}

func (e *env) settings() oncall.PracticeSettings {
	e.T.Helper()
	return e.settingsRead().PracticeSettings
}

func (e *env) settingsRead() oncall.SettingsResponse {
	e.T.Helper()
	return reqtest.Expect[oncall.SettingsResponse](e.T, http.MethodGet, e.settingsURL(), http.StatusOK, e.SignedIn)
}

func (e *env) putRule(r oncall.RuleRequest, want int) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.ruleURL(), want, e.SignedIn, reqtest.JSON(r))
}

func TestSettings_AnOwnerReadsAndStatesTheRule(t *testing.T) {
	e := newEnv(t)

	if got := e.settings(); got != practiceSettings(oncall.StartGestationalWeek, 37, 14) {
		t.Fatalf("default settings = %+v, want 37 weeks, 14 days and 8:00 AM", got)
	}

	want := practiceSettings(oncall.StartAttachmentGranted, 37, 10)
	e.putSettings(want)
	e.putSettings(want)

	if got := e.settings(); got != want {
		t.Fatalf("settings = %+v, want %+v", got, want)
	}
	if n := e.count(`SELECT count(*) FROM activity WHERE subject_id = $1 AND action = 'practice_on_call_changed'`, e.Practice.ID); n != 1 {
		t.Fatalf("activity entries = %d, want 1 (a same-body retry records nothing)", n)
	}
}

func TestSettings_RefusesOutOfRangeValuesAndADoula(t *testing.T) {
	e := newEnv(t)

	got := reqtest.Expect[refusal](t, http.MethodPut, e.settingsURL(), http.StatusBadRequest, e.SignedIn,
		reqtest.JSON(practiceSettings("whenever", 12, 60)))
	for _, field := range []string{fieldRule, fieldWeek, "graceDays"} {
		if _, ok := got.Details[field]; !ok {
			t.Errorf("no refusal under %q: %v", field, got.Details)
		}
	}

	reqtest.ExpectStatus(t, http.MethodGet, e.settingsURL(), http.StatusForbidden, e.As(e.Doula))
}

func TestEngagementRule_OverridesAndClears(t *testing.T) {
	e := newEnv(t)

	week, rule := 39, oncall.StartGestationalWeek
	e.putRule(oncall.RuleRequest{StartRule: &rule, StartWeek: &week}, http.StatusOK)
	if panel := e.panel(); !panel.Rule.Overridden || panel.Rule.StartWeek != 39 || panel.Window.Start != octTwentyThree {
		t.Fatalf("panel = %+v, want a 39-week override opening 2026-10-23", panel)
	}

	e.putRule(oncall.RuleRequest{}, http.StatusOK)
	if panel := e.panel(); panel.Rule.Overridden || panel.Window.Start != windowStart {
		t.Fatalf("after clearing, panel = %+v, want the Practice's rule back", panel)
	}
	if n := len(e.activityActors("on_call_rule_changed")); n != 2 {
		t.Fatalf("rule entries = %d, want 2", n)
	}

	granted := oncall.StartAttachmentGranted
	got := reqtest.Expect[refusal](t, http.MethodPut, e.ruleURL(), http.StatusBadRequest, e.SignedIn,
		reqtest.JSON(oncall.RuleRequest{StartRule: &granted, StartWeek: &week}))
	if got.Details[fieldWeek] != oncall.MsgWeekWithoutRule {
		t.Fatalf("details = %v, want a week refused beside the grant-date rule", got.Details)
	}
}

func TestEngagementRule_RefusesAPostpartumEngagement(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE engagements SET kind = 'postpartum' WHERE id = $1`, e.Birth.ID)

	granted := oncall.StartAttachmentGranted
	e.putRule(oncall.RuleRequest{StartRule: &granted}, http.StatusConflict)

	if panel := e.panel(); panel.Window != nil || panel.NoWindowReason != oncall.NoWindowPostpartum {
		t.Fatalf("panel = %+v, want no window because it is postpartum", panel)
	}
}
