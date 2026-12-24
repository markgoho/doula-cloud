package contracts_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

// #4462: a voided Contract says who voided it and when, on the void's own
// response and on every Staff read after, and reads as Activity does once
// that person's login is deleted.
func TestContractVoided_NamesTheDayAndWhoVoidedIt(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	voider := e.Colleague(fixture.Admin())
	seedSignedContract(t, e.DB, e.Engagement.ID)
	if out := e.contract(); out.Voided != nil {
		t.Fatalf("a Signed Contract: voided = %+v, want none", out.Voided)
	}

	answered := reqtest.Expect[contracts.ContractResponse](t, http.MethodPost, e.voidURL(), http.StatusOK, e.As(voider))

	for name, out := range map[string]contracts.ContractResponse{"the void's response": answered, "a later read": e.contract()} {
		if out.Voided == nil || out.Voided.By != voider.Name || out.Voided.At.IsZero() || out.VoidedByErasure {
			t.Errorf("%s: voided = %+v, want the instant and %q", name, out.Voided, voider.Name)
		}
	}

	e.DeleteLogin(voider)
	if out := e.contract(); out.Voided == nil || out.Voided.By != activity.DepartedStaffName {
		t.Errorf("once the login is deleted: voided = %+v, want %q", out.Voided, activity.DepartedStaffName)
	}
}

func TestContractVoided_ByAnErasureNamesNobody(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	e.seedContract(statusSent)
	e.Exec(`UPDATE contracts SET status = 'voided', voided_at = now(), voided_by_erasure = true WHERE engagement_id = $1`, e.Engagement.ID)

	if out := e.contract(); out.Voided == nil || out.Voided.By != "" || !out.VoidedByErasure {
		t.Fatalf("voided = %+v (by erasure %t), want the instant, no name, and the erasure", out.Voided, out.VoidedByErasure)
	}
}

func TestContractVoided_IsNotOnTheClientsRead(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()), withPortalLogin())
	voider := e.Colleague(fixture.Admin())
	seedSignedContract(t, e.DB, e.Engagement.ID)
	reqtest.ExpectStatus(t, http.MethodPost, e.voidURL(), http.StatusOK, e.As(voider))

	body := string(reqtest.ExpectBody(t, http.MethodGet, e.portalURL(""), http.StatusOK, e.AsClient))

	if !strings.Contains(body, `"status":"voided"`) {
		t.Fatalf("the Client's read is not of the voided Contract: %s", body)
	}
	for _, leak := range []string{voider.Name, voider.ID, `"voided":`, "voidedByErasure"} {
		if strings.Contains(body, leak) {
			t.Errorf("the Client's read carries %q: %s", leak, body)
		}
	}
}
