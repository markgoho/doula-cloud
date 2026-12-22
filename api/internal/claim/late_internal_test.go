package claim

import (
	"context"
	"testing"

	"doula-cloud/api/internal/payerrates"
)

func TestLoadLate_APayerWithAWindowAndNoRuleForALateClaimOffersNoReason(t *testing.T) {
	payer := payerrates.Payer{Filing: &payerrates.Filing{TimelyDays: 30}}
	in := statusInput{lines: []Line{{ServiceDate: "2027-03-10"}}}

	late, err := loadLate(context.Background(), nil, payer, in, "2027-04-10")

	if err != nil || late == nil || len(late.Reasons) != 0 || late.EndedOn != "2027-04-09" {
		t.Fatalf("late = %+v, %v", late, err)
	}
	if _, field, message := late.answer(SendRequest{DelayReason: "8", DelayEndedOn: "2027-04-01"}, "2027-04-10"); field != fieldDelayReason || message == "" {
		t.Fatalf("refusal = %q, %q", field, message)
	}
}
