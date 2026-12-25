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

const (
	codeStatementExpired = "doula_certification_statement_expired"
	codeStatementGap     = "doula_certification_statement_gap"
	codeGroupMissing     = "group_no_certification_statement"
	codeGroupExpired     = "group_certification_statement_expired"
	codeGroupGap         = "group_certification_statement_gap"

	signedLastYear = "2026-03-01"
	signedAfter    = "2027-03-15"
)

func (e *env) signStatement(dates ...string) {
	e.T.Helper()
	testdb.SignStatements(e.T, e.DB, e.Practice.ID, e.Staff.ID, dates...)
}

func (e *env) signGroupStatement(dates ...string) {
	e.T.Helper()
	testdb.SignStatements(e.T, e.DB, e.Practice.ID, "", dates...)
}

func (e *env) sendAnyway(v claim.View, want int) {
	e.T.Helper()
	e.send(v.ClaimID, want, claim.SendRequest{CoverageConfirmedElsewhere: true, PaymentTrackedElsewhere: true})
}

func (e *env) claimCalls() int {
	e.T.Helper()
	return len(e.fake.Calls(clearinghouse.MethodSubmitClaim))
}

func TestStatement_IsJudgedOnTheDayTheClaimIsSentAndOnTheDayOfCare(t *testing.T) {
	cases := map[string]struct {
		signed []string
		want   []string
	}{
		"lapsed between the Visit and the send":   {[]string{"2026-03-15"}, []string{codeStatementExpired}},
		"sent on the anniversary":                 {[]string{"2026-03-20"}, []string{codeStatementExpired}},
		"sent on the last good day":               {[]string{"2026-03-21"}, nil},
		"care before the first one":               {[]string{dayAfter}, []string{codeStatementGap}},
		"care on the day the first was signed":    {[]string{visitDay}, nil},
		"care in the gap between two":             {[]string{"2026-03-09", signedAfter}, []string{codeStatementGap}},
		"care on the earlier one's anniversary":   {[]string{"2026-03-10", signedAfter}, []string{codeStatementGap}},
		"care on the earlier one's last good day": {[]string{"2026-03-11", signedAfter}, nil},
		"no gap: the earlier one still covers it": {[]string{"2026-06-01", signedAfter}, nil},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.signStatement(tc.signed...)
			v := e.readyDraft()
			e.wantCodes(v, tc.want...)

			want := http.StatusOK
			if len(tc.want) > 0 {
				want = http.StatusConflict
			}
			e.sendAnyway(v, want)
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
			e.signStatement("2026-03-21")

			e.wantCodes(e.readyDraft(), tc.want...)
		})
	}
}

func TestStatement_APlansClaimDoesNotAskForOne(t *testing.T) {
	e := newEnv(t)
	e.onPlan(planFidelis, clearinghouse.TransactionRemittance)
	e.signStatement()
	e.signGroupStatement()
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

	e.signStatement("2026-03-19", "2027-03-19")
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	if e.claimCalls() != 1 {
		t.Fatal("signing again did not let the Claim go")
	}
}

func TestStatement_ADoulaWhoHasLeftDoesNotHoldBackAWithdrawal(t *testing.T) {
	e := newEnv(t)
	second := e.secondDoula()
	v := e.paidFor(second)
	testdb.EndMembership(t, e.DB, e.Practice.ID, second.ID, e.Staff.ID)

	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
}

func TestStatement_TheGroupsOwnIsAskedForOnceForAClaimOfTwoDoulas(t *testing.T) {
	for name, tc := range map[string]struct {
		signed []string
		want   claim.Problem
	}{
		"missing": {nil, claim.Problem{Code: codeGroupMissing,
			Text: "Your group: No Certification Statement on file. Enter the date signed in Claims in Settings"}},
		"lapsed": {[]string{"2026-03-15"}, claim.Problem{Code: codeGroupExpired,
			Text: "Your group: Certification Statement expired March 15, 2027. Sign a new one and enter its date in Claims in Settings"}},
		"not on the day of care": {[]string{signedLastYear, signedAfter}, claim.Problem{Code: codeGroupGap,
			Text: "Your group: No Certification Statement covers March 10, 2027. Enter the date of an earlier one in Claims in Settings, or sign one with an “As of” date on or before that day"}},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			second := e.secondDoula()
			e.signGroupStatement(tc.signed...)

			v := e.draft(e.visit(visitDay, 45), e.visitBy(e.Engagement.ID, second.ID, visitDay, 45))

			var got []claim.Problem
			for _, p := range v.Problems {
				if strings.HasPrefix(p.Code, "group_") {
					got = append(got, p)
				}
			}
			if len(got) != 1 || got[0] != tc.want {
				t.Fatalf("problems = %+v, want once %+v", got, tc.want)
			}
		})
	}
}

