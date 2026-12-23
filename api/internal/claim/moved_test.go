package claim_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

func newMovingEnv(t *testing.T) (*env, fixture.StaffRecord) {
	t.Helper()
	e := newEnv(t, fixture.AlsoMounting(fixture.Routes(func(g *staffauth.GatedRouter, ir *idempotency.Router) { visit.Mount(g, ir, tasknudge.NoOpEnqueuer{}) })))
	return e, e.secondDoula()
}

func (e *env) moveVisit(visitID string, to fixture.StaffRecord) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPatch, e.PracticeURL("/engagements/"+e.Engagement.ID+"/visits/"+visitID), http.StatusOK, e.SignedIn,
		reqtest.JSON(visit.ReassignRequest{StaffID: to.ID, AllowOverlap: true}))
}

func (e *env) storedDoula(versionID string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin, `SELECT concat_ws(' ', rendering_npi, rendering_name) FROM claim_lines WHERE version_id = $1`, versionID)
}

func (e *env) returnedToFix() claim.View {
	e.T.Helper()
	sent := e.sent()
	e.acknowledge(sent.PatientControlNumber, rejected("Invalid address"))
	e.act(sent.ClaimID, "refile", http.StatusOK)
	return e.read(sent.ClaimID)
}

func TestMovedVisit_TheClaimNamesTheDoulaWhoHasItWhenItIsSent(t *testing.T) {
	cases := map[string]struct {
		draft      func(*env) claim.View
		correction bool
	}{
		aNewDraft:                      {(*env).readyDraft, false},
		"a Claim returned to fix":      {(*env).returnedToFix, false},
		"a correction of a paid Claim": {func(e *env) claim.View { return e.correct(e.partlyPaid().ClaimID) }, true},
		"a denied Claim sent again":    {func(e *env) claim.View { return e.correct(e.denied().ClaimID) }, true},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e, second := newMovingEnv(t)
			v := tc.draft(e)

			e.moveVisit(v.Lines[0].VisitID, second)

			got := e.read(v.ClaimID)
			e.wantCodes(got)
			l := got.Lines[0]
			if l.RenderingStaffID != second.ID || l.RenderingName != secondName || l.RenderingNPI == nil || *l.RenderingNPI != secondNPI {
				t.Fatalf("line = %+v, want the Doula the Visit moved to", l)
			}
			if tc.correction != (l.SentUnderName != nil) || tc.correction && *l.SentUnderName != doulaName {
				t.Fatalf("sent under = %v, want the first Doula on a correction only", l.SentUnderName)
			}

			e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
			e.drain()

			if filed := e.lastSubmission().Lines[0]; filed.RenderingNPI != secondNPI || filed.RenderingName != secondName {
				t.Fatalf("filed line = %+v", filed)
			}
			if stored := e.storedDoula(v.VersionID); stored != secondNPI+" "+secondName {
				t.Fatalf("stored = %q", stored)
			}
			if first := testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM claim_versions WHERE claim_id = $1 AND version = 1`, v.ClaimID); first != v.VersionID &&
				e.storedDoula(first) != doulaNPI+" "+doulaName {
				t.Fatalf("the version already sent now reads %q", e.storedDoula(first))
			}
			if e.read(v.ClaimID).Lines[0].SentUnderName != nil {
				t.Fatal("a sent version still compares itself with the one before it")
			}
		})
	}
}

func TestMovedVisit_ASentClaimKeepsTheDoulaItWasSentWith(t *testing.T) {
	e, second := newMovingEnv(t)
	paid := e.partlyPaid()

	e.moveVisit(paid.Lines[0].VisitID, second)

	if l := e.read(paid.ClaimID).Lines[0]; l.RenderingStaffID != e.Staff.ID || l.RenderingName != doulaName {
		t.Fatalf("line = %+v", l)
	}
	e.void(paid.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()
	if filed := e.lastSubmission().Lines[0]; filed.RenderingNPI != doulaNPI || filed.RenderingName != doulaName {
		t.Fatalf("withdrawal line = %+v, want the Doula of the Claim it withdraws", filed)
	}
}

func TestMovedVisit_AWithdrawalToFixKeepsTheDoulaItWasSentWith(t *testing.T) {
	e, second := newMovingEnv(t)
	v := e.refusedWithdrawal()
	e.act(v.ClaimID, "refile", http.StatusOK)

	e.moveVisit(v.Lines[0].VisitID, second)

	if l := e.read(v.ClaimID).Lines[0]; l.RenderingStaffID != e.Staff.ID || *l.RenderingNPI != doulaNPI {
		t.Fatalf("line = %+v", l)
	}
	reqtest.ExpectStatus(t, http.MethodPut, e.base()+"/"+v.ClaimID+"/lines/"+e.read(v.ClaimID).Lines[0].LineID+"/practitioner-attestation",
		http.StatusConflict, e.As(second))
}

func TestMovedVisit_TheNewDoulaIsTheOneChecked(t *testing.T) {
	cases := map[string]struct {
		breaks string
		want   []string
	}{
		"no Program enrollment":            {`DELETE FROM program_enrollments WHERE membership_id = (SELECT id FROM practice_memberships WHERE staff_id = $1)`, []string{"doula_not_enrolled", "doula_no_group_affiliation"}},
		"no NPI":                           {`UPDATE staff SET npi = NULL WHERE id = $1`, []string{claim.CodeRenderingNPIMissing}},
		"a lapsed Certification Statement": {`UPDATE certification_statements SET signed_on = '2026-03-15' WHERE membership_id = (SELECT id FROM practice_memberships WHERE staff_id = $1)`, []string{codeStatementExpired}},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e, second := newMovingEnv(t)
			e.Exec(tc.breaks, second.ID)
			v := e.readyDraft()
			e.wantCodes(v)

			e.moveVisit(v.Lines[0].VisitID, second)

			e.wantCodes(e.read(v.ClaimID), tc.want...)
			e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{CoverageConfirmedElsewhere: true, PaymentTrackedElsewhere: true})
		})
	}
}

func TestMovedVisit_AnIndividualsNPIDoesNotBillForTheNewDoula(t *testing.T) {
	e, second := newMovingEnv(t)
	e.asIndividual()
	v := e.readyDraft()

	e.moveVisit(v.Lines[0].VisitID, second)

	e.wantCodes(e.read(v.ClaimID), "doula_bills_as_another_doula")
}

func TestMovedVisit_ABirthAttestationStandsOnlyForTheDoulaWhoGaveIt(t *testing.T) {
	e, second := newMovingEnv(t)
	e.endPregnancy(visitDay)
	v := e.draft(e.visit(visitDay, 300))
	e.attest(v, 0)
	e.wantCodes(e.read(v.ClaimID))
	attestation := e.base() + "/" + v.ClaimID + "/lines/" + v.Lines[0].LineID + "/practitioner-attestation"

	e.moveVisit(v.Lines[0].VisitID, second)

	got := e.read(v.ClaimID)
	e.wantCodes(got, claim.CodeBirthAttestationNeeded)
	if l := got.Lines[0]; l.AttestedAt != nil || l.AttestedByName != nil {
		t.Fatalf("line = %+v, want no attestation from the Doula who no longer has the Visit", l)
	}
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})
	reqtest.ExpectStatus(t, http.MethodPut, attestation, http.StatusForbidden, e.SignedIn)

	done := reqtest.Expect[claim.View](t, http.MethodPut, attestation, http.StatusOK, e.As(second))
	e.wantCodes(done)
	if by := done.Lines[0].AttestedByName; by == nil || *by != secondName {
		t.Fatalf("attested by %v", by)
	}
	reqtest.ExpectStatus(t, http.MethodPut, attestation, http.StatusOK, e.As(second))
	if n := e.activityCount("birth_attestation_recorded"); n != 2 {
		t.Fatalf("attestations in Activity = %d, want one from each Doula", n)
	}
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
}
