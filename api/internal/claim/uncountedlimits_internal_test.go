package claim

import (
	"slices"
	"testing"

	"doula-cloud/api/internal/payerrates"
)

func TestUncountedLimits_AreTheProgramsOwnWords(t *testing.T) {
	arizona, _ := payerrates.Must().Medicaid("AZ")
	if got := uncountedLimits(arizona); len(got) == 0 || got[0] != arizona.Unmodeled[0].Text {
		t.Errorf("limits = %v, want Arizona's", got)
	}
	if got := uncountedLimits(payerrates.Payer{}); !slices.Equal(got, []string{}) {
		t.Errorf("limits = %v, want none", got)
	}
}
