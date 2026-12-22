package engagement_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

func TestCheck_ReadsPastAnInactivePlanToTheActiveOne(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	res := activePlan(medicaidName)
	res.Plans = append([]clearinghouse.Plan{{Name: "Old plan", Active: false}}, res.Plans...)
	e.script(res, nil)
	got := e.recordPayer(medicaid(periodStart), http.StatusCreated)
	if got.LastCheck.Outcome != engagement.EligibilityCovered || got.LastCheck.PlanName != medicaidName {
		t.Fatalf("check = %+v", got.LastCheck)
	}
}

func TestCheck_AManagedCarePayerTheStateProgramCoversBecomesFeeForService(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.script(activePlan("New York Medicaid"), nil)
	req := medicaid(periodStart)
	req.Kind = engagement.PayerMedicaidManaged
	req.Plan = nyPlan
	got := e.recordPayer(req, http.StatusCreated)
	if got.Kind != engagement.PayerMedicaidFFS || got.Plan != nyFFSPlan {
		t.Fatalf("period = %+v", got)
	}
}

func TestCheck_ANamelessPlanOnAManagedCarePayerIsOneThePracticeIsNotEnrolledWith(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.script(activePlan(""), nil)
	req := medicaid(periodStart)
	req.Kind = engagement.PayerMedicaidManaged
	got := e.recordPayer(req, http.StatusCreated)
	if got.LastCheck.Outcome != engagement.EligibilityPlanNotEnrolled {
		t.Fatalf("check = %+v", got.LastCheck)
	}
}

func TestConfirmedPayerName_OnlyForAConfirmedPayerInForce(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	tx, err := e.DB.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback() }()
	inForce := time.Date(2027, 1, 15, 12, 0, 0, 0, time.UTC)
	if got, err := engagement.ConfirmedPayerName(t.Context(), tx, e.Engagement.ID, inForce); err != nil || got != "" {
		t.Fatalf("with no Payer: %q, %v", got, err)
	}
	e.script(activePlan(medicaidName), nil)
	e.recordPayer(medicaid(periodStart), http.StatusCreated)
	tx2, err := e.DB.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx2.Rollback() }()
	if got, err := engagement.ConfirmedPayerName(t.Context(), tx2, e.Engagement.ID, inForce); err != nil || got != "New York Medicaid" {
		t.Fatalf("with a confirmed Payer: %q, %v", got, err)
	}
}

func TestEndPayerHandler_RefusesABodyThatIsNotJSON(t *testing.T) {
	e := newPayerEnv(t)
	p := e.recordPayer(medicaid(periodStart), http.StatusCreated)
	reqtest.ExpectStatus(t, http.MethodPost, e.engagementURL("/payer-periods/"+p.ID+"/end"), http.StatusBadRequest, e.SignedIn,
		reqtest.RawJSON([]byte("{")), reqtest.Header("Idempotency-Key", nextPayerKey()))
}

func TestCheckPayer_AnEndedPayerIsAskedAboutItsLastDayAndAnErasedClientIsRefused(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.Exec(`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from, effective_to)
	        VALUES ($1, $2, 'medicaid_ffs', 'NY', 'medicaid-ny', $3, 'F', '2025-01-01', '2025-02-01')`, e.Practice.ID, e.Engagement.ID, memberID)
	id := e.payers()[0].ID
	e.script(activePlan(medicaidName), nil)
	e.check(id, http.StatusOK)
	req := e.Clearinghouse.Calls(clearinghouse.MethodCheckEligibility)[0].Arg.(clearinghouse.EligibilityRequest)
	if req.DateOfService != "2025-02-01" {
		t.Fatalf("date of service = %q", req.DateOfService)
	}
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)
	e.check(id, http.StatusConflict)
}

func TestCheck_AStateWithNoPayerIDYetRefusesAsUnsupported(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	req := medicaid(periodStart)
	req.Jurisdiction = "CA"
	got := e.recordPayer(req, http.StatusCreated)
	if got.LastCheck.Reason != "unsupported" {
		t.Fatalf("check = %+v", got.LastCheck)
	}
}
