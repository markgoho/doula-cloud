package contracts_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// #2755: the Staff Contract read carries the Draft step's own stamp, the day
// the Contract was made and who made it, on the POST's response and on every
// read after.
func TestContractDrafted_NamesTheDayAndWhoMadeIt(t *testing.T) {
	e := newEnv(t)
	e.readyToDraft(mergeFieldProse)

	made := reqtest.Expect[contracts.ContractResponse](t, http.MethodPost, e.contractURL(""), http.StatusCreated, e.SignedIn)
	read := e.contract()

	for name, out := range map[string]contracts.ContractResponse{"the POST's response": made, "a later read": read} {
		if out.Drafted == nil || out.Drafted.By != e.Staff.Name || out.Drafted.At.IsZero() {
			t.Errorf("%s: drafted = %+v, want the instant and %q", name, out.Drafted, e.Staff.Name)
		}
	}
}

func TestContractDrafted_WithNoRecordedMakerCarriesTheDayAlone(t *testing.T) {
	e := newEnv(t)
	e.seedContract(statusDraft)
	e.Exec(`UPDATE contracts SET created_by = NULL WHERE engagement_id = $1`, e.Engagement.ID)

	out := e.contract()

	if out.Drafted == nil || out.Drafted.By != "" || out.Drafted.At.IsZero() {
		t.Fatalf("drafted = %+v, want the instant and no name", out.Drafted)
	}
}

func TestContractDrafted_NamesAFormerColleagueWhoseLoginIsGone(t *testing.T) {
	e := newEnv(t)
	e.seedContract(statusDraft)
	maker := e.Colleague()
	e.Exec(`UPDATE contracts SET created_by = $2 WHERE engagement_id = $1`, e.Engagement.ID, maker.ID)
	testdb.EndMembership(t, e.DB, e.Practice.ID, maker.ID, maker.ID)
	testdb.RedactDeletedLogin(t, e.DB, maker.ID)

	out := e.contract()

	if out.Drafted == nil || out.Drafted.By != activity.DepartedStaffName {
		t.Fatalf("drafted = %+v, want %q", out.Drafted, activity.DepartedStaffName)
	}
}

// portalContract reads the sent Contract as the signed-in Client does.
func (e *env) portalContract() contracts.ContractResponse {
	return reqtest.Expect[contracts.ContractResponse](e.T, http.MethodGet, e.portalURL(""), http.StatusOK, e.AsClient)
}

func TestContractDrafted_IsAStaffReadsOnly(t *testing.T) {
	e := newEnv(t, withPortalLogin())
	e.seedContract(statusSent)

	out := e.portalContract()

	if out.Drafted != nil {
		t.Errorf("the Client's read carries drafted = %+v, want none", out.Drafted)
	}
}
