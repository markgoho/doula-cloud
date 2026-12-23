package claim

import (
	"testing"

	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/visit"
)

func TestCheckPlace_APayerThatNamesNoExceptionRefusesThePlace(t *testing.T) {
	payer := payerrates.Payer{PlacesOfService: []payerrates.PlaceOfService{
		{Visit: string(visit.PlaceVideoHome), Code: "10", NotFor: []string{string(serviceBirth)}, Because: "Not by video"}}}
	res := Result{}
	line := Line{LineID: "line"}

	checkPlace(&res, payer, billed{service: serviceBirth, place: visit.PlaceVideoHome}, &line)

	if len(res.Problems) != 1 || res.Problems[0].Code != CodePlaceNotPaid || res.Problems[0].Text != "Not by video" || line.ExceptionOptions != nil {
		t.Fatalf("problems = %+v, line = %+v", res.Problems, line)
	}
	if label := payer.ExceptionLabel("gone"); label != "gone" {
		t.Fatalf("label = %q", label)
	}
}
