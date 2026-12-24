package engagement_test

import (
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	fidelisName        = "Fidelis Care"
	reportedLast       = "Okafor-Smith"
	medicaidName       = "Medicaid"
	reasonUnavailable  = "unavailable"
	reasonNotAnswering = "not_answering"
	nyFFSPayerID       = "MCDNY"
	periodStart        = "2027-01-01"
	claimsAlias        = "claims"
	agreementRequired  = "agreement_required"
)

// ready accepts the agreement, gives the Practice an NPI and the Client the
// name and date of birth a check sends.
func (e *env) ready() {
	e.T.Helper()
	e.Exec(`INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind)
	        VALUES ($1, 'practice', $1, 'baa_accepted', '{"baaVersion":"2027-01-01"}', 'system')`, e.Practice.ID)
	e.Exec(`UPDATE practices SET billing_npi = '1111111112' WHERE id = $1`, e.Practice.ID)
	e.Exec(`UPDATE clients SET family_name = 'Okafor', date_of_birth = '1994-03-02' WHERE id = $1`, e.Engagement.Client.ID)
}

func activePlan(name string) clearinghouse.EligibilityResult {
	return clearinghouse.EligibilityResult{
		Plans: []clearinghouse.Plan{{Name: name, Active: true, From: "2026-01-01", Through: "2027-12-31"}},
		Name:  clearinghouse.Person{FirstName: "Amara", LastName: reportedLast}, DateOfBirth: "1994-03-02",
		Raw: []byte(`{"raw":true}`),
	}
}

func (e *env) script(res clearinghouse.EligibilityResult, err error) {
	clearinghouse.Script(e.Clearinghouse, clearinghouse.MethodCheckEligibility, res, err)
}

func (e *env) check(periodID string, want int) engagement.PayerPeriod {
	e.T.Helper()
	return reqtest.Expect[engagement.PayerPeriod](e.T, http.MethodPost, e.engagementURL("/payer-periods/"+periodID+"/eligibility-check"), want, e.SignedIn,
		reqtest.Header("Idempotency-Key", nextPayerKey()))
}

func (e *env) storedChecks() int {
	e.T.Helper()
	var n int
	if err := e.DB.Admin.QueryRowContext(e.T.Context(), `SELECT count(*) FROM eligibility_checks WHERE engagement_id = $1`, e.Engagement.ID).Scan(&n); err != nil {
		e.T.Fatal(err)
	}
	return n
}

func TestRecordPayer_ACoveredCheckConfirmsAndKeepsTheRawResponse(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.script(activePlan(medicaidName), nil)
	got := e.recordPayer(medicaid(periodStart), http.StatusCreated)
	if !got.Confirmed || got.ConfirmedAt == "" || got.LastCheck == nil || got.LastCheck.Outcome != engagement.EligibilityCovered {
		t.Fatalf("period = %+v", got)
	}
	var first, last, raw string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT reported_first_name, reported_last_name, convert_from(raw, 'UTF8') FROM eligibility_checks WHERE engagement_id = $1`, e.Engagement.ID).Scan(&first, &last, &raw); err != nil {
		t.Fatal(err)
	}
	if first != "Amara" || last != reportedLast || raw != `{"raw":true}` {
		t.Fatalf("stored %q %q %q", first, last, raw)
	}
	if e.countActivity("eligibility_checked") != 1 {
		t.Fatal("want one eligibility_checked entry")
	}
	req := e.Clearinghouse.Calls(clearinghouse.MethodCheckEligibility)[0].Arg.(clearinghouse.EligibilityRequest)
	if req.PayerID != nyFFSPayerID || req.ProviderNPI != "1111111112" || req.MemberID != memberID {
		t.Fatalf("request = %+v", req)
	}
	listed := e.payers()[0]
	if listed.LastCheck == nil || listed.LastCheck.PlanName != medicaidName || !listed.Confirmed {
		t.Fatalf("listed = %+v", listed)
	}
}

func TestRecordPayer_TheNamedManagedCarePlanIsSetWithDoulaCloudAsActor(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.script(activePlan(fidelisName), nil)
	got := e.recordPayer(medicaid(periodStart), http.StatusCreated)
	if got.Plan != nyPlan || got.Kind != engagement.PayerMedicaidManaged {
		t.Fatalf("period = %+v", got)
	}
	var n int
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT count(*) FROM activity WHERE subject_id = $1 AND action = 'payer_changed' AND actor_kind = 'system'`, e.Engagement.ID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("system payer_changed entries = %d, %v", n, err)
	}
}

