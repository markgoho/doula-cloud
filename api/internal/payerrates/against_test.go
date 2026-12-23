package payerrates_test

import (
	"slices"
	"testing"

	"doula-cloud/api/internal/payerrates"
)

func wantRules(t *testing.T, what string, got []payerrates.ShownRule, want ...string) {
	t.Helper()
	ids := []string{}
	for _, r := range got {
		ids = append(ids, r.ID)
		if r.Rule == "" {
			t.Errorf("%s: %s has no words of its own", what, r.ID)
		}
	}
	if !slices.Equal(ids, want) {
		t.Errorf("%s = %v, want %v", what, ids, want)
	}
}

func TestRateAndRegionRules_AreTheOnesThatSetTheAmount(t *testing.T) {
	wantRules(t, "rate", payerrates.RateRules(nyMedicaid, visits, upstate), "N3", "N5")
	wantRules(t, "region", payerrates.RegionRules(nyMedicaid, visits, upstate), "N6", "N7", "N8")
}

func TestRulesAgainst_NamesTheRulesACodeSpeaksAgainst(t *testing.T) {
	wantRules(t, "the limit", payerrates.RulesAgainst(nyMedicaid, visits, []string{"45", "119"}), "N10")
	wantRules(t, "the code for a Visit", payerrates.RulesAgainst(nyMedicaid, visits, []string{"181"}), "N1")
	wantRules(t, "the code for a birth", payerrates.RulesAgainst(nyMedicaid, births, []string{"181"}), "N2")
	wantRules(t, "a plan's limit", payerrates.RulesAgainst(fidelis, visits, []string{"119"}), "M4")
	wantRules(t, "a plan's limit, for a birth", payerrates.RulesAgainst(fidelis, births, []string{"119"}), "M4")
	wantRules(t, "a plan's code", payerrates.RulesAgainst(fidelis, visits, []string{"181"}), "M3")
	wantRules(t, "a plan's filing window", payerrates.RulesAgainst(fidelis, visits, []string{"29"}), "M5")
	wantRules(t, "the diagnosis", payerrates.RulesAgainst(nyMedicaid, visits, []string{"M76"}), "N19", "N20")
	wantRules(t, "a code no rule lists", payerrates.RulesAgainst(nyMedicaid, visits, []string{"27"}))
}

func TestPaysElsewhere_IsAnotherRegionsRate(t *testing.T) {
	payer, _ := payerrates.Must().Payer(nyMedicaid)
	for cents, want := range map[int64]bool{9375: true, 8437: false, 5000: false} {
		if got := payer.PaysElsewhere(visits, upstate, cents); got != want {
			t.Errorf("%d cents: elsewhere = %v, want %v", cents, got, want)
		}
	}
}
