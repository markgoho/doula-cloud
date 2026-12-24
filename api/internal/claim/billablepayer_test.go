package claim

import (
	"testing"

	"doula-cloud/api/internal/payerrates"
)

func TestBillablePayer_LeavesOutAPayerWithALimitTheCheckDoesNotCount(t *testing.T) {
	capped := func(per payerrates.Period) payerrates.File {
		limit := payerrates.Limit{Kind: payerrates.KindCount, Max: 8, Per: per}
		return payerrates.File{Payers: []payerrates.Payer{{
			ID: "medicaid-xx", Name: "XX Medicaid", Kind: payerrates.KindMedicaid, Jurisdiction: "XX",
			Clearinghouse: &payerrates.Clearinghouse{Claims: "x"},
			Services:      []payerrates.Service{{ID: string(serviceVisit), Unit: "visit", Limits: []payerrates.Limit{limit}}},
		}}}
	}
	if _, ok := billablePayer(capped(payerrates.PerPregnancy), "medicaid_ffs", "XX", ""); !ok {
		t.Error("a payer whose limits are all counted is not billable")
	}
	payer, ok := billablePayer(capped(payerrates.PerYear), "medicaid_ffs", "XX", "")
	if ok {
		t.Error("a payer with a yearly limit is billable")
	}
	if payer.Name != "XX Medicaid" {
		t.Errorf("payer = %q, want its name for the screen that says why", payer.Name)
	}
}
