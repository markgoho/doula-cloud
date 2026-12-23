package claim_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	secondName = "Priya Raman"
	secondNPI  = "1999999984"
)

func (e *env) draftOfBoth(second fixture.StaffRecord) claim.View {
	e.T.Helper()
	return e.draft(e.visit("2027-03-09", 45), e.visitBy(e.Engagement.ID, second.ID, visitDay, 45))
}

func (e *env) sentBy(second fixture.StaffRecord) claim.View {
	e.T.Helper()
	v := e.draftOfBoth(second)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	return e.read(v.ClaimID)
}

// paidFor is a paid Claim for one Visit of second's.
func (e *env) paidFor(second fixture.StaffRecord) claim.View {
	e.T.Helper()
	v := e.draft(e.visitBy(e.Engagement.ID, second.ID, visitDay, 45))
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	e.remit("TRN-1", paying(v.PatientControlNumber, 8437))
	return v
}

func (e *env) withdrawnAfterDeletion(second fixture.StaffRecord) claim.View {
	e.T.Helper()
	v := e.sentBy(second)
	e.remit("TRN-1", paying(v.PatientControlNumber, 8437))
	e.DeleteLogin(second)
	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	return v
}

func wantFiled(t *testing.T, got clearinghouse.ClaimSubmission) {
	t.Helper()
	if len(got.Lines) != 2 || got.Lines[0].RenderingName != doulaName || got.Lines[0].RenderingNPI != doulaNPI ||
		got.Lines[1].RenderingName != secondName || got.Lines[1].RenderingNPI != secondNPI {
		t.Fatalf("filed lines = %+v, want both, each with the Doula it was frozen with", got.Lines)
	}
}

func TestLoginDeleted_ASentClaimKeepsEveryLine(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	v := e.sentBy(second)
	e.DeleteLogin(second)

	got := e.read(v.ClaimID)

	if len(got.Lines) != 2 || got.Lines[0].RenderingName != doulaName || got.Lines[1].RenderingName != activity.DepartedStaffName ||
		got.Lines[1].RenderingNPI == nil || *got.Lines[1].RenderingNPI != secondNPI {
		t.Fatalf("lines = %+v, want both, the second under %q", got.Lines, activity.DepartedStaffName)
	}
	if got.ClaimStatus.ExpectedCents != v.ClaimStatus.ExpectedCents || got.ClaimStatus.Label != v.ClaimStatus.Label {
		t.Fatalf("standing = %+v, want what it was: %+v", got.ClaimStatus, v.ClaimStatus)
	}
}

func TestLoginDeleted_ASentClaimCanBeWithdrawn(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	e.withdrawnAfterDeletion(second)
	e.drain()

	filed := e.lastSubmission()
	if filed.Resubmission == nil || !filed.Resubmission.Void {
		t.Fatalf("submission = %+v, want the withdrawal", filed)
	}
	wantFiled(t, filed)
}

func TestLoginDeleted_AClaimOfOnlyThatDoulasVisitCanBeWithdrawn(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	v := e.paidFor(second)
	e.DeleteLogin(second)

	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()

	if filed := e.lastSubmission(); len(filed.Lines) != 1 || filed.Lines[0].RenderingName != secondName {
		t.Fatalf("filed lines = %+v", filed.Lines)
	}
}

func TestLoginDeleted_AWithdrawalTheClearinghouseRefusedCanBeFiledAgain(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	v := e.withdrawnAfterDeletion(second)
	clearinghouse.Script(e.fake, clearinghouse.MethodSubmitClaim, clearinghouse.SubmissionReceipt{Problems: []string{zipProblem}}, nil)
	e.drain()

	e.act(v.ClaimID, "refile", http.StatusOK)

	draft := e.read(v.ClaimID)
	if npi := draft.Lines[1].RenderingNPI; npi == nil || *npi != secondNPI || slices.Contains(codes(draft), claim.CodeLoginDeleted) {
		t.Fatalf("withdrawal draft = %+v, want the NPI it was frozen with and nothing against it", draft)
	}
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	wantFiled(t, e.lastSubmission())
}

