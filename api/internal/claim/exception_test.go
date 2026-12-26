package claim_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/visit"
)

const precipitous = "precipitous_birth"

func (e *env) stateException(v claim.View, want int, exception string) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.base()+"/"+v.ClaimID+"/lines/"+v.Lines[0].LineID+"/in-person-exception", want, e.SignedIn,
		reqtest.JSON(claim.ExceptionRequest{Exception: exception}))
}

func (e *env) birthAt(place visit.Place) (string, claim.View) {
	e.T.Helper()
	e.consent(visitDay, visitDay)
	e.endPregnancy(visitDay)
	id := e.visit(visitDay, 300)
	e.setPlace(id, place)
	v := e.draft(id)
	e.attest(v, 0)
	return id, v
}

func TestException_ABirthByVideoWaitsUntilSomeoneSaysWhichOneApplied(t *testing.T) {
	e := newEnv(t)
	_, v := e.birthAt(visit.PlaceVideoHome)

	got := e.read(v.ClaimID)
	e.wantCodes(got, claim.CodeExceptionNeeded)
	if p := got.Problems[0]; p.Overridable || !strings.Contains(p.Text, "precipitous birth") || len(got.Lines[0].ExceptionOptions) != 3 {
		t.Fatalf("problem = %+v, options = %+v", p, got.Lines[0].ExceptionOptions)
	}
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})
	e.stateException(v, http.StatusBadRequest, "a busy day")

	e.stateException(v, http.StatusOK, "illness")
	e.stateException(v, http.StatusOK, precipitous)
	e.stateException(v, http.StatusOK, precipitous)

	got = e.read(v.ClaimID)
	e.wantCodes(got)
	if x := got.Lines[0].Exception; x == nil || x.ID != precipitous || x.Label != "Precipitous birth" || x.StatedByName != doulaName || x.StatedAt.IsZero() {
		t.Fatalf("exception = %+v", x)
	}
	if n := e.activityCount("claim_exception_stated"); n != 2 {
		t.Fatalf("activity entries = %d, want one for each statement that changed something", n)
	}
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	line := e.fake.Calls(clearinghouse.MethodSubmitClaim)[0].Arg.(clearinghouse.ClaimSubmission).Lines[0]
	if line.PlaceOfService != "10" || !slices.Equal(line.Modifiers, []string{"95"}) || line.ProcedureCode != "T1033" {
		t.Fatalf("sent line = %+v", line)
	}
	sent := e.read(v.ClaimID)
	if sent.Lines[0].Exception == nil || len(sent.Lines[0].ExceptionOptions) != 0 {
		t.Fatalf("after the send = %+v", sent.Lines[0])
	}
	e.stateException(sent, http.StatusConflict, "illness")
}

func TestException_IsStatedOnALineThatExistsByStaffWhoWorkClaims(t *testing.T) {
	const nowhere = "00000000-0000-0000-0000-000000000000"
	body := reqtest.JSON(claim.ExceptionRequest{Exception: precipitous})
	e := newEnv(t)
	_, v := e.birthAt(visit.PlaceVideoHome)
	reqtest.ExpectStatus(t, http.MethodPut, e.base()+"/"+v.ClaimID+"/lines/"+nowhere+"/in-person-exception", http.StatusNotFound, e.SignedIn, body)

	noRole := newEnvAs(t, []fixture.StaffOption{fixture.NoRole()})
	reqtest.ExpectStatus(t, http.MethodPut, noRole.base()+"/"+nowhere+"/lines/"+nowhere+"/in-person-exception", http.StatusForbidden, noRole.SignedIn, body)
}

func TestException_ALineThePayerNamesNoneForTakesNone(t *testing.T) {
	e := newEnv(t)
	_, v := e.birthAt(visit.PlaceHospital)

	e.stateException(v, http.StatusConflict, precipitous)

	if got := e.read(v.ClaimID).Lines[0]; got.Exception != nil || got.ExceptionOptions != nil {
		t.Fatalf("line = %+v", got)
	}
}

func TestException_IsTakenOffWhenTheVisitChanges(t *testing.T) {
	e := newEnv(t)
	id, v := e.birthAt(visit.PlaceVideoHome)
	e.stateException(v, http.StatusOK, precipitous)
	e.setPlace(id, visit.PlacePhoneHome)

	e.refill(v, 0, http.StatusOK)

	got := e.read(v.ClaimID)
	if got.Lines[0].Exception != nil || !slices.Contains(codes(got), claim.CodeExceptionNeeded) {
		t.Fatalf("after the change = %+v, %+v", got.Lines[0], got.Problems)
	}
}

func TestException_StandsOnACorrection(t *testing.T) {
	e := newEnv(t)
	_, v := e.birthAt(visit.PlaceVideoHome)
	e.stateException(v, http.StatusOK, precipitous)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	e.remit("TRN-1", paying(v.PatientControlNumber, 50000, clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "97", AmountCents: 17500}))

	draft := e.correct(v.ClaimID)

	if x := draft.Lines[0].Exception; x == nil || x.ID != precipitous {
		t.Fatalf("exception = %+v", x)
	}
}