func TestRecordPayer_ANamedPlanThePracticeIsNotEnrolledWith(t *testing.T) {
	t.Run("a plan the rates file does not hold", func(t *testing.T) {
		e := newPayerEnv(t)
		e.ready()
		e.script(activePlan("Unknown Health of Albany"), nil)
		req := medicaid(periodStart)
		req.Kind = engagement.PayerMedicaidManaged
		got := e.recordPayer(req, http.StatusCreated)
		if got.LastCheck.Outcome != engagement.EligibilityPlanNotEnrolled || !got.Confirmed {
			t.Fatalf("period = %+v", got)
		}
	})
	t.Run("a plan with no live claims enrollment", func(t *testing.T) {
		e := newPayerEnv(t)
		e.ready()
		e.Enrollment.refuse("95308", clearinghouse.TransactionClaims)
		e.script(activePlan("Independent Health"), nil)
		got := e.recordPayer(medicaid(periodStart), http.StatusCreated)
		if got.LastCheck.Outcome != engagement.EligibilityPlanNotEnrolled || got.Plan != "mmc-ny-independent-health" {
			t.Fatalf("period = %+v", got)
		}
	})
}

func TestCheckPayer_NotCoveredOnTheDateUnconfirmsAndKeepsThePayer(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.script(activePlan(medicaidName), nil)
	period := e.recordPayer(medicaid(periodStart), http.StatusCreated)
	e.script(clearinghouse.EligibilityResult{Plans: []clearinghouse.Plan{{Name: medicaidName, Active: true, From: "2025-01-01", Through: "2026-06-30"}}}, nil)
	got := e.check(period.ID, http.StatusOK)
	if got.Confirmed || got.LastCheck.Outcome != engagement.EligibilityNotCovered || len(e.payers()) != 1 {
		t.Fatalf("period = %+v", got)
	}
	e.script(clearinghouse.EligibilityResult{}, nil)
	if got := e.check(period.ID, http.StatusOK); got.LastCheck.Outcome != engagement.EligibilityNotCovered {
		t.Fatalf("no plan at all = %+v", got.LastCheck)
	}
}

func refusedWith(rejections ...clearinghouse.Rejection) clearinghouse.EligibilityResult {
	return clearinghouse.EligibilityResult{Rejections: rejections}
}