func TestLoginDeleted_AStatusCheckCanBeAskedFor(t *testing.T) {
	e := newEnv(t)
	e.enrollForStatus()
	second := e.secondDoula()
	v := e.sentBy(second)
	e.DeleteLogin(second)

	e.checkStatus(v.ClaimID, http.StatusOK)

	if len(e.fake.Calls(clearinghouse.MethodCheckClaimStatus)) != 1 {
		t.Fatal("the payer was not asked")
	}
}

func TestLoginDeleted_TheOutboxFilesTheClaimAsItWasFrozen(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	v := e.draftOfBoth(second)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.DeleteLogin(second)

	e.drain()

	wantFiled(t, e.lastSubmission())
	if e.submissions("sent") != 1 {
		t.Fatal("the Claim was not filed")
	}
}

// TestLoginDeleted_AnIndividualsClaimStillNamesTheBillingProvider: the Doula
// whose own NPI bills for the Practice leaves with a Claim still queued.
func TestLoginDeleted_AnIndividualsClaimStillNamesTheBillingProvider(t *testing.T) {
	e := newEnv(t)
	e.asIndividual()
	e.enrollForStatus()
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	other := e.Colleague(fixture.Owner())
	e.DeleteLogin(e.Staff)
	e.SignedIn = e.As(other)

	e.drain()
	e.checkStatus(v.ClaimID, http.StatusOK)

	if filed := e.lastSubmission(); filed.BillingProvider.Person != doulaName || filed.BillingProvider.NPI != doulaNPI || filed.Lines[0].RenderingNPI != "" {
		t.Fatalf("submission = %+v, want the Doula as the billing provider by name", filed)
	}
	asked := e.fake.Calls(clearinghouse.MethodCheckClaimStatus)[0].Arg.(clearinghouse.ClaimStatusRequest)
	if asked.ProviderPerson != doulaName {
		t.Fatalf("status request = %+v, want the Doula by name", asked)
	}
	if sub := e.read(v.ClaimID).Submission; sub == nil || sub.RequestedBy != activity.DepartedStaffName {
		t.Fatalf("submission = %+v, want who sent it under %q", sub, activity.DepartedStaffName)
	}
}

func TestLoginDeleted_WhoLetAnUnansweredCheckThroughStillReads(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.fake.Fail(clearinghouse.MethodCheckEligibility, &clearinghouse.Error{Kind: clearinghouse.Timeout, Message: msgSlow})
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{CoverageConfirmedElsewhere: true})
	other := e.Colleague(fixture.Owner())
	e.DeleteLogin(e.Staff)
	e.SignedIn = e.As(other)

	if sub := e.read(v.ClaimID).Submission; sub == nil || sub.OverriddenBy != activity.DepartedStaffName {
		t.Fatalf("submission = %+v", sub)
	}
}

func TestLoginDeleted_ADraftKeepsItsLineAndSaysWhyItCannotBeSent(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	v := e.draftOfBoth(second)
	e.DeleteLogin(second)

	got := e.read(v.ClaimID)

	e.wantCodes(got, claim.CodeLoginDeleted)
	if len(got.Lines) != 2 || got.Problems[0].LineID != got.Lines[1].LineID || got.Problems[0].Overridable {
		t.Fatalf("draft = %+v, want both lines and one Problem on the second", got)
	}
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{CoverageConfirmedElsewhere: true, PaymentTrackedElsewhere: true})
	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+v.ClaimID, http.StatusNoContent, e.SignedIn)
}

func TestLoginDeleted_TheDraftLinesOwnStepsStillAnswer(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	v := e.draftOfBoth(second)
	e.Exec(`UPDATE visits SET duration_minutes = 200 WHERE id = $1`, v.Lines[1].VisitID)
	e.DeleteLogin(second)
	line := e.base() + "/" + v.ClaimID + "/lines/" + v.Lines[1].LineID

	reqtest.ExpectStatus(t, http.MethodPut, line+"/from-visit", http.StatusOK, e.SignedIn)
	e.wantCodes(e.read(v.ClaimID), claim.CodeLoginDeleted)
}

func (e *env) dropLines() {
	e.Exec(`ALTER TABLE claim_lines DISABLE TRIGGER claim_lines_frozen`)
	e.Exec(`DELETE FROM claim_payment_lines`)
	e.Exec(`DELETE FROM claim_lines`)
	e.Exec(`ALTER TABLE claim_lines ENABLE TRIGGER claim_lines_frozen`)
}

