package claim_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/testdb"
)

const (
	lastOrderDay  = "2027-06-09"
	afterOrderDay = "2027-06-10"
)

func (e *env) relied(claimID string) (basis, source string) {
	e.T.Helper()
	both := testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT COALESCE(recommendation_basis, '') || ' ' || COALESCE(recommendation_source, '') FROM claim_versions WHERE claim_id = $1`, claimID)
	basis, source, _ = strings.Cut(both, " ")
	return basis, source
}

func TestSend_AVisitOnTheStandingOrdersLastDayRestsOnIt(t *testing.T) {
	e := newEnv(t)
	e.moveTo(time.Date(2027, 6, 20, 16, 0, 0, 0, time.UTC))
	v := e.draft(e.visit(lastOrderDay, 45))
	e.wantCodes(v)

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})

	if basis, source := e.relied(v.ClaimID); basis != "standing_order" || !strings.HasSuffix(source, "/doula_standing_order.htm") {
		t.Errorf("the Claim rests on %q from %q", basis, source)
	}
}

// recommend records a practitioner's written recommendation signed on a day.
func (e *env) recommend(day string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO written_recommendations (practice_id, client_id, practitioner_name, license_number, signed_on, recorded_by, recorded_at)
		 VALUES ($1, $2, 'Rosa Diaz', '123456', $3, $4, clock_timestamp()) RETURNING id`, e.Practice.ID, e.Engagement.Client.ID, day, e.Staff.ID)
}

func afterTheOrder(t *testing.T) *env {
	t.Helper()
	e := newEnv(t)
	e.moveTo(time.Date(2027, 6, 20, 16, 0, 0, 0, time.UTC))
	return e
}

func (e *env) wantNeeded(v claim.View, start string) {
	e.T.Helper()
	e.wantCodes(v, claim.CodeRecommendationNeeded)
	want := start + ". New York Medicaid asks for one signed by the first Visit no standing order covers, Jun 10, 2027"
	if p := v.Problems[0]; p.Overridable || p.Text != want {
		e.T.Errorf("problem = %+v, want %q", p, want)
	}
}

func TestSend_AVisitAfterTheStandingOrderEndedWaitsForAWrittenRecommendation(t *testing.T) {
	e := afterTheOrder(t)
	v := e.draft(e.visit(lastOrderDay, 45), e.visit(afterOrderDay, 45))

	e.wantNeeded(v, "No written recommendation on record for this pregnancy")
	if v.Problems[0].LineID != v.Lines[1].LineID {
		t.Errorf("problem is on line %s, want the Visit no order covers", v.Problems[0].LineID)
	}
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})
	if basis, source := e.relied(v.ClaimID); basis != "" || source != "" {
		t.Errorf("an unsent Claim rests on %q from %q", basis, source)
	}

	e.recommend("2027-06-11")
	e.wantNeeded(e.read(v.ClaimID), "The written recommendation was signed Jun 11, 2027")

	id := e.recommend(afterOrderDay)
	e.wantCodes(e.read(v.ClaimID))
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})

	if basis, source := e.relied(v.ClaimID); basis != "order_and_written" ||
		!strings.HasSuffix(source, "/doula_standing_order.htm, https://www.emedny.org/ProviderManuals/DOULA/PDFS/Doula_Policy_Guidelines.pdf") {
		t.Errorf("the Claim rests on %q from %q", basis, source)
	}
	if got := e.writtenRelied(v.ClaimID); got != id {
		t.Errorf("the Claim rests on recommendation %q, want %q", got, id)
	}
}

func (e *env) writtenRelied(claimID string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin, `SELECT COALESCE(written_recommendation_id::text, '') FROM claim_versions WHERE claim_id = $1`, claimID)
}

func TestSend_AClaimWithNoStandingOrderAtAllRestsOnTheWrittenOne(t *testing.T) {
	e := afterTheOrder(t)
	id := e.recommend("2027-05-01")
	v := e.draft(e.visit(afterOrderDay, 45))
	e.wantCodes(v)

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})

	if basis, source := e.relied(v.ClaimID); basis != "written_recommendation" || !strings.HasSuffix(source, "/Doula_Policy_Guidelines.pdf") || e.writtenRelied(v.ClaimID) != id {
		t.Errorf("the Claim rests on %q from %q", basis, source)
	}
}

func TestDraft_AWrittenRecommendationIsNeededByTheFirstUncoveredVisitOfThePregnancy(t *testing.T) {
	e := afterTheOrder(t)
	e.visit(afterOrderDay, 45)
	e.recommend("2027-06-12")

	v := e.draft(e.visit("2027-06-15", 45))

	e.wantNeeded(v, "The written recommendation was signed Jun 12, 2027")
}

func TestDraft_AnotherPregnancysRecommendationNeitherHelpsNorHides(t *testing.T) {
	e := afterTheOrder(t)
	e.recommend("2026-06-20")
	v := e.draft(e.visit(afterOrderDay, 45))
	e.wantNeeded(v, "No written recommendation on record for this pregnancy")

	e.recommend(lastOrderDay)
	e.Exec(`INSERT INTO engagements (client_id, practice_id, kind, status, due_date) VALUES ($1, $2, 'birth', 'active', '2028-05-15')`, e.Engagement.Client.ID, e.Practice.ID)
	e.recommend("2027-08-01")
	e.wantCodes(e.read(v.ClaimID))

	e.Exec(`UPDATE engagements SET due_date = NULL WHERE id = $1`, e.Engagement.ID)
	e.wantNeeded(e.read(v.ClaimID), "The written recommendation was signed Aug 1, 2027")
}

func TestDraft_AManagedCarePlanAsksForTheWrittenRecommendationToo(t *testing.T) {
	e := afterTheOrder(t)
	e.onPlan(planFidelis, "claims", "remittance")
	v := e.draft(e.visit(afterOrderDay, 45))
	e.wantCodes(v, claim.CodeRecommendationNeeded)

	e.recommend(lastOrderDay)

	e.wantCodes(e.read(v.ClaimID))
}

func TestVoid_AfterTheRecommendationIsPutRightToALaterDayRestsOnNothing(t *testing.T) {
	e := afterTheOrder(t)
	e.recommend(afterOrderDay)
	v := e.draft(e.visit(afterOrderDay, 45))
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	e.remit("TRN-1", paying(v.PatientControlNumber, 9375))
	e.recommend("2027-06-12")

	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)

	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM claim_versions WHERE claim_id = $1 AND version = 2 AND recommendation_basis IS NULL`, v.ClaimID); n != 1 {
		t.Error("the withdrawal rests on a recommendation signed too late")
	}
}