func TestCheckPayer_FailuresSayWhichAndLeaveTheConfirmationAlone(t *testing.T) {
	cases := []struct {
		name   string
		res    clearinghouse.EligibilityResult
		err    error
		reason string
	}{
		{"a timeout", clearinghouse.EligibilityResult{}, &clearinghouse.Error{Kind: clearinghouse.Timeout}, "timeout"},
		{"an outage", clearinghouse.EligibilityResult{}, &clearinghouse.Error{Kind: clearinghouse.Unavailable}, reasonUnavailable},
		{"an unknown failure", clearinghouse.EligibilityResult{}, errors.New("boom"), reasonUnavailable},
		{"not configured", clearinghouse.EligibilityResult{}, &clearinghouse.Error{Kind: clearinghouse.NotConfigured}, "not_configured"},
		{"a name mismatch", clearinghouse.EligibilityResult{Rejections: []clearinghouse.Rejection{{Code: "71"}}}, nil, "mismatch"},
		{"the payer cannot answer", clearinghouse.EligibilityResult{Rejections: []clearinghouse.Rejection{{Code: "42"}}}, nil, reasonUnavailable},
		{"the payer is down and takes the same question again", refusedWith(clearinghouse.Rejection{Code: "79"}, clearinghouse.Rejection{Code: "42", Followup: "Resubmission Allowed"}), nil, reasonUnavailable},
		{"the payer will not take the same question again", refusedWith(clearinghouse.Rejection{Code: "42", Followup: "Resubmission Not Allowed"}), nil, reasonNotAnswering},
		{"the payer cannot be reached through the clearinghouse", refusedWith(clearinghouse.Rejection{Code: "79"}), nil, reasonNotAnswering},
		{"another refusal", clearinghouse.EligibilityResult{Rejections: []clearinghouse.Rejection{{Code: "99", Description: "Plan sponsor refused"}}}, nil, "payer_refused"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newPayerEnv(t)
			e.ready()
			e.script(activePlan(medicaidName), nil)
			period := e.recordPayer(medicaid(periodStart), http.StatusCreated)
			e.script(tc.res, tc.err)
			got := e.check(period.ID, http.StatusOK)
			if got.LastCheck.Outcome != engagement.EligibilityFailed || got.LastCheck.Reason != tc.reason || got.LastCheck.Message == "" || !got.Confirmed {
				t.Fatalf("period = %+v, check = %+v", got, got.LastCheck)
			}
		})
	}
}

func TestCheckPayer_WithoutTheClientsLastNameOrBirthDateNothingIsAsked(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.Exec(`UPDATE clients SET date_of_birth = NULL WHERE id = $1`, e.Engagement.Client.ID)
	got := e.recordPayer(medicaid(periodStart), http.StatusCreated)
	if got.LastCheck.Reason != "details_missing" || len(e.Clearinghouse.Calls(clearinghouse.MethodCheckEligibility)) != 0 || e.storedChecks() != 1 {
		t.Fatalf("check = %+v", got.LastCheck)
	}
}

func TestRecordPayer_RefusedChecksStillRecordThePayer(t *testing.T) {
	cases := []struct {
		name   string
		setup  func(e *env)
		reason string
	}{
		{"no agreement", func(*env) {}, agreementRequired},
		{"no NPI", func(e *env) { e.Exec(`UPDATE practices SET billing_npi = NULL WHERE id = $1`, e.Practice.ID) }, "npi_missing"},
		{"no live eligibility enrollment", func(e *env) { e.Enrollment.refuse(nyFFSPayerID, clearinghouse.TransactionEligibility) }, "not_enrolled"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newPayerEnv(t)
			if tc.reason != agreementRequired {
				e.ready()
			}
			tc.setup(e)
			got := e.recordPayer(medicaid(periodStart), http.StatusCreated)
			if got.LastCheck.Outcome != engagement.EligibilityRefused || got.LastCheck.Reason != tc.reason || got.Confirmed {
				t.Fatalf("check = %+v", got.LastCheck)
			}
			if e.storedChecks() != 0 || len(e.Clearinghouse.CallLog()) != 0 || len(e.payers()) != 1 || e.payers()[0].LastCheck != nil {
				t.Fatal("a refused check must call nothing and store nothing")
			}
		})
	}
}

func TestRecordPayer_TheAgreementRefusalSendsAnOwnerToBillingSetupAndAnyoneElseToAnOwner(t *testing.T) {
	for _, tc := range []struct {
		role    fixture.RoleCase
		asksOne bool
	}{
		{fixture.OwnerCase, false},
		{fixture.AdminCase, true},
		{fixture.EmployeeDoulaCase, true},
	} {
		t.Run(tc.role.Name, func(t *testing.T) {
			e := newPayerEnv(t, signedInAs(tc.role.Opts...))
			got := e.recordPayer(medicaid(periodStart), http.StatusCreated)
			if got.LastCheck.Reason != agreementRequired {
				t.Fatalf("check = %+v", got.LastCheck)
			}
			if asks := strings.Contains(got.LastCheck.Message, "Ask an Owner"); asks != tc.asksOne {
				t.Fatalf("message = %q, asks an Owner = %v, want %v", got.LastCheck.Message, asks, tc.asksOne)
			}
			if !strings.Contains(got.LastCheck.Message, "in Claims in Settings") {
				t.Fatalf("message = %q does not name Claims in Settings", got.LastCheck.Message)
			}
		})
	}
}

