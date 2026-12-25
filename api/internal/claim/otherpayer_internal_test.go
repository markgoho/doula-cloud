package claim

import (
	"testing"

	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/visit"
)

func TestNewLine_NeedsWhatThePayerTakes(t *testing.T) {
	whole := func() payerrates.Payer {
		return payerrates.Payer{
			ID: "medicaid-xx", Diagnoses: &payerrates.Diagnoses{Pregnancy: "Z33.1", Postpartum: "Z39.2"},
			Services:        []payerrates.Service{{ID: string(serviceVisit), Codes: []string{"99199"}, Unit: "visit"}},
			PlacesOfService: []payerrates.PlaceOfService{{Visit: string(visit.PlaceHome), Code: "12"}},
		}
	}
	after := billed{service: serviceVisit, date: "2027-03-10", isPostpartum: true, place: visit.PlaceHome}

	line, ok := newLine(engagementFacts{}, whole(), periodRow{}, visitRow{}, after)
	if !ok || line.DiagnosisCode != "Z39.2" || line.ProcedureCode != "99199" {
		t.Fatalf("line = %+v, %v, want the payer's own codes", line, ok)
	}
	for name, without := range map[string]func(*payerrates.Payer){
		"the service":     func(p *payerrates.Payer) { p.Services = nil },
		"a code":          func(p *payerrates.Payer) { p.Services[0].Codes = nil },
		"diagnosis codes": func(p *payerrates.Payer) { p.Diagnoses = nil },
		"the place":       func(p *payerrates.Payer) { p.PlacesOfService = nil },
	} {
		payer := whole()
		without(&payer)
		if line, ok := newLine(engagementFacts{}, payer, periodRow{}, visitRow{}, after); ok {
			t.Errorf("without %s: line = %+v, want none", name, line)
		}
	}
}

func TestReviewTakes_NoClaimAtAPayerWithNoReview(t *testing.T) {
	takes, err := reviewTakes(t.Context(), nil, payerrates.Payer{}, statusInput{})
	if err != nil || takes {
		t.Fatalf("takes = %v, %v", takes, err)
	}
}

func TestLoadLate_APayerWhoseReasonsAllGoElectronicallyAsksForNoPaper(t *testing.T) {
	late := Late{Reasons: []LateReason{{Code: "8"}}}
	if err := late.addPaper(t.Context(), nil, payerrates.LateClaims{}, statusInput{}); err != nil || late.Paper != nil {
		t.Fatalf("paper = %+v, %v", late.Paper, err)
	}
}
