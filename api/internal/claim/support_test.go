package claim_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/testdb"
)

const (
	planFidelis = "mmc-ny-fidelis"
	planHIP     = "mmc-ny-hip"
)

// onPlan puts the Client on a Managed Care plan the Doula renders care for,
// with only the enrollments named live.
func (e *env) onPlan(payerID string, live ...string) {
	e.T.Helper()
	e.clearPayers()
	e.payer("medicaid_managed_care", payerID, "2027-01-01", true)
	e.enrollDoula(e.Staff.ID, payerID)
	for _, kind := range live {
		e.Exec(`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_at, live_from)
		        VALUES ($1, $2, $3, 'live', now(), now(), '2027-01-02')`, e.Practice.ID, payerID, kind)
	}
}

func (e *env) coveredBy(planName string) {
	e.T.Helper()
	clearinghouse.Script(e.fake, clearinghouse.MethodCheckEligibility, clearinghouse.EligibilityResult{
		Plans: []clearinghouse.Plan{{Name: planName, Active: true}},
	}, nil)
}

func TestDraft_OnlyAPayerThatNeedsAClaimsEnrollmentIsHeldForOne(t *testing.T) {
	cases := map[string][]string{
		planFidelis:                 {},
		"mmc-ny-independent-health": {claim.CodeEnrollmentNotLive},
	}
	for payerID, want := range cases {
		t.Run(payerID, func(t *testing.T) {
			e := newEnv(t)
			e.onPlan(payerID, clearinghouse.TransactionRemittance)

			v := e.readyDraft()

			e.wantCodes(v, want...)
			if v.EnrollmentPending != (len(want) > 0) {
				t.Fatalf("pending = %v", v.EnrollmentPending)
			}
		})
	}
}

func TestSend_WithNoLiveRemittanceEnrollmentGoesOnlyOnTheSendersStatement(t *testing.T) {
	e := newEnv(t)
	e.onPlan(planFidelis)
	v := e.readyDraft()
	e.wantCodes(v, claim.CodeRemittanceNotLive)
	if !v.Problems[0].Overridable {
		t.Fatalf("problem = %+v, want one the sender can answer", v.Problems[0])
	}

	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{CoverageConfirmedElsewhere: true})
	if e.submissions("pending") != 0 || e.activityCount("remittance_override") != 0 {
		t.Fatal("the Claim went without the statement")
	}

	e.coveredBy("Fidelis Care")
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{PaymentTrackedElsewhere: true})

	if e.submissions("pending") != 1 || e.activityCount("claim_submitted") != 1 {
		t.Fatal("the Claim did not go")
	}
	if testdb.Scalar[string](t, e.DB.Admin, `SELECT actor_staff_id::text FROM activity WHERE action = 'remittance_override'`) != e.Staff.ID ||
		!testdb.Scalar[bool](t, e.DB.Admin, `SELECT diff ? 'enc' FROM activity WHERE action = 'remittance_override'`) {
		t.Fatal("the statement is not a sealed entry with who made it")
	}
}

func TestSend_TheRemittanceStatementLetsNothingElseThrough(t *testing.T) {
	e := newEnv(t)
	e.onPlan(planFidelis)
	v := e.readyDraft()
	e.Exec(`UPDATE staff SET npi = NULL WHERE id = $1`, e.Staff.ID)

	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{PaymentTrackedElsewhere: true})

	if e.submissions("pending") != 0 {
		t.Fatal("a Claim with a problem of its own went")
	}
}

func TestSend_AStatementNobodyNeededIsNotRecorded(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{PaymentTrackedElsewhere: true})

	if e.activityCount("remittance_override") != 0 {
		t.Fatal("an override was recorded with the remittance enrollment live")
	}
}

func (e *env) sentToPlan(payerID, planName string) claim.View {
	e.T.Helper()
	e.onPlan(payerID, clearinghouse.TransactionRemittance)
	v := e.readyDraft()
	e.coveredBy(planName)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	e.acknowledge(v.PatientControlNumber, accepted())
	return e.read(v.ClaimID)
}

func TestCheckStatus_IsNotOfferedByAPayerThatTakesNone(t *testing.T) {
	e := newEnv(t)
	v := e.sentToPlan(planHIP, "HIP / EmblemHealth")
	if v.ClaimStatus.State != claim.StateWithPayer || v.ClaimStatus.Action != nil {
		t.Fatalf("status = %+v, want with the payer and no action", v.ClaimStatus)
	}

	e.checkStatus(v.ClaimID, http.StatusConflict)

	if len(e.fake.Calls(clearinghouse.MethodCheckClaimStatus)) != 0 {
		t.Fatal("a payer that takes no status check was asked")
	}
}

func TestCheckStatus_NeedsNoEnrollmentWhereThePayerAsksForNone(t *testing.T) {
	e := newEnv(t)
	v := e.sentToPlan(planFidelis, "Fidelis Care")
	if v.ClaimStatus.Action == nil || v.ClaimStatus.Action.Code != claim.ActionCheckStatus {
		t.Fatalf("action = %+v, want Check status", v.ClaimStatus.Action)
	}

	e.checkStatus(v.ClaimID, http.StatusOK)
}