func TestRecordPayer_TricareHasNoPayerIDYet(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	got := e.recordPayer(engagement.PayerRequest{Kind: engagement.PayerTricare, MemberID: memberID, Sex: "F", EffectiveFrom: periodStart}, http.StatusCreated)
	if got.LastCheck.Reason != "unsupported" {
		t.Fatalf("check = %+v", got.LastCheck)
	}
}

func TestCheckPayer_OnDemandRefusals(t *testing.T) {
	t.Run("the agreement", func(t *testing.T) {
		e := newPayerEnv(t)
		period := e.recordPayer(medicaid(periodStart), http.StatusCreated)
		body := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.engagementURL("/payer-periods/"+period.ID+"/eligibility-check"), http.StatusConflict, e.SignedIn,
			reqtest.Header("Idempotency-Key", nextPayerKey()))
		if body.Code != apierr.CodeClaimsAgreementRequired {
			t.Fatalf("body = %+v", body)
		}
	})
	t.Run("a missing NPI", func(t *testing.T) {
		e := newPayerEnv(t)
		e.ready()
		period := e.recordPayer(medicaid(periodStart), http.StatusCreated)
		e.Exec(`UPDATE practices SET billing_npi = NULL WHERE id = $1`, e.Practice.ID)
		e.check(period.ID, http.StatusConflict)
	})
	t.Run("a Payer that is not there", func(t *testing.T) {
		e := newPayerEnv(t)
		e.check("00000000-0000-0000-0000-000000000000", http.StatusNotFound)
	})
}

func TestCheckPayer_RolesMayCheck(t *testing.T) {
	eachFactWriter(t, func(t *testing.T, e *env, wantOK bool) {
		e.ready()
		e.Exec(`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from)
		        VALUES ($1, $2, 'medicaid_ffs', 'NY', 'medicaid-ny', $3, 'F', $4)`, e.Practice.ID, e.Engagement.ID, memberID, periodStart)
		var id string
		if err := e.DB.Admin.QueryRowContext(t.Context(), `SELECT id FROM payer_periods WHERE engagement_id = $1`, e.Engagement.ID).Scan(&id); err != nil {
			t.Fatal(err)
		}
		e.script(activePlan(medicaidName), nil)
		reqtest.ExpectStatus(t, http.MethodPost, e.engagementURL("/payer-periods/"+id+"/eligibility-check"), okOrForbidden(wantOK), e.SignedIn,
			reqtest.Header("Idempotency-Key", nextPayerKey()))
	}, fixture.At(midJanuary), fixture.InPractice(fixture.FlagOn(flag.MedicaidBilling)))
}