func TestClaimWithNoLines_ACorrectionStillReads(t *testing.T) {
	e := newEnv(t)
	draft := e.correct(e.partlyPaid().ClaimID)
	e.dropLines()

	if got := e.read(draft.ClaimID); len(got.Lines) != 0 || got.Correction == nil {
		t.Fatalf("correction = %+v, want it read with no lines", got)
	}
}

func TestWorker_AQueuedClaimWithNoLinesIsDeadLettered(t *testing.T) {
	e := newEnv(t)
	e.send(e.readyDraft().ClaimID, http.StatusOK, claim.SendRequest{})
	e.dropLines()

	e.drain()

	if e.claimCalls() != 0 || e.submissions("dead_lettered") != 1 {
		t.Fatal("a Claim with no lines was not set aside")
	}
}

func TestLoginDeleted_ABirthKeepsWhoAttestedToIt(t *testing.T) {
	e := newEnv(t)
	e.endPregnancy(visitDay)
	birth := e.visit(visitDay, 300)
	e.setType(birth, typeBirth)
	v := e.draft(birth)
	e.attest(v, 0)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	other := e.Colleague(fixture.Owner())
	e.DeleteLogin(e.Staff)
	e.SignedIn = e.As(other)

	if by := e.read(v.ClaimID).Lines[0].AttestedByName; by == nil || *by != activity.DepartedStaffName {
		t.Fatalf("attested by = %v, want %q", by, activity.DepartedStaffName)
	}
}

func TestLoginDeleted_TheVisitIsListedWithWhyItCannotBeClaimed(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	visit := e.visitBy(e.Engagement.ID, second.ID, visitDay, 45)
	e.DeleteLogin(second)

	items := e.visitOptions()

	if len(items) != 1 || items[0].RenderingName != activity.DepartedStaffName || items[0].Pickable || items[0].ReasonCode != claim.ReasonLoginDeleted || items[0].Reason == nil {
		t.Fatalf("visits = %+v", items)
	}
	refusal := reqtest.Expect[struct {
		Message string `json:"message"`
	}](t, http.MethodPost, e.base(), http.StatusConflict, e.SignedIn, reqtest.JSON(claim.CreateRequest{VisitIDs: []string{visit}}))
	if refusal.Message != *items[0].Reason {
		t.Fatalf("draft refused with %q, the picker says %q", refusal.Message, *items[0].Reason)
	}
}

func TestWorker_AClaimWithNoNameForItsDoulaIsNeverFiled(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	v := e.draftOfBoth(second)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.Exec(`ALTER TABLE claim_lines DISABLE TRIGGER claim_lines_frozen`)
	e.Exec(`UPDATE claim_lines SET rendering_name = NULL`)
	e.Exec(`ALTER TABLE claim_lines ENABLE TRIGGER claim_lines_frozen`)
	e.DeleteLogin(second)

	e.drain()

	if e.claimCalls() != 0 || e.submissions("dead_lettered") != 1 {
		t.Fatal("a Claim was filed under a name that is not the Doula's")
	}
}

func TestClaimWithNoLines_IsRefusedAndNeverPanics(t *testing.T) {
	e := newEnv(t)
	e.enrollForStatus()
	v := e.sent()
	e.remit("TRN-1", paying(v.PatientControlNumber, 8437))
	draft := e.draft(e.visit("2027-03-12", 45))
	e.dropLines()

	e.read(v.ClaimID)
	e.void(v.ClaimID, http.StatusConflict, reasonWithdraw)
	e.checkStatus(v.ClaimID, http.StatusConflict)
	e.act(v.ClaimID, "correct", http.StatusConflict)
	e.send(draft.ClaimID, http.StatusConflict, claim.SendRequest{CoverageConfirmedElsewhere: true, PaymentTrackedElsewhere: true})

	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM claim_versions WHERE claim_id = $1`, v.ClaimID); n != 1 {
		t.Fatalf("versions = %d, want the one that was sent", n)
	}
	reqtest.ExpectStatus(t, http.MethodDelete, e.base()+"/"+draft.ClaimID, http.StatusNoContent, e.SignedIn)
}
