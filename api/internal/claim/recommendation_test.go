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

func TestSend_AVisitAfterTheStandingOrderEndedNeedsAWrittenRecommendation(t *testing.T) {
	e := newEnv(t)
	e.moveTo(time.Date(2027, 6, 20, 16, 0, 0, 0, time.UTC))
	v := e.draft(e.visit(lastOrderDay, 45), e.visit(afterOrderDay, 45))

	e.wantCodes(v, claim.CodeRecommendationNeeded)

	if p := v.Problems[0]; p.LineID != v.Lines[1].LineID || p.Overridable || !strings.Contains(p.Text, "Jun 10, 2027") || !strings.Contains(p.Text, "written recommendation") {
		t.Errorf("problem = %+v", p)
	}
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})
	if basis, source := e.relied(v.ClaimID); basis != "" || source != "" {
		t.Errorf("an unsent Claim rests on %q from %q", basis, source)
	}
}
