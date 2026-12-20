package payerenrollment

import (
	"slices"
	"testing"
)

// TransactionType's constants are literals so the generated TypeScript can
// read them; this keeps them the four transactions an enrollment covers.
func TestTransactionType_MatchesTransactionTypes(t *testing.T) {
	t.Parallel()
	got := []string{
		string(TransactionEligibility),
		string(TransactionClaimStatus),
		string(TransactionClaims),
		string(TransactionRemittance),
	}
	if !slices.Equal(got, TransactionTypes) {
		t.Errorf("TransactionType constants = %v, want %v", got, TransactionTypes)
	}
}