func TestStatement_TheGroupsHoldsBackEveryKindOfSendUntilItIsSigned(t *testing.T) {
	e := newEnv(t)
	e.signGroupStatement()
	// Another day than partlyPaid's Visit: the payer pays for one a day.
	v := e.draft(e.visit("2027-03-12", 45))
	e.sendAnyway(v, http.StatusConflict)

	e.signGroupStatement("2027-01-05")
	paid := e.partlyPaid()
	e.signGroupStatement("2026-03-15")
	e.void(paid.ClaimID, http.StatusConflict, reasonWithdraw)
	draft := e.correct(paid.ClaimID)
	e.send(draft.ClaimID, http.StatusConflict, claim.SendRequest{})

	if e.submissions("pending") != 0 {
		t.Fatal("something went with the group's statement lapsed")
	}
}

func TestStatement_TheGroupsLapsedByTheTimeTheOutboxFilesIt(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.sendAnyway(v, http.StatusOK)
	e.signGroupStatement("2026-03-19")

	e.drain()

	if e.claimCalls() != 0 || e.submissions("dead_lettered") != 1 {
		t.Fatal("a Claim was filed after the group's statement lapsed")
	}
}

func TestStatement_OneSignedForAnotherGroupsNPIDoesNotCount(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE certification_statements SET group_npi = '1999999984' WHERE group_npi IS NOT NULL`)

	e.wantCodes(e.readyDraft(), codeGroupMissing)
}

func TestStatement_ADoulaWhoBillsAsAnIndividualIsNotAskedForAGroups(t *testing.T) {
	e := newEnv(t)
	e.asIndividual()
	e.signGroupStatement()

	v := e.readyDraft()

	e.wantCodes(v)
	e.sendAnyway(v, http.StatusOK)
}

func TestStatement_AGapHoldsBackACorrectionAndNeverAWithdrawal(t *testing.T) {
	for name, sign := range map[string]func(*env){
		"the doula's": func(e *env) { e.signStatement(signedLastYear, signedAfter) },
		"the group's": func(e *env) { e.signGroupStatement(signedLastYear, signedAfter) },
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			paid := e.partlyPaid()
			sign(e)

			draft := e.correct(paid.ClaimID)
			e.send(draft.ClaimID, http.StatusConflict, claim.SendRequest{})

			e = newEnv(t)
			paid = e.partlyPaid()
			sign(e)
			e.void(paid.ClaimID, http.StatusOK, reasonWithdraw)
			filed := e.claimCalls()
			e.drain()

			if e.claimCalls() != filed+1 {
				t.Fatal("a withdrawal was held back by a gap on the day of care")
			}
		})
	}
}

func TestStatement_AStatusCheckAsksForTheGroupsOnTheDayItIsMadeOnly(t *testing.T) {
	e := newEnv(t)
	e.enrollForStatus()
	v := e.sent()

	e.signGroupStatement("2026-03-15")
	e.checkStatus(v.ClaimID, http.StatusConflict)
	if len(e.fake.Calls(clearinghouse.MethodCheckClaimStatus)) != 0 {
		t.Fatal("the payer was asked with the group's statement lapsed")
	}

	e.signGroupStatement(signedAfter)
	e.checkStatus(v.ClaimID, http.StatusOK)
}

func TestStatement_AClaimFoundInAGapByTheOutboxIsNotFiled(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.sendAnyway(v, http.StatusOK)
	e.signStatement(signedAfter)

	e.drain()

	if e.claimCalls() != 0 || e.submissions("dead_lettered") != 1 {
		t.Fatal("a Claim for care no statement covers was filed")
	}
}