func TestCheckOnDate_ChecksThePayerInForceOnTheDay(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.script(activePlan(medicaidName), nil)
	e.recordPayer(medicaid(periodStart), http.StatusCreated)
	checker := engagement.NewEligibility(e.Clearinghouse, e.Enrollment)
	tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID), testdb.Staff(e.Staff.ID))
	defer func() { _ = tx.Rollback() }()

	day := time.Date(2027, 2, 3, 0, 0, 0, 0, time.UTC)
	dayAfter := clock.Into(t.Context(), func() time.Time { return time.Date(2027, 2, 4, 17, 0, 0, 0, time.UTC) })
	e.script(activePlan(medicaidName), nil)
	res, err := checker.CheckOnDate(dayAfter, tx, e.Practice.ID, e.Engagement.ID, e.Staff.ID, day)
	if err != nil || res.Outcome.Outcome != engagement.EligibilityCovered || res.LastName != reportedLast || res.DateOfBirth != "1994-03-02" || res.CheckID == "" {
		t.Fatalf("res = %+v, err = %v", res, err)
	}
	last := e.Clearinghouse.Calls(clearinghouse.MethodCheckEligibility)
	if got := last[len(last)-1].Arg.(clearinghouse.EligibilityRequest).DateOfService; got != "2027-02-03" {
		t.Fatalf("date of service = %q", got)
	}

	lateThatEvening := clock.Into(t.Context(), func() time.Time { return time.Date(2027, 2, 4, 3, 0, 0, 0, time.UTC) })
	e.script(activePlan(medicaidName), nil)
	res, err = checker.CheckOnDate(lateThatEvening, tx, e.Practice.ID, e.Engagement.ID, e.Staff.ID, day)
	if err != nil || res.Outcome.DateOfService != "2027-02-03" {
		t.Fatalf("res = %+v, err = %v, want the day kept on the check", res, err)
	}
	last = e.Clearinghouse.Calls(clearinghouse.MethodCheckEligibility)
	if got := last[len(last)-1].Arg.(clearinghouse.EligibilityRequest).DateOfService; got != "" {
		t.Fatalf("date of service = %q, want none for today in the Practice's zone", got)
	}

	var refusal *engagement.RefusedError
	monthBefore := clock.Into(t.Context(), func() time.Time { return midJanuary })
	if _, err := checker.CheckOnDate(monthBefore, tx, e.Practice.ID, e.Engagement.ID, e.Staff.ID, day); !errors.As(err, &refusal) || refusal.Reason != "later_month" {
		t.Fatalf("err = %v, want a day in a later month refused", err)
	}
	if _, err := checker.CheckOnDate(t.Context(), tx, e.Practice.ID, e.Engagement.ID, e.Staff.ID, time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)); !errors.As(err, &refusal) || refusal.Reason != "not_a_checked_payer" {
		t.Fatalf("err = %v", err)
	}
	if _, err := checker.CheckOnDate(t.Context(), tx, e.Practice.ID, "00000000-0000-0000-0000-000000000000", e.Staff.ID, day); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("err = %v", err)
	}
}

func (e *env) adminTx() *sql.Tx {
	e.T.Helper()
	tx := e.DB.BeginAs(e.T, testdb.Practice(e.Practice.ID), testdb.Staff(e.Staff.ID))
	e.T.Cleanup(func() { _ = tx.Rollback() })
	return tx
}

func TestCheckOnDate_RefusesAnErasedClientWithoutAskingThePayer(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.recordPayer(medicaid(periodStart), http.StatusCreated)
	e.Exec(`UPDATE clients SET erased_at = now(), erased_by_kind = 'system' WHERE id = $1`, e.Engagement.Client.ID)
	before := len(e.Clearinghouse.Calls(clearinghouse.MethodCheckEligibility))
	tx := e.adminTx()

	var refusal *engagement.RefusedError
	_, err := engagement.NewEligibility(e.Clearinghouse, e.Enrollment).CheckOnDate(t.Context(), tx, e.Practice.ID, e.Engagement.ID, e.Staff.ID, time.Date(2027, 1, 15, 0, 0, 0, 0, time.UTC))
	if !errors.As(err, &refusal) || refusal.Reason != "client_erased" {
		t.Fatalf("err = %v, want the erased Client refused", err)
	}
	if n := len(e.Clearinghouse.Calls(clearinghouse.MethodCheckEligibility)); n != before {
		t.Fatalf("the payer was asked %d times about an erased Client", n-before)
	}
}

func TestCheckOnDate_WithoutAClearinghouseRefusesAsNotSetUp(t *testing.T) {
	var none *engagement.Eligibility
	e := newPayerEnv(t)
	e.recordPayer(medicaid(periodStart), http.StatusCreated)
	tx := e.adminTx()
	var refusal *engagement.RefusedError
	if _, err := none.CheckOnDate(t.Context(), tx, e.Practice.ID, e.Engagement.ID, e.Staff.ID, time.Date(2027, 2, 3, 0, 0, 0, 0, time.UTC)); !errors.As(err, &refusal) || refusal.Reason != "not_configured" || refusal.Error() == "" {
		t.Fatalf("err = %v", err)
	}
}

