package payerrates_test

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/payerrates"
)

const (
	nyMedicaid = "medicaid-ny"
	fidelis    = "mmc-ny-fidelis"
	visits     = "perinatal"
	births     = "birth"
	upstate    = "rest-of-state"
	city       = "nyc"
	chargeID   = "N29"
)

func idsOf(rules []payerrates.ShownRule) []string {
	ids := []string{}
	for _, r := range rules {
		ids = append(ids, r.ID)
	}
	return ids
}

func TestAShownRuleSaysWhatBacksIt(t *testing.T) {
	checked := 0
	for _, payer := range payerrates.Must().Payers {
		if payer.Clearinghouse == nil {
			continue
		}
		for _, service := range payer.Services {
			for _, region := range payer.Regions {
				rules := payerrates.RulesFor(payer.ID, service.ID, region)
				if len(rules) == 0 {
					t.Errorf("%s %s in %s shows no rule", payer.ID, service.ID, region)
				}
				for _, r := range rules {
					checked++
					if r.Label == "" || r.Says == "" || len(r.Sources)+len(r.Answers) == 0 {
						t.Errorf("%s needs shown words and a source or an answer: %+v", r.ID, r)
					}
					for _, s := range r.Sources {
						if !isDate(s.CheckedOn) || !strings.HasPrefix(s.URL, "https://") {
							t.Errorf("%s cites %s, which no payer in rates.json lists with the day it was read", r.ID, s.URL)
						}
					}
					for _, a := range r.Answers {
						if !isDate(a.AnsweredOn) || a.From == "" || a.Text == "" {
							t.Errorf("%s rests on an answer with no day, sender or text", r.ID)
						}
					}
				}
			}
		}
	}
	if checked == 0 {
		t.Fatal("no payer a Claim goes to")
	}
}

func TestEveryRuleThatSetsAnAmountIsShown(t *testing.T) {
	for _, payer := range payerrates.Must().Payers {
		if payer.Clearinghouse == nil {
			continue
		}
		for _, r := range readInventory(t).Rules {
			for _, sets := range []string{".services.*.rates", ".services.*.limits", ".regionRule"} {
				if r.Shown == nil && payerrates.Touches(r.Facts, strings.ReplaceAll(payer.ID+sets, "*", visits)) {
					t.Errorf("%s sets an amount and has no shown words", r.ID)
				}
			}
		}
	}
}

func TestAShownRateSaysTheAmountsInTheRatesFile(t *testing.T) {
	payer, ok := payerrates.Must().Payer(nyMedicaid)
	if !ok {
		t.Fatal("no New York Medicaid")
	}
	for _, service := range payer.Services {
		says := payerrates.RulesFor(nyMedicaid, service.ID, upstate)[0].Says
		for _, rate := range service.Rates {
			amount := strings.TrimSuffix(fmt.Sprintf("$%d.%02d", rate.Cents/100, rate.Cents%100), ".00")
			if !strings.Contains(says, amount+" ") {
				t.Errorf("%s says %q, and rates.json holds %s", service.ID, says, amount)
			}
		}
	}
}

func TestRulesFor_FollowTheServiceTheRegionAndThePayer(t *testing.T) {
	for name, c := range map[string]struct {
		payer, service, region string
		want                   []string
	}{
		"a visit upstate":   {nyMedicaid, visits, upstate, []string{"N3", "N5", "N6", "N7", "N8", "N10", "N12", "N14", chargeID, "N45", "N47"}},
		"a birth in NYC":    {nyMedicaid, births, city, []string{"N4", "N5", "N6", "N7", "N10", "N15", "N15a", chargeID, "N45", "N47"}},
		"a visit on a plan": {fidelis, visits, upstate, []string{chargeID, "M2", "M4"}},
	} {
		t.Run(name, func(t *testing.T) {
			if got := idsOf(payerrates.RulesFor(c.payer, c.service, c.region)); !slices.Equal(got, c.want) {
				t.Errorf("rules = %v, want %v", got, c.want)
			}
		})
	}
	if got := idsOf(payerrates.ChargeRules()); !slices.Equal(got, []string{chargeID}) {
		t.Errorf("charge rules = %v", got)
	}
}

func TestAnInferredRuleIsShownAsAReading(t *testing.T) {
	backing := map[string]payerrates.Backing{}
	for _, r := range payerrates.RulesFor(nyMedicaid, visits, upstate) {
		backing[r.ID] = r.Backing
	}
	for _, r := range readInventory(t).Rules {
		got, isShown := backing[r.ID]
		want := map[string]payerrates.Backing{tagQuoted: payerrates.BackingStated, tagAnswered: payerrates.BackingAnswered}[r.Tag]
		if want == "" {
			want = payerrates.BackingReading
		}
		if isShown && got != want {
			t.Errorf("%s is %s and is shown as %s", r.ID, r.Tag, got)
		}
	}
	if backing["N6"] != payerrates.BackingAnswered || backing["N8"] != payerrates.BackingReading || backing["N3"] != payerrates.BackingStated {
		t.Errorf("backing = %v", backing)
	}
}

func TestParseShown_APageNoPayerListsHasNoDay(t *testing.T) {
	inventory := func(facts ...string) map[string]any {
		return map[string]any{
			"rules":   []any{map[string]any{"id": "X1", "source": "[XX]", "tag": tagInferred, "facts": facts, "shown": map[string]any{"as": "Rate", "says": "$1"}}},
			"sources": []any{map[string]any{"key": "XX", "by": "A payer", "title": "A page", "url": "https://example.test/page"}},
		}
	}
	for facts, hasDay := range map[string]bool{nyMedicaid + ".filing": false, nyMedicaid + ".regionRule.areas": true} {
		rules, err := payerrates.ParseShown(inventory(facts))
		if err != nil || len(rules) != 1 || isDate(rules[0].Sources[0].CheckedOn) != hasDay || rules[0].Sources[0].Title != "A payer, A page" {
			t.Errorf("%s: rules = %+v, %v, want a day: %v", facts, rules, err, hasDay)
		}
	}
	if _, err := payerrates.ParseShown(map[string]any{"rules": "none"}); err == nil {
		t.Error("an inventory of another shape was read")
	}
}
