package clearinghouse_test

import (
	"testing"

	"doula-cloud/api/internal/clearinghouse"
)

func TestClaimAcknowledgment_RejectedOnlyForAStatusThatReturnsTheClaimUnprocessed(t *testing.T) {
	status := func(category string) clearinghouse.ClaimAcknowledgment {
		return clearinghouse.ClaimAcknowledgment{Statuses: []clearinghouse.StatusMessage{{CategoryCode: "A1"}, {CategoryCode: category}}}
	}
	for category, want := range map[string]bool{"A2": false, "F1": false, "P1": false, "A3": true, "A4": true, "A6": true, "A7": true, "A8": true, "E0": true} {
		if got := status(category).Rejected(); got != want {
			t.Errorf("category %s: rejected = %v, want %v", category, got, want)
		}
	}
	if (clearinghouse.ClaimAcknowledgment{}).Rejected() {
		t.Error("an acknowledgment with no status was read as a rejection")
	}
}
