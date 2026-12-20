package payments

import (
	"testing"

	"doula-cloud/api/internal/paymentstanding"
)

// PaymentKind's constants are literals so the generated TypeScript can read
// them; this keeps them the names the SQL and paymentstanding use.
func TestPaymentKind_MatchesPaymentstanding(t *testing.T) {
	t.Parallel()
	for got, want := range map[PaymentKind]string{
		PaymentManual:   paymentstanding.KindManual,
		PaymentReversal: paymentstanding.KindReversal,
		PaymentRefund:   paymentstanding.KindRefund,
	} {
		if string(got) != want {
			t.Errorf("PaymentKind %q, want %q", got, want)
		}
	}
}
