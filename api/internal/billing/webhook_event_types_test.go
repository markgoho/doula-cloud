package billing_test

import (
	"slices"
	"testing"

	"doula-cloud/api/internal/billing"
)

func TestHandledEventTypes_AreTheCheckoutCompletionAndTheDisputes(t *testing.T) {
	if got, want := billing.HandledEventTypes(), []string{
		"checkout.session.completed", "charge.dispute.created", "charge.dispute.closed", "charge.dispute.funds_withdrawn",
	}; !slices.Equal(got, want) {
		t.Errorf("HandledEventTypes() = %v, want %v", got, want)
	}
}
