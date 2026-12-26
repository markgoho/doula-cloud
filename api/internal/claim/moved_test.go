package claim_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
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
		aNewDraft:                   {(*env).readyDraft, false},
		"a Claim returned to fix":   {(*env).returnedToFix, false},
		"a denied Claim sent again": {func(e *env) claim.View { return e.correct(e.denied().ClaimID) }, true},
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

const (
	newClaimOnly    = "New York Medicaid takes a change of Doula or NPI on a paid Claim only as a new Claim."
	dropFirst       = newClaimOnly + " Drop this correction and withdraw the Claim first."
	withdrawItFirst = newClaimOnly + " Withdraw this Claim first."
)

func wantDoulaChange(t *testing.T, v claim.View, want claim.DoulaChange) {
	t.Helper()
	got := v.Lines[0].DoulaChange
	if got == nil || got.PaidName != want.PaidName || got.PaidNPI != want.PaidNPI || got.NowName != want.NowName || got.NowNPI == nil || *got.NowNPI != *want.NowNPI {
		t.Fatalf("doula change = %+v, want %+v", got, want)
	}
}

func fromFirstToSecond() claim.DoulaChange {
	npi := secondNPI
	return claim.DoulaChange{PaidName: doulaName, PaidNPI: doulaNPI, NowName: secondName, NowNPI: &npi}
}

func (e *env) refusesToCorrect(claimID string) {
	e.T.Helper()
	refused := reqtest.Expect[apierr.APIError](e.T, http.MethodPost, e.base()+"/"+claimID+"/correct", http.StatusConflict, e.SignedIn)
	if !strings.HasSuffix(refused.Message, withdrawItFirst) {
		e.T.Fatalf("refusal = %q", refused.Message)
	}
}

func TestPaidUnderTheWrongDoula_IsWithdrawnAndBilledAsANewClaim(t *testing.T) {
	cases := map[string]func(*env) claim.View{
		"paid in part": (*env).partlyPaid,
		"paid in full": func(e *env) claim.View {
			v := e.sent()
			e.remit("TRN-1", paying(v.PatientControlNumber, 8437))
			return e.read(v.ClaimID)
		},
	}
	for name, pay := range cases {
		t.Run(name, func(t *testing.T) {
			e, second := newMovingEnv(t)
			paid := pay(e)
			if strings.Contains(paid.ClaimStatus.Reason, newClaimOnly) || paid.Lines[0].DoulaChange != nil {
				t.Fatalf("the Doula has not changed: %+v", paid.ClaimStatus)
			}

			e.moveVisit(paid.Lines[0].VisitID, second)

			got := e.read(paid.ClaimID)
			st := got.ClaimStatus
			if st.State != paid.ClaimStatus.State || !strings.HasSuffix(st.Reason, withdrawItFirst) || !st.CanVoid || st.Action != nil || st.Deadline != nil || st.TriesLeft != nil {
				t.Fatalf("standing = %+v", st)
			}
			wantDoulaChange(t, got, fromFirstToSecond())
			e.refusesToCorrect(paid.ClaimID)

			e.void(paid.ClaimID, http.StatusOK, reasonWithdraw)
			e.drain()
			e.acknowledge(e.lastSubmission().PatientControlNumber, accepted())
			if after := e.read(paid.ClaimID); strings.Contains(after.ClaimStatus.Reason, newClaimOnly) || after.Lines[0].DoulaChange != nil {
				t.Fatalf("a withdrawn Claim still asks to be withdrawn: %+v", after.ClaimStatus)
			}
			again := e.draft(paid.Lines[0].VisitID)
			e.wantCodes(again)
			e.send(again.ClaimID, http.StatusOK, claim.SendRequest{})
			e.drain()
			if filed := e.lastSubmission(); filed.Resubmission != nil || filed.Lines[0].RenderingNPI != secondNPI {
				t.Fatalf("filed = %+v, want a new Claim naming the right Doula", filed)
			}
		})
	}
}

func TestPaidUnderTheWrongDoula_AnOpenCorrectionIsHeldUntilTheVisitComesBack(t *testing.T) {
	e, second := newMovingEnv(t)
	paid := e.partlyPaid()
	draft := e.correct(paid.ClaimID)
	if !draft.Correction.WithdrawForDoula {
		t.Fatal("the correction does not say that another Doula needs a withdrawal")
	}

	e.moveVisit(paid.Lines[0].VisitID, second)

	got := e.read(paid.ClaimID)
	if st := got.ClaimStatus; st.State != claim.StateCannotSend || st.Label != "Can't be sent" || !strings.HasPrefix(st.Reason, dropFirst) || st.Action != nil || st.TriesLeft != nil {
		t.Fatalf("standing = %+v", st)
	}
	wantDoulaChange(t, got, fromFirstToSecond())
	e.send(paid.ClaimID, http.StatusConflict, claim.SendRequest{})

	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+paid.ClaimID, http.StatusNoContent, e.SignedIn)
	if !e.read(paid.ClaimID).ClaimStatus.CanVoid {
		t.Fatal("the Claim cannot be withdrawn once the correction is dropped")
	}

	e.moveVisit(paid.Lines[0].VisitID, e.Staff)
	e.correctAndSend(paid)
	if filed := e.lastSubmission(); filed.Resubmission == nil || filed.Resubmission.Void || filed.Lines[0].RenderingNPI != doulaNPI {
		t.Fatalf("filed = %+v, want a replacement naming the same Doula", filed)
	}
}

func TestPaidUnderTheWrongDoula_ACorrectionThePayerReturnedIsNotFiledAgain(t *testing.T) {
	e, second := newMovingEnv(t)
	paid := e.partlyPaid()
	e.correctAndSend(paid)
	e.acknowledge(e.lastSubmission().PatientControlNumber, rejected("Invalid address"))

	e.moveVisit(paid.Lines[0].VisitID, second)

	if st := e.read(paid.ClaimID).ClaimStatus; !strings.HasSuffix(st.Reason, withdrawItFirst) || !st.CanVoid || st.Action != nil {
		t.Fatalf("standing = %+v", st)
	}
	e.act(paid.ClaimID, "refile", http.StatusConflict)
}

func TestPaidUnderTheWrongNPI_TheSameDoulaNeedsANewClaimToo(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()

	e.Exec(`UPDATE staff SET npi = $1 WHERE id = $2`, secondNPI, e.Staff.ID)

	npi := secondNPI
	wantDoulaChange(t, e.read(paid.ClaimID), claim.DoulaChange{PaidName: doulaName, PaidNPI: doulaNPI, NowName: doulaName, NowNPI: &npi})
	e.refusesToCorrect(paid.ClaimID)
}

func TestPaidByAPlan_AnotherDoulaIsStillACorrection(t *testing.T) {
	e, second := newMovingEnv(t)
	paid := e.partlyPaid()
	e.toPlan(planFidelis)

	e.moveVisit(paid.Lines[0].VisitID, second)

	got := e.correct(paid.ClaimID)
	if got.FrequencyCode != claim.FrequencyCorrection || got.Correction.WithdrawForDoula || got.Lines[0].DoulaChange != nil {
		t.Fatalf("correction = %+v, want a replacement: no plan states the rule", got)
	}
}
