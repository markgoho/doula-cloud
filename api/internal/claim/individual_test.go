package claim_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
)

func (e *env) asIndividual() {
	e.T.Helper()
	e.Exec(`UPDATE practices SET billing_npi = $1 WHERE id = $2`, doulaNPI, e.Practice.ID)
	e.Exec(`UPDATE program_enrollments SET group_npi = '' WHERE practice_id = $1`, e.Practice.ID)
}

func TestIndividual_NeedsNoGroupAndIsTheBillingProvider(t *testing.T) {
	e := newEnv(t)
	e.asIndividual()
	v := e.readyDraft()
	e.wantCodes(v)

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()

	sent := e.lastSubmission()
	if sent.BillingProvider.NPI != doulaNPI || sent.BillingProvider.Person != doulaName {
		t.Fatalf("billing provider = %+v, want the Doula by name with their own NPI", sent.BillingProvider)
	}
	if sent.Lines[0].RenderingNPI != "" || sent.Lines[0].RenderingName != "" {
		t.Fatalf("line = %+v, want no rendering provider", sent.Lines[0])
	}
	if got := e.read(v.ClaimID).Lines[0]; got.RenderingNPI == nil || *got.RenderingNPI != doulaNPI {
		t.Fatalf("line = %+v, want the record to keep who gave the care", got)
	}
}

func TestIndividual_AStatusCheckNamesTheDoula(t *testing.T) {
	e := newEnv(t)
	e.asIndividual()
	e.enrollForStatus()
	v := e.sent()

	e.checkStatus(v.ClaimID, http.StatusOK)

	calls := e.fake.Calls(clearinghouse.MethodCheckClaimStatus)
	if req := calls[0].Arg.(clearinghouse.ClaimStatusRequest); req.ProviderNPI != doulaNPI || req.ProviderPerson != doulaName {
		t.Fatalf("request = %+v", req)
	}
}

func TestIndividual_ASecondDoulasVisitIsBlockedWithWhatToDo(t *testing.T) {
	e := newEnv(t)
	second := e.Colleague(fixture.Doula(), fixture.StaffName("Priya Raman"))
	e.Exec(`UPDATE staff SET npi = '1999999984' WHERE id = $1`, second.ID)
	e.enrollDoula(second.ID, "medicaid-ny")
	e.asIndividual()

	v := e.draft(e.visitBy(e.Engagement.ID, second.ID, visitDay, 45))

	e.wantCodes(v, "doula_bills_as_another_doula")
	want := "Priya Raman: The billing NPI is Maya Chen's own. To bill for this doula, enter a group's NPI in Billing details"
	if v.Problems[0].Text != want || v.Problems[0].Overridable {
		t.Fatalf("problem = %+v, want %q and no way past it", v.Problems[0], want)
	}
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{CoverageConfirmedElsewhere: true, PaymentTrackedElsewhere: true})
}

func TestGroup_ADoulaNotLinkedToItIsBlocked(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE program_enrollments SET group_npi = '' WHERE practice_id = $1`, e.Practice.ID)

	e.wantCodes(e.readyDraft(), "doula_no_group_affiliation")
}

func TestWorker_AFrozenLineWithNoNPIIsNeverFiled(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.Exec(`ALTER TABLE claim_lines DISABLE TRIGGER claim_lines_frozen`)
	e.Exec(`UPDATE claim_lines SET rendering_npi = NULL`)
	e.Exec(`ALTER TABLE claim_lines ENABLE TRIGGER claim_lines_frozen`)

	e.drain()

	if len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != 0 || e.submissions("dead_lettered") != 1 {
		t.Fatal("a line with no NPI for its Doula was filed")
	}
}
