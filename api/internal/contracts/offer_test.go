package contracts_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

// The tests in this file are #4389: a contractor may not read the rate card,
// and still drafts a Contract from what the Practice sells.

func (e *env) offer() contracts.ContractOffer {
	e.T.Helper()
	return reqtest.Expect[contracts.ContractOffer](e.T, http.MethodGet, e.contractURL("/offer"), http.StatusOK, e.SignedIn)
}

func TestGetContractOfferHandler_ContractorReadsWhatIsSold(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Contractor()), attachedToEngagement())
	if got := e.offer(); got != (contracts.ContractOffer{}) {
		t.Fatalf("offer with no rate = %+v, want nothing sold", got)
	}

	e.readyToDraft(mergeFieldProse)
	e.Exec(`INSERT INTO practice_postpartum_hours (practice_id, hourly_cents, overnight_hourly_cents) VALUES ($1, 4500, 5500)`, e.Practice.ID)

	if got, want := e.offer(), (contracts.ContractOffer{Price: true, Hour: true, Overnight: true}); got != want {
		t.Fatalf("offer = %+v, want %+v", got, want)
	}
	out := reqtest.Expect[contracts.ContractResponse](t, http.MethodPost, e.contractURL(""), http.StatusCreated, e.SignedIn)
	if out.AmountCents != nil {
		t.Fatalf("amountCents = %d, want none for a contractor", *out.AmountCents)
	}
}

func TestGetContractOfferHandler_UnattachedContractorNotFound(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Contractor()))

	reqtest.ExpectStatus(t, http.MethodGet, e.contractURL("/offer"), http.StatusNotFound, e.SignedIn)
}