func TestEligibilityActivityCarriesThePayerAndTheOutcome(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.script(activePlan(medicaidName), nil)
	e.recordPayer(medicaid(periodStart), http.StatusCreated)
	got := e.entryOf(e.Staff, activity.ActionEligibilityChecked, e.Staff.Name).Facts.Values
	if len(got) != 2 || got[factPayer] != nyMedicaid || got["outcome"] != "covered" {
		t.Fatalf("facts = %v, want the Payer and covered, and nothing else", got)
	}
}

func TestCheckPayer_ALapsedStatementStopsAFeeForServiceCheckBeforeItIsAskedOrStored(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.Exec(`UPDATE staff SET npi = '1999999984' WHERE id = $1`, e.Staff.ID)
	testdb.SignStatements(t, e.DB, e.Practice.ID, "", "2025-06-01")

	got := e.recordPayer(medicaid(periodStart), http.StatusCreated)

	want := "Your group: Certification Statement expired June 1, 2026. Sign a new one and enter its date in Claims in Settings, then check again."
	if got.LastCheck == nil || got.LastCheck.Reason != "statement_lapsed" || got.LastCheck.Message != want {
		t.Fatalf("last check = %+v, want %q", got.LastCheck, want)
	}
	refused := apierrtest.Expect(t, http.MethodPost, e.engagementURL("/payer-periods/"+got.ID+"/eligibility-check"), http.StatusConflict, e.SignedIn,
		reqtest.Header("Idempotency-Key", nextPayerKey()))
	if refused.Message != want || e.storedChecks() != 0 || len(e.Clearinghouse.Calls(clearinghouse.MethodCheckEligibility)) != 0 {
		t.Fatalf("refusal = %q with %d checks stored", refused.Message, e.storedChecks())
	}

	testdb.SignStatements(t, e.DB, e.Practice.ID, "", "2026-06-01")
	e.script(activePlan(medicaidName), nil)
	if again := e.check(got.ID, http.StatusOK); !again.Confirmed {
		t.Fatalf("after signing again = %+v, want confirmed", again)
	}
}

func TestCheckPayer_APlansCheckDoesNotAskForTheStatement(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.Exec(`UPDATE staff SET npi = '1999999984' WHERE id = $1`, e.Staff.ID)
	e.script(activePlan(fidelisName), nil)
	req := medicaid(periodStart)
	req.Kind, req.Plan = engagement.PayerMedicaidManaged, nyPlan

	if got := e.recordPayer(req, http.StatusCreated); !got.Confirmed {
		t.Fatalf("period = %+v, want the plan's check made with no statement on file", got)
	}
}

func TestRecordPayer_WithMedicaidBillingOffSavesThePayerAndAsksNobody(t *testing.T) {
	for _, kind := range []engagement.PayerKind{engagement.PayerMedicaidFFS, engagement.PayerMedicaidManaged, engagement.PayerTricare} {
		t.Run(string(kind), func(t *testing.T) {
			e := newEnv(t, fixture.At(midJanuary))
			e.ready()
			req := medicaid(periodStart)
			req.Kind = kind
			if kind == engagement.PayerTricare {
				req.Jurisdiction = ""
			}
			got := e.recordPayer(req, http.StatusCreated)
			if got.Kind != kind || got.Confirmed || got.LastCheck != nil {
				t.Fatalf("period = %+v, want it saved with no check to show", got)
			}
			if listed := e.payers(); len(listed) != 1 || listed[0].LastCheck != nil {
				t.Fatalf("listed = %+v", listed)
			}
			if len(e.asked()) != 0 || e.storedChecks() != 0 || e.countActivity("eligibility_checked") != 0 {
				t.Fatal("want no call to the clearinghouse and no check on record")
			}
		})
	}
}
