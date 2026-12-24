package contracts_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

// The tests in this file are #4389: a contractor may not read the rate card,
// and still drafts a Contract from what the Practice sells.

func (e *env) soldAs() contracts.ContractSoldAs {
	e.T.Helper()
	return reqtest.Expect[contracts.ContractSoldAs](e.T, http.MethodGet, e.contractURL("/sold-as"), http.StatusOK, e.SignedIn)
}

func TestGetContractSoldAsHandler_ContractorReadsWhatIsSold(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Contractor()), attachedToEngagement())
	if got := e.soldAs(); got != (contracts.ContractSoldAs{}) {
		t.Fatalf("sold as with no rate = %+v, want nothing sold", got)
	}

	e.readyToDraft(mergeFieldProse)
	e.Exec(`INSERT INTO practice_postpartum_hours (practice_id, hourly_cents, overnight_hourly_cents) VALUES ($1, 4500, 5500)`, e.Practice.ID)

	if got, want := e.soldAs(), (contracts.ContractSoldAs{Price: true, Hour: true, Overnight: true}); got != want {
		t.Fatalf("sold as = %+v, want %+v", got, want)
	}
	out := reqtest.Expect[contracts.ContractResponse](t, http.MethodPost, e.contractURL(""), http.StatusCreated, e.SignedIn)
	if out.AmountCents != nil {
		t.Fatalf("amountCents = %d, want none for a contractor", *out.AmountCents)
	}
}

func TestGetContractSoldAsHandler_UnattachedContractorNotFound(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Contractor()))

	reqtest.ExpectStatus(t, http.MethodGet, e.contractURL("/sold-as"), http.StatusNotFound, e.SignedIn)
}

// A rate change that reprices a Contract tells a contractor nothing.
func TestGetContractHandler_ContractorReadsNoRepricedAmount(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Contractor()), attachedToEngagement())
	e.seedDraft()
	e.Exec(`UPDATE contracts SET amount_cents = 234500, amount_changed_at = now() WHERE engagement_id = $1`, e.Engagement.ID)

	body := reqtest.ExpectBody(t, http.MethodGet, e.contractURL(""), http.StatusOK, e.SignedIn)

	if found := reqtest.NumbersIn(string(body), "234500", "2,345"); len(found) > 0 {
		t.Errorf("answer = %s, want no %q", body, found)
	}
	for _, kept := range []string{"amountCents", "amountChangedAt"} {
		if strings.Contains(string(body), kept) {
			t.Errorf("answer = %s, want no %q", body, kept)
		}
	}
}
