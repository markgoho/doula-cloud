package claim

import (
	"slices"

	"doula-cloud/api/internal/payerrates"
)

// attachRules names, on each line, the rules behind its amount and its limits,
// and gives the Claim each of them once (#3703).
func (v *View) attachRules() {
	v.Rules = []payerrates.ShownRule{}
	for i := range v.Lines {
		l := &v.Lines[i]
		l.RuleIDs = []string{}
		for _, rule := range payerrates.RulesFor(l.PayerID, string(l.ServiceID), l.Region) {
			l.RuleIDs = append(l.RuleIDs, rule.ID)
			if !slices.ContainsFunc(v.Rules, func(r payerrates.ShownRule) bool { return r.ID == rule.ID }) {
				v.Rules = append(v.Rules, rule)
			}
		}
	}
}
