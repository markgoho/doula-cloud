package claim

import (
	"testing"

	"doula-cloud/api/internal/payerrates"
)

func TestResendOf_APayerThatWantsAReplacementGetsTheDeniedClaimsNumber(t *testing.T) {
	payer := payerrates.Payer{Name: "A plan", AfterDenial: &payerrates.AfterDenial{Send: payerrates.SendReplacement}}

	got := resendOf(payer, []decision{{verdict: verdictDenied, payerNumber: "TCN-2"}, {verdict: verdictDenied, payerNumber: "TCN-1"}})

	if got != (resend{frequency: FrequencyCorrection, payerNumber: "TCN-2"}) {
		t.Fatalf("resend = %+v", got)
	}
}
