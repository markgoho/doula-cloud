package payerenrollment_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payerenrollment"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func (e *env) recordMedicaid() engagement.PayerPeriod {
	e.T.Helper()
	url := e.PracticeURL("/engagements/" + e.Engagement.ID + "/payer-periods")
	return reqtest.Expect[engagement.PayerPeriod](e.T, http.MethodPost, url, http.StatusCreated, e.SignedIn,
		reqtest.JSON(engagement.PayerRequest{Kind: engagement.PayerMedicaidFFS, Jurisdiction: "NY", MemberID: "AB12345C", Sex: "F", EffectiveFrom: "2026-01-01"}),
		reqtest.Header("Idempotency-Key", "key-1"))
}

func TestEligibilityCheck_NeedsALiveEligibilityEnrollment(t *testing.T) {
	fake := clearinghouse.NewFake()
	e := newEnvWith(t, fake, fixture.SignedInAs(fixture.Owner(), fixture.StaffName("Maya Chen")), fixture.WithEngagement())
	e.ready()
	e.Exec(`UPDATE clients SET family_name = 'Okafor', date_of_birth = '1994-03-02' WHERE id = $1`, e.Engagement.Client.ID)

	refused := e.recordMedicaid()
	if refused.LastCheck == nil || refused.LastCheck.Reason != "not_enrolled" || len(fake.Calls(clearinghouse.MethodCheckEligibility)) != 0 {
		t.Fatalf("check = %+v, want refused as not enrolled with nothing asked of the payer", refused.LastCheck)
	}

	e.start()
	id := e.enrollmentOf(clearinghouse.TransactionEligibility)
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment, clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentLive}, nil)
	e.webhook("msg_1", "enrollment.activated", id)
	url := e.PracticeURL("/engagements/" + e.Engagement.ID + "/payer-periods/" + refused.ID + "/eligibility-check")
	checked := reqtest.Expect[engagement.PayerPeriod](t, http.MethodPost, url, http.StatusOK, e.SignedIn, reqtest.Header("Idempotency-Key", "key-2"))

	if checked.LastCheck == nil || checked.LastCheck.Reason == "not_enrolled" || len(fake.Calls(clearinghouse.MethodCheckEligibility)) != 1 {
		t.Fatalf("check = %+v, want the payer asked once now the enrollment is live", checked.LastCheck)
	}
}

func TestEnrollment_LiveIsFalseForAnIdNoPayerUses(t *testing.T) {
	e := newEnv(t)
	tx := e.DB.BeginAs(e.T, testdb.Practice(e.Practice.ID))

	live, err := payerenrollment.Enrollment{}.Live(t.Context(), tx, e.Practice.ID, "NOPE", clearinghouse.TransactionEligibility)
	_ = tx.Rollback()

	if live || err != nil {
		t.Fatalf("live = %v, err = %v, want false", live, err)
	}
}
