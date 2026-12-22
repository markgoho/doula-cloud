package engagement_test

import (
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

const (
	midFebruary   = "2027-02-15"
	firstFebruary = "2027-02-01"
)

func (e *env) asked() []clearinghouse.EligibilityRequest {
	e.T.Helper()
	var out []clearinghouse.EligibilityRequest
	for _, call := range e.Clearinghouse.Calls(clearinghouse.MethodCheckEligibility) {
		out = append(out, call.Arg.(clearinghouse.EligibilityRequest))
	}
	return out
}

func TestRecordPayer_APayerFromALaterMonthIsRecordedAndNotAskedAbout(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	got := e.recordPayer(medicaid(midFebruary), http.StatusCreated)
	if got.CheckOpensOn != firstFebruary || got.LastCheck != nil || got.Confirmed {
		t.Fatalf("period = %+v, want a check that opens on %s", got, firstFebruary)
	}
	listed := e.payers()
	if len(listed) != 1 || listed[0].CheckOpensOn != firstFebruary {
		t.Fatalf("listed = %+v, want the Payer with the day its check opens", listed)
	}
	refused := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.engagementURL("/payer-periods/"+got.ID+"/eligibility-check"), http.StatusConflict, e.SignedIn,
		reqtest.Header("Idempotency-Key", nextPayerKey()))
	if !strings.Contains(refused.Message, "Feb 1, 2027") || strings.Contains(refused.Message, "Check the details") {
		t.Fatalf("message = %q", refused.Message)
	}
	if ended := e.endPayer(got.ID, "2027-03-31", http.StatusOK); ended.CheckOpensOn != firstFebruary {
		t.Fatalf("ended = %+v", ended)
	}
	if len(e.asked()) != 0 || e.storedChecks() != 0 {
		t.Fatal("a check about a later month must ask and store nothing")
	}
}

func TestCheckPayer_TheMonthTurnsAtMidnightInThePracticesZone(t *testing.T) {
	e := newEnv(t, fixture.At(time.Date(2027, time.February, 1, 4, 59, 0, 0, time.UTC)))
	e.ready()
	e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
	period := e.recordPayer(medicaid(midFebruary), http.StatusCreated)
	if period.CheckOpensOn != firstFebruary || len(e.asked()) != 0 {
		t.Fatalf("period = %+v, want it still waiting at 11:59 pm on Jan 31", period)
	}
	e.MoveClockTo(time.Date(2027, time.February, 1, 5, 0, 0, 0, time.UTC))
	e.script(activePlan(medicaidName), nil)
	got := e.check(period.ID, http.StatusOK)
	if got.CheckOpensOn != "" || !got.Confirmed {
		t.Fatalf("period = %+v, want it checked at midnight on Feb 1", got)
	}
	if asked := e.asked(); len(asked) != 1 || asked[0].DateOfService != midFebruary {
		t.Fatalf("asked = %+v, want %s", asked, midFebruary)
	}
}

func TestRecordPayer_ALaterDateInsideTheMonthIsAskedAbout(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.script(activePlan(medicaidName), nil)
	got := e.recordPayer(medicaid("2027-01-31"), http.StatusCreated)
	if asked := e.asked(); got.CheckOpensOn != "" || len(asked) != 1 || asked[0].DateOfService != "2027-01-31" {
		t.Fatalf("period = %+v, asked = %+v", got, asked)
	}
}

func TestRecordPayer_NothingSaysACheckOpensForAPayerThatIsNeverChecked(t *testing.T) {
	elsewhere := medicaid(midFebruary)
	elsewhere.Jurisdiction = "CA"
	for name, req := range map[string]engagement.PayerRequest{
		"private pay":                       {Kind: engagement.PayerPrivatePay, EffectiveFrom: midFebruary},
		"a payer DoulaCloud cannot ask yet": elsewhere,
	} {
		t.Run(name, func(t *testing.T) {
			e := newPayerEnv(t)
			e.ready()
			if got := e.recordPayer(req, http.StatusCreated); got.CheckOpensOn != "" {
				t.Fatalf("period = %+v", got)
			}
		})
	}
}

func TestCheckPayer_ADateMoreThanAYearAgoIsAskedAboutAndARefusalNamesTheDate(t *testing.T) {
	for _, code := range []string{"57", "62", "63"} {
		t.Run(code, func(t *testing.T) {
			e := newPayerEnv(t)
			e.ready()
			e.Exec(`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from, effective_to)
			        VALUES ($1, $2, 'medicaid_ffs', 'NY', 'medicaid-ny', $3, 'F', '2025-01-01', '2025-02-01')`, e.Practice.ID, e.Engagement.ID, memberID)
			e.script(clearinghouse.EligibilityResult{Rejections: []clearinghouse.Rejection{{Code: code, Description: "Date of Service"}}}, nil)
			got := e.check(e.payers()[0].ID, http.StatusOK)
			if asked := e.asked(); len(asked) != 1 || asked[0].DateOfService != "2025-02-01" {
				t.Fatalf("asked = %+v", asked)
			}
			for _, check := range []*engagement.EligibilityOutcome{got.LastCheck, e.payers()[0].LastCheck} {
				if check.Reason != "date_refused" || !strings.Contains(check.Message, "Feb 1, 2025") || strings.Contains(check.Message, "Check the details") {
					t.Fatalf("check = %+v", check)
				}
			}
		})
	}
}

func TestListPayers_ARefusalReadsAsARefusalWhenItIsReadAgain(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.script(clearinghouse.EligibilityResult{Rejections: []clearinghouse.Rejection{{Code: "99", Description: "Plan sponsor refused"}}}, nil)
	e.recordPayer(medicaid(periodStart), http.StatusCreated)
	if got := e.payers()[0].LastCheck; !strings.HasPrefix(got.Message, "The payer refused the check") {
		t.Fatalf("check = %+v", got)
	}
}

func TestPayerRoutes_RefuseAPracticeZoneThatWillNotLoad(t *testing.T) {
	e := newPayerEnv(t)
	e.ready()
	e.script(activePlan(medicaidName), nil)
	period := e.recordPayer(medicaid(periodStart), http.StatusCreated)
	e.Exec(`UPDATE practices SET timezone = 'Not/AZone' WHERE id = $1`, e.Practice.ID)

	reqtest.ExpectStatus(t, http.MethodGet, e.engagementURL("/payer-periods"), http.StatusInternalServerError, e.SignedIn)
	e.check(period.ID, http.StatusInternalServerError)
	e.endPayer(period.ID, "2027-06-30", http.StatusInternalServerError)
	e.recordPayer(medicaid(marchFirst), http.StatusInternalServerError)
	private := engagement.PayerRequest{Kind: engagement.PayerPrivatePay, EffectiveFrom: marchFirst}
	e.recordPayer(private, http.StatusInternalServerError)
	var rows int
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT count(*) FROM payer_periods WHERE engagement_id = $1 AND effective_to IS NULL`, e.Engagement.ID).Scan(&rows); err != nil || rows != 1 || e.countActivity("payer_changed") != 0 {
		t.Fatalf("open periods = %d, %v, want the refused writes to leave the record alone", rows, err)
	}

	tx, err := e.DB.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback() }()
	checker := engagement.NewEligibility(e.Clearinghouse, e.Enrollment)
	_, err = checker.CheckOnDate(t.Context(), tx, e.Practice.ID, e.Engagement.ID, e.Staff.ID, time.Date(2027, 1, 15, 0, 0, 0, 0, time.UTC))
	var refusal *engagement.RefusedError
	if err == nil || errors.As(err, &refusal) {
		t.Fatalf("err = %v, want the zone's own error", err)
	}
}
