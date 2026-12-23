package engagement_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// sealedReads empties and answers the record of reads: who, on which
// Engagement, where, and which fields.
func (e *env) sealedReads() []string {
	e.T.Helper()
	got := testdb.Column[string](e.T, e.DB.Admin,
		`SELECT COALESCE(staff_id::text, 'DoulaCloud') || ' ' || engagement_id || ' ' || source || ' ' || array_to_string(fields, ',')
		   FROM sealed_reads WHERE client_id = $1 ORDER BY read_at, source`, e.Engagement.Client.ID)
	e.Exec(`DELETE FROM sealed_reads`)
	return got
}

func (e *env) wantReads(what string, want ...string) {
	e.T.Helper()
	if got := e.sealedReads(); !slices.Equal(got, want) {
		e.T.Errorf("%s recorded %v, want %v", what, got, want)
	}
}

func TestPayer_EveryAnswerWithTheMemberIDIsRecordedAsARead(t *testing.T) {
	e := newPayerEnv(t)
	by := func(engagementID, source string) string {
		return e.Staff.ID + " " + engagementID + " " + source + " member_id,sex"
	}
	next := e.AnotherEngagement(fixture.ForClient(e.Engagement.Client))
	offer := func() {
		reqtest.Expect[engagement.PayerOfferResponse](t, http.MethodGet, e.urlOf(next.ID, "/payer-offer"), http.StatusOK, e.SignedIn)
	}

	e.payers()
	offer()
	e.wantReads("an Engagement with no Payer")

	period := e.recordPayer(medicaid(periodStart), http.StatusCreated)
	e.wantReads("typing a member ID in, with no check made")
	e.payers()
	e.wantReads("listing the Payers", by(e.Engagement.ID, "payer"))
	offer()
	e.wantReads("the offer to a new Engagement", by(next.ID, "payer"))
	e.endPayer(period.ID, "2027-06-30", http.StatusOK)
	e.wantReads("ending the Payer", by(e.Engagement.ID, "payer"))
}

func TestEligibilityCheck_IsOneReadOfWhatThePayerIsSentAndARefusalIsNone(t *testing.T) {
	e := newPayerEnv(t)
	period := e.recordPayer(medicaid(periodStart), http.StatusCreated)
	e.check(period.ID, http.StatusConflict)
	e.wantReads("a check that was refused")

	e.ready()
	e.script(activePlan(medicaidName), nil)
	e.check(period.ID, http.StatusOK)
	e.wantReads("a check", e.Staff.ID+" "+e.Engagement.ID+" eligibility_check date_of_birth,member_id,name,sex")
}
