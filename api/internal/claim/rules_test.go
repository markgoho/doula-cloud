package claim_test

import (
	"slices"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/payerrates"
)

func ruleOf(v claim.View, id string) (payerrates.ShownRule, bool) {
	at := slices.IndexFunc(v.Rules, func(r payerrates.ShownRule) bool { return r.ID == id })
	if at < 0 {
		return payerrates.ShownRule{}, false
	}
	return v.Rules[at], true
}

func TestView_NamesTheRulesBehindEachLine(t *testing.T) {
	e := newEnv(t)

	v := e.readyDraft()

	for _, l := range v.Lines {
		if len(l.RuleIDs) == 0 {
			t.Fatalf("line %s names no rule", l.LineID)
		}
		for _, id := range l.RuleIDs {
			if _, ok := ruleOf(v, id); !ok {
				t.Errorf("the line names %s and the Claim does not carry it", id)
			}
		}
	}
	if len(v.Rules) != len(slices.Compact(slices.Sorted(func(yield func(string) bool) {
		for _, r := range v.Rules {
			if !yield(r.ID) {
				return
			}
		}
	}))) {
		t.Error("the Claim carries a rule twice")
	}
	region, ok := ruleOf(v, "N6")
	if !ok || region.Backing != payerrates.BackingAnswered || region.Answers[0].AnsweredOn != "2026-12-17" {
		t.Errorf("rate region = %+v", region)
	}
}

func TestView_APlansRateIsNotShownAsTheStates(t *testing.T) {
	e := newEnv(t)
	e.onPlan(planFidelis, clearinghouse.TransactionRemittance)

	v := e.readyDraft()

	if _, isState := ruleOf(v, "N3"); isState {
		t.Error("the plan's line shows the state's rate")
	}
	if limits, ok := ruleOf(v, "M4"); !ok || limits.Backing != payerrates.BackingReading {
		t.Errorf("plan limits = %+v", limits)
	}
}
