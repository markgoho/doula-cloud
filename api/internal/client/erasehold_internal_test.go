package client

import (
	"testing"

	"doula-cloud/api/internal/payerrates"
)

func TestHoldEnd_NamesTheReasonAPersonCanActOnFirst(t *testing.T) {
	noPeriod := submittedClaim{payerID: "no-such-payer"}
	undecided := submittedClaim{payerID: "medicaid-ny", days: payerrates.ClaimDays{AwaitingPayment: true}}
	unmailed := submittedClaim{payerID: "medicaid-ny", days: payerrates.ClaimDays{AwaitingPayment: true}, unrecorded: true}

	tests := map[string]struct {
		claims []submittedClaim
		want   OpenReason
	}{
		"a payer that states no period":     {[]submittedClaim{noPeriod}, OpenNoPeriod},
		"a payer not finished with it":      {[]submittedClaim{noPeriod, undecided}, OpenPayerUndecided},
		"a mailing day nobody has recorded": {[]submittedClaim{noPeriod, undecided, unmailed}, OpenMailingUnrecorded},
		"no period, though no mailing day":  {[]submittedClaim{{payerID: "no-such-payer", unrecorded: true}}, OpenNoPeriod},
	}
	for name, tt := range tests {
		t.Run(name, func(t *testing.T) {
			until, reason := holdEnd(tt.claims)
			if until != "" || reason != tt.want {
				t.Errorf("holdEnd = %q, %q; want no day and %q", until, reason, tt.want)
			}
		})
	}
}
