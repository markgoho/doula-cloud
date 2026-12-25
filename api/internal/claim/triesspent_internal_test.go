package claim

import (
	"testing"

	"doula-cloud/api/internal/payerrates"
)

func TestTriesSpent_APayerThatStatesNoNumberGetsNoneOfNewYorks(t *testing.T) {
	payer := payerrates.Payer{Name: "Ohio Medicaid", Filing: &payerrates.Filing{CorrectionTries: 3}}

	if got, want := triesSpent(payer), "No corrections left. DoulaCloud's limit: 3 corrections of a Claim."; got != want {
		t.Fatalf("got %q, want %q", got, want)
	}
}
