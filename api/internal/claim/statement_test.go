package claim_test

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const codeStatementExpired = "doula_certification_statement_expired"

func (e *env) signStatement(on string) {
	e.T.Helper()
	e.Exec(`UPDATE practice_memberships SET certification_statement_signed_on = NULLIF($1, '')::date WHERE practice_id = $2 AND staff_id = $3`,
		on, e.Practice.ID, e.Staff.ID)
}

func (e *env) claimCalls() int {
	e.T.Helper()
	return len(e.fake.Calls(clearinghouse.MethodSubmitClaim))
}

func TestStatement_IsJudgedOnTheDayTheClaimIsSentAndNotOnTheDayOfCare(t *testing.T) {
	cases := map[string]struct {
		signedOn string
		want     []string
	}{
		"lapsed between the Visit and the send":    {"2026-03-15", []string{codeStatementExpired}},
		"lapsed the day before the send":           {"2026-03-19", []string{codeStatementExpired}},
		"in its last day on the day it is sent":    {"2026-03-20", nil},
		"signed again after the Visit, still good": {"2027-03-18", nil},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.signStatement(tc.signedOn)
			v := e.readyDraft()
			e.wantCodes(v, tc.want...)

			want := http.StatusOK
			if len(tc.want) > 0 {
				want = http.StatusConflict
			}
			e.send(v.ClaimID, want, claim.SendRequest{CoverageConfirmedElsewhere: true, PaymentTrackedElsewhere: true})
		})
	}
}

func TestStatement_LapsesAtMidnightInThePracticesZone(t *testing.T) {
	midnight := time.Date(2027, 3, 21, 4, 0, 0, 0, time.UTC)
	for name, tc := range map[string]struct {
		at   time.Time
		want []string
	}{
		"a minute before midnight Eastern": {midnight.Add(-time.Minute), nil},
		"midnight Eastern":                 {midnight, []string{codeStatementExpired}},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, fixture.At(tc.at))
			e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
			e.signStatement("2026-03-20")

			e.wantCodes(e.readyDraft(), tc.want...)
		})
	}
}

func TestStatement_APlansClaimDoesNotAskForOne(t *testing.T) {
	e := newEnv(t)
	e.onPlan(planFidelis, clearinghouse.TransactionRemittance)
	e.signStatement("")
	v := e.readyDraft()
	e.wantCodes(v)

	e.coveredBy("Fidelis Care")
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()

	if e.claimCalls() != 1 {
		t.Fatal("a plan's Claim was held back by a statement the plan does not ask for")
	}
}

func TestStatement_TheRefusalSaysWhoAndWhatToDo(t *testing.T) {
	e := newEnv(t)
	e.signStatement("2026-03-15")

	want := "Maya Chen: Certification Statement expired March 15, 2027. Sign a new one and enter its date in Program enrollments"
	if got := e.readyDraft().Problems[0]; got.Text != want || got.Overridable {
		t.Fatalf("problem = %+v, want %q and no way past it", got, want)
	}
}

func TestStatement_HoldsBackACorrection(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	draft := e.correct(paid.ClaimID)
	e.signStatement("2026-03-15")

	e.send(draft.ClaimID, http.StatusConflict, claim.SendRequest{})

	if e.submissions("pending") != 0 {
		t.Fatal("a correction went with a lapsed statement")
	}
}

func TestStatement_HoldsBackAWithdrawalUntilItIsSignedAgain(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	e.signStatement("2026-03-15")

	e.void(paid.ClaimID, http.StatusConflict, reasonWithdraw)
	if e.versions(paid.ClaimID) != 1 || e.activityCount("claim_voided") != 0 {
		t.Fatal("a refused withdrawal left a version or an entry behind")
	}

	e.signStatement("2027-03-19")
	e.void(paid.ClaimID, http.StatusOK, reasonWithdraw)
}

func TestStatement_HoldsBackAWithdrawalFiledAgain(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	e.void(paid.ClaimID, http.StatusOK, reasonWithdraw)
	clearinghouse.Script(e.fake, clearinghouse.MethodSubmitClaim, clearinghouse.SubmissionReceipt{Problems: []string{zipProblem}}, nil)
	e.drain()
	e.act(paid.ClaimID, "refile", http.StatusOK)
	e.signStatement("2026-03-15")

	e.send(paid.ClaimID, http.StatusConflict, claim.SendRequest{})

	if e.submissions("pending") != 0 {
		t.Fatal("a withdrawal filed again went with a lapsed statement")
	}
}

func TestStatement_HoldsBackAStatusCheck(t *testing.T) {
	e := newEnv(t)
	e.enrollForStatus()
	v := e.sent()
	e.signStatement("2026-03-15")

	e.checkStatus(v.ClaimID, http.StatusConflict)

	if len(e.fake.Calls(clearinghouse.MethodCheckClaimStatus)) != 0 {
		t.Fatal("the payer was asked with a lapsed statement")
	}
}

func TestStatement_LapsedByTheTimeTheOutboxFilesItIsNotFiledAndCanBeSentAgain(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.signStatement("2026-03-19")

	e.drain()

	if e.claimCalls() != 0 || e.submissions("dead_lettered") != 1 || e.activityCount("claim_send_failed") != 1 {
		t.Fatal("a Claim was filed after the statement lapsed")
	}
	res := reqtest.Expect[struct {
		Message string `json:"message"`
	}](t, http.MethodPost, e.sendURL(v.ClaimID), http.StatusConflict, e.SignedIn, reqtest.JSON(claim.SendRequest{}),
		reqtest.Header("Idempotency-Key", "statement-again"))
	if !strings.HasPrefix(res.Message, "Maya Chen: Certification Statement expired") {
		t.Fatalf("refusal = %q", res.Message)
	}

	e.signStatement("2027-03-19")
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	if e.claimCalls() != 1 {
		t.Fatal("signing again did not let the Claim go")
	}
}

func TestStatement_ADoulaWhoHasLeftDoesNotHoldBackAWithdrawal(t *testing.T) {
	e := newEnv(t)
	second := e.Colleague(fixture.Doula(), fixture.StaffName("Priya Raman"))
	e.Exec(`UPDATE staff SET npi = '1999999984' WHERE id = $1`, second.ID)
	e.enrollDoula(second.ID, "medicaid-ny")
	v := e.draft(e.visitBy(e.Engagement.ID, second.ID, visitDay, 45))
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	e.remit("TRN-1", paying(v.PatientControlNumber, 8437))
	testdb.EndMembership(t, e.DB, e.Practice.ID, second.ID, e.Staff.ID)

	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
}
