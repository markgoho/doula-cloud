package billingneeds_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/claimcharge"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	codeVisit = "T1032"
	codeBirth = "T1033"
	unitVisit = "visit"
	unitBirth = "birth"
	birthDay  = "2027-03-05"
)

func (e *env) medicaidWork(plan string) fixture.EngagementRecord {
	e.T.Helper()
	work := e.AnotherEngagement()
	kind := ffs
	if plan != program {
		kind = "medicaid_managed_care"
	}
	e.payer(work.ID, kind, "NY", plan, "2027-01-01", nil)
	return work
}

func (e *env) visit(engagementID, day string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, started_at, duration_minutes, place)
		 VALUES ($1, $2, ($3 || 'T15:00:00Z')::timestamptz, 45, 'home') RETURNING id::text`, engagementID, e.doula.ID, day)
}

func (e *env) endPregnancy(engagementID, day string) {
	e.T.Helper()
	e.Exec(`UPDATE engagements SET birth_outcome = 'live_birth', pregnancy_ended_on = $1 WHERE id = $2`, day, engagementID)
}

func (e *env) draft(engagementID string, visitIDs ...string) claim.View {
	e.T.Helper()
	return reqtest.Expect[claim.View](e.T, http.MethodPost, e.PracticeURL("/engagements/"+engagementID+"/claims"), http.StatusCreated,
		e.SignedIn, reqtest.JSON(claim.CreateRequest{VisitIDs: visitIDs}))
}

func (e *env) charge(charges ...claimcharge.Charge) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.PracticeURL("/claim-charges"), http.StatusOK, e.SignedIn,
		reqtest.JSON(claimcharge.Charges{Charges: charges}))
}

func amount(code, unit string, cents int) claimcharge.Charge {
	return claimcharge.Charge{ProcedureCode: code, Unit: unit, AmountCents: &cents}
}

type waiting struct {
	code, unit string
	claims     int
}

func (e *env) wantCharges(when string, want ...waiting) {
	e.T.Helper()
	got := []waiting{}
	for _, c := range e.block().Charges {
		got = append(got, waiting{c.ProcedureCode, c.Unit, c.DraftClaims})
	}
	if !slices.Equal(got, want) {
		e.T.Fatalf("charges %s = %+v, want %+v", when, got, want)
	}
}

func TestBlock_ListsAServiceOnceWhileItsMissingChargeBlocksADraft(t *testing.T) {
	e := newEnv(t)
	e.wantCharges("with no Claim")
	first := e.medicaidWork(program)
	second := e.medicaidWork("mmc-ny-fidelis")

	v := e.draft(first.ID, e.visit(first.ID, "2027-03-02"), e.visit(first.ID, "2027-03-03"))
	if !slices.ContainsFunc(v.Problems, func(p claim.Problem) bool { return p.Code == claim.CodeNoCharge }) {
		t.Fatalf("problems = %+v, want the draft blocked on its charge", v.Problems)
	}
	e.wantCharges("on one draft of two Visits", waiting{codeVisit, unitVisit, 1})
	e.draft(second.ID, e.visit(second.ID, "2027-03-02"))
	e.wantCharges("on two drafts to two payers", waiting{codeVisit, unitVisit, 2})

	e.charge(amount(codeBirth, unitBirth, 90000))
	e.wantCharges("with only the other service's charge set", waiting{codeVisit, unitVisit, 2})
	e.charge(amount(codeVisit, unitVisit, 12000))
	e.wantCharges("once it is set")
	e.charge()
	e.wantCharges("once it is cleared again", waiting{codeVisit, unitVisit, 2})
}

func TestBlock_AMissingChargeFollowsTheServiceItsLineBillsNow(t *testing.T) {
	e := newEnv(t)
	work := e.medicaidWork(program)
	v := e.draft(work.ID, e.visit(work.ID, birthDay))
	e.wantCharges("as drafted", waiting{codeVisit, unitVisit, 1})

	e.endPregnancy(work.ID, birthDay)
	reqtest.ExpectStatus(t, http.MethodPut,
		e.PracticeURL("/engagements/"+work.ID+"/claims/"+v.ClaimID+"/lines/"+v.Lines[0].LineID+"/from-visit"), http.StatusOK, e.SignedIn)

	e.wantCharges("once the line bills the birth", waiting{codeBirth, unitBirth, 1})
}

func TestBlock_ListsNoChargeForAClaimThatIsNotWaitingOnOne(t *testing.T) {
	e := newEnv(t)
	work := e.medicaidWork(program)
	v := e.draft(work.ID, e.visit(work.ID, "2027-03-02"))

	e.Exec(`UPDATE claim_versions SET frequency_code = '8', corrects_version_id = id, payer_claim_number = 'ICN-1' WHERE id = $1`, v.VersionID)
	e.wantCharges("for a withdrawal")

	e.Exec(`UPDATE claim_versions SET frequency_code = '1', corrects_version_id = NULL, payer_claim_number = NULL WHERE id = $1`, v.VersionID)
	e.wantCharges("for a draft", waiting{codeVisit, unitVisit, 1})
	e.Exec(`UPDATE claim_versions SET status = 'frozen', frozen_at = now() WHERE id = $1`, v.VersionID)
	e.wantCharges("for a sent Claim")
}

func TestBlock_AMissingChargeIsNotToldToTheDoulaWhoseVisitIsOnTheClaim(t *testing.T) {
	e := newEnv(t)
	work := e.medicaidWork(program)
	e.draft(work.ID, e.visit(work.ID, "2027-03-02"))

	got := reqtest.Expect[map[string]any](t, http.MethodGet, e.PracticeURL("/billing-needs-you"), http.StatusForbidden, e.As(e.doula))
	if _, told := got["charges"]; told {
		t.Fatalf("a Doula read %v", got)
	}
	admin := reqtest.Expect[struct {
		Charges []claimcharge.Missing `json:"charges"`
	}](t, http.MethodGet, e.PracticeURL("/billing-needs-you"), http.StatusOK, e.As(e.admin))
	if len(admin.Charges) != 1 {
		t.Fatalf("an Admin read %+v, want the one service", admin)
	}
}
