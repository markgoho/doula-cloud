package claim

import (
	"testing"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/payerrates"
)

func TestInsuranceType_FilesMedicaidAndItsPlansAsMedicaidAndEveryOtherPayerAsOther(t *testing.T) {
	cases := map[payerrates.Kind]string{
		payerrates.KindMedicaid:    clearinghouse.InsuranceMedicaid,
		payerrates.KindManagedCare: clearinghouse.InsuranceMedicaid,
		payerrates.KindCommercial:  clearinghouse.InsuranceOther,
	}
	for kind, want := range cases {
		if got := insuranceType(kind); got != want {
			t.Errorf("insuranceType(%q) = %q, want %q", kind, got, want)
		}
	}
}
