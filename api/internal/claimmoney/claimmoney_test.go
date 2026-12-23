package claimmoney_test

import (
	"encoding/base64"
	"fmt"
	"maps"
	"net/http"
	"net/url"
	"os"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claimmoney"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

var today = time.Date(2027, 3, 20, 16, 0, 0, 0, time.UTC)

const (
	listPath = "/claim-payments"
	nyMedic  = "NEW YORK STATE MEDICAID"
	nyAlt    = "MEDICAID NY"
	nyOurs   = "New York Medicaid"
	mcPlan   = "FIDELIS CARE"
	unlisted = "not-in-the-rates-file"
	noName   = "Payer not named"
)

type env struct {
	*fixture.Scene
	counter int
	payerID string
}

func newEnv(t *testing.T, staff ...fixture.StaffOption) *env {
	t.Helper()
	if len(staff) == 0 {
		staff = []fixture.StaffOption{fixture.Owner()}
	}
	scene := fixture.NewScene(t, fixture.Routes(func(g *staffauth.GatedRouter, _ *idempotency.Router) { claimmoney.Mount(g) }),
		fixture.SignedInAs(staff...), fixture.WithEngagement(), fixture.At(today))
	return &env{Scene: scene, payerID: "medicaid-ny"}
}

func (e *env) list(query string, want int) claimmoney.Response {
	e.T.Helper()
	return reqtest.Expect[claimmoney.Response](e.T, http.MethodGet, e.PracticeURL(listPath+query), want, e.SignedIn)
}

// claimOf seeds a Claim on the Engagement with one frozen version of one line
// expected at expected cents, and returns its id and version id.
func (e *env) claimOf(practiceID, engagementID, staffID string, expected int) (claimID, versionID string) {
	e.T.Helper()
	e.counter++
	db := e.DB.Admin
	if testdb.Scalar[int](e.T, db, `SELECT count(*) FROM payer_periods WHERE engagement_id = $1`, engagementID) == 0 {
		e.Exec(`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from)
		        VALUES ($1, $2, 'medicaid_ffs', 'NY', 'medicaid-ny', 'AB12345C', 'F', '2027-01-01')`, practiceID, engagementID)
	}
	period := testdb.Scalar[string](e.T, db, `SELECT id FROM payer_periods WHERE engagement_id = $1`, engagementID)
	claimID = testdb.Scalar[string](e.T, db, `INSERT INTO claims (practice_id, engagement_id) VALUES ($1, $2) RETURNING id`, practiceID, engagementID)
	versionID = testdb.Scalar[string](e.T, db,
		`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, status, frozen_at)
		 VALUES ($1, $2, 1, '1', $3, 'frozen', now()) RETURNING id`, practiceID, claimID, fmt.Sprintf("PCN%d", e.counter))
	visit := testdb.Scalar[string](e.T, db,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, '2027-03-10T15:00:00Z') RETURNING id`, engagementID, staffID)
	e.Exec(`INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
	                                 procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region, expected_cents)
	        VALUES ($1, $2, 1, $3, '2027-03-10', $7, 'medicaid-ny', $4, 'perinatal', 'T1032', 1, '12', 'Z32.2', $5, 'rest-of-state', $6)`,
		practiceID, versionID, visit, period, staffID, expected, e.payerID)
	return claimID, versionID
}

// pay records what a remittance paid on a version.
func (e *env) pay(practiceID, claimID, versionID, trace, payer, paidOn string, cents int) {
	e.T.Helper()
	e.counter++
	file := testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO claim_files (practice_id, kind, transaction_id, received_at, contents)
		 VALUES ($1, 'remittance', $2, now(), '{}') RETURNING id`, practiceID, fmt.Sprintf("835-%d", e.counter))
	e.Exec(`INSERT INTO claim_payments (practice_id, claim_id, version_id, file_id, trace_number, payer_name, paid_on, paid_cents, received_at)
	        VALUES ($1, $2, $3, $4, $5, $6, NULLIF($7, '')::date, $8, $9)`,
		practiceID, claimID, versionID, file, trace, payer, paidOn, cents, received(paidOn))
}

// received is when the remittance arrived: the day it paid, so a Claim's
// payments are read in the order they were paid, or today when it named none.
func received(paidOn string) time.Time {
	if paidOn == "" {
		return today
	}
	day, err := time.Parse(time.DateOnly, paidOn)
	if err != nil {
		panic(err)
	}
	return day.Add(12 * time.Hour)
}

func (e *env) seed(trace, payer, paidOn string, cents int) string {
	claimID, versionID := e.claimOf(e.Practice.ID, e.Engagement.ID, e.Staff.ID, 9375)
	e.pay(e.Practice.ID, claimID, versionID, trace, payer, paidOn, cents)
	return claimID
}

func TestList_APaidAndAPartlyPaidClaimShowByPayerAndDayAndTouchNoInvoice(t *testing.T) {
	e := newEnv(t)
	paid := e.seed("TRN-1", nyMedic, "2027-03-18", 9375)
	part := e.seed("TRN-1", nyMedic, "2027-03-18", 5000)
	e.payerID = unlisted
	e.seed("TRN-2", mcPlan, "2027-03-12", 9375)
	invoices := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM invoices`)

	got := e.list("", http.StatusOK)

	if len(got.Deposits) != 2 || got.DepositCount != 2 || got.TotalCents != 9375+5000+9375 || got.HasMore {
		t.Fatalf("response = %+v", got)
	}
	first := got.Deposits[0]
	if first.TraceNumber != "TRN-1" || first.PayerName != nyOurs || first.PaidOn != "2027-03-18" || first.TotalCents != 14375 || len(first.Claims) != 2 {
		t.Fatalf("newest deposit = %+v", first)
	}
	states := map[string]claimmoney.State{}
	for _, c := range first.Claims {
		states[c.ClaimID] = c.State
		if c.ServiceOn != "2027-03-10" || c.ExpectedCents != 9375 || c.ClientName == "" || c.EngagementID != e.Engagement.ID {
			t.Errorf("claim = %+v", c)
		}
	}
	if states[paid] != claimmoney.StatePaid || states[part] != claimmoney.StatePaidInPart {
		t.Errorf("states = %v", states)
	}
	if len(got.Payers) != 2 || got.Payers[0].PayerName != nyOurs || got.Payers[0].TotalCents != 14375 || got.Payers[0].ClaimCount != 2 || got.Payers[1].PayerName != mcPlan {
		t.Errorf("payers = %+v", got.Payers)
	}
	if after := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM invoices`); after != invoices {
		t.Errorf("invoices changed: %d to %d", invoices, after)
	}
}

func TestList_TwoSpellingsOfOnePayerAreOnePayerWithOneTotalAndTheStoredSpellingIsKept(t *testing.T) {
	e := newEnv(t)
	e.seed("TRN-1", nyMedic, "2027-03-18", 9375)
	e.seed("TRN-2", nyAlt, "2027-03-12", 5000)
	e.payerID = unlisted
	e.seed("TRN-3", mcPlan, "2027-03-10", 700)
	e.seed("TRN-4", "", "2027-03-09", 300)

	got := e.list("", http.StatusOK)

	want := []claimmoney.PayerTotal{
		{PayerName: nyOurs, TotalCents: 14375, ClaimCount: 2},
		{PayerName: mcPlan, TotalCents: 700, ClaimCount: 1},
		{PayerName: noName, TotalCents: 300, ClaimCount: 1},
	}
	if fmt.Sprint(got.Payers) != fmt.Sprint(want) {
		t.Errorf("payers = %+v, want %+v", got.Payers, want)
	}
	var sum int64
	for _, p := range got.Payers {
		sum += p.TotalCents
	}
	if sum != got.TotalCents || got.TotalCents != 9375+5000+700+300 {
		t.Errorf("payers sum %d, total %d", sum, got.TotalCents)
	}
	names := map[string]string{}
	for _, d := range got.Deposits {
		names[d.TraceNumber] = d.PayerName
	}
	if names["TRN-1"] != nyOurs || names["TRN-2"] != nyOurs || names["TRN-3"] != mcPlan || names["TRN-4"] != noName {
		t.Errorf("deposit payers = %v", names)
	}
	if stored := testdb.Scalar[string](t, e.DB.Admin, `SELECT payer_name FROM claim_payments WHERE trace_number = 'TRN-2'`); stored != nyAlt {
		t.Errorf("stored payer_name = %q, want the file's %q", stored, nyAlt)
	}
}

func TestList_APaymentWhoseClaimNamesTwoPayersAndADepositOfTwoKeepTheFilesSpelling(t *testing.T) {
	e := newEnv(t)
	mixedClaim, mixedVersion := e.claimOf(e.Practice.ID, e.Engagement.ID, e.Staff.ID, 9375)
	secondVisit := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, '2027-03-11T15:00:00Z') RETURNING id`, e.Engagement.ID, e.Staff.ID)
	e.Exec(`INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
	                                 procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region, expected_cents)
	        SELECT practice_id, version_id, 2, $3, service_date, $2, program_id, payer_period_id, service_id,
	               procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region, expected_cents
	          FROM claim_lines WHERE version_id = $1 AND position = 1`, mixedVersion, unlisted, secondVisit)
	e.pay(e.Practice.ID, mixedClaim, mixedVersion, "TRN-MIX", nyMedic, "2027-03-18", 100)
	e.seed("TRN-SPLIT", nyMedic, "2027-03-17", 200)
	e.pay(e.Practice.ID, mixedClaim, mixedVersion, "TRN-SPLIT", nyMedic, "2027-03-17", 50)

	got := e.list("", http.StatusOK)

	names := map[string]string{}
	for _, d := range got.Deposits {
		names[d.TraceNumber] = d.PayerName
	}
	if names["TRN-MIX"] != nyMedic || names["TRN-SPLIT"] != nyMedic {
		t.Errorf("deposit payers = %v", names)
	}
	if len(got.Payers) != 2 || got.Payers[0].PayerName != nyOurs || got.Payers[0].TotalCents != 200 || got.Payers[1].PayerName != nyMedic || got.Payers[1].TotalCents != 150 {
		t.Errorf("payers = %+v", got.Payers)
	}
}

func TestList_APartPaymentCompletedByALaterOneIsPaidAndAReversalIsNamed(t *testing.T) {
	e := newEnv(t)
	claimID, versionID := e.claimOf(e.Practice.ID, e.Engagement.ID, e.Staff.ID, 9375)
	e.pay(e.Practice.ID, claimID, versionID, "TRN-A", nyMedic, "2027-03-01", 5000)
	e.pay(e.Practice.ID, claimID, versionID, "TRN-B", nyMedic, "2027-03-08", 4375)
	e.pay(e.Practice.ID, claimID, versionID, "TRN-C", nyMedic, "2027-03-15", -4375)

	got := e.list("", http.StatusOK)

	want := map[string]claimmoney.State{"TRN-A": claimmoney.StatePaidInPart, "TRN-B": claimmoney.StatePaid, "TRN-C": claimmoney.StateReversed}
	for _, d := range got.Deposits {
		if len(d.Claims) != 1 || d.Claims[0].State != want[d.TraceNumber] {
			t.Errorf("deposit %s = %+v", d.TraceNumber, d)
		}
	}
	if got.TotalCents != 5000 {
		t.Errorf("total = %d, want the reversal taken off", got.TotalCents)
	}
}

func TestList_ADenialIsNotADepositAndAMissingPayerNameIsSaid(t *testing.T) {
	e := newEnv(t)
	e.seed("TRN-0", nyMedic, "2027-03-18", 0)
	e.payerID = unlisted
	e.seed("TRN-N", "", "", 1000)

	got := e.list("", http.StatusOK)

	if len(got.Deposits) != 1 || got.Deposits[0].PayerName != noName || got.Deposits[0].PaidOn != "2027-03-20" {
		t.Fatalf("deposits = %+v", got.Deposits)
	}
}

func TestList_APeriodNarrowsDepositsAndTotals(t *testing.T) {
	e := newEnv(t)
	e.seed("TRN-1", nyMedic, "2027-03-18", 9375)
	e.payerID = unlisted
	e.seed("TRN-2", mcPlan, "2027-03-12", 9375)

	got := e.list("?paidFrom=2027-03-10&paidTo=2027-03-14", http.StatusOK)

	if len(got.Deposits) != 1 || got.Deposits[0].TraceNumber != "TRN-2" || got.TotalCents != 9375 || len(got.Payers) != 1 {
		t.Fatalf("response = %+v", got)
	}
	for _, q := range []string{"?cursor=not-a-cursor", "?cursor=!!!", "?cursor=" + url.QueryEscape("bm9wZQ")} {
		e.list(q, http.StatusBadRequest)
	}
}

func TestList_RefusesDaysThatAreNotARangeUnderTheDayAtFault(t *testing.T) {
	const (
		from, to         = "paidFrom", "paidTo"
		enterFrom        = "Enter a From day"
		enterTo          = "Enter a To day"
		toBeforeFrom     = "Choose a To day that is the same as the From day or later."
		aDay             = "2027-03-10"
		notARealDay      = "2027-02-30"
		theDayBeforeADay = "2027-03-09"
		wantMessage      = "The days could not be shown."
	)
	e := newEnv(t)
	for name, tc := range map[string]struct {
		query string
		want  map[string]string
	}{
		"To before From":    {"?paidFrom=" + aDay + "&paidTo=" + theDayBeforeADay, map[string]string{to: toBeforeFrom}},
		"From alone":        {"?paidFrom=" + aDay, map[string]string{to: enterTo}},
		"To alone":          {"?paidTo=" + aDay, map[string]string{from: enterFrom}},
		"From is not a day": {"?paidFrom=" + notARealDay + "&paidTo=" + aDay, map[string]string{from: enterFrom}},
		"neither is a day":  {"?paidFrom=x&paidTo=y", map[string]string{from: enterFrom, to: enterTo}},
	} {
		t.Run(name, func(t *testing.T) {
			got := reqtest.Expect[apierr.APIError](t, http.MethodGet, e.PracticeURL(listPath+tc.query), http.StatusBadRequest, e.SignedIn)

			if got.Code != apierr.CodeInvalidArgument || got.Message != wantMessage || !maps.Equal(got.Details, tc.want) {
				t.Fatalf("refusal = %+v, want details %v", got, tc.want)
			}
		})
	}
}

func TestList_TakesOneDayBlankDaysAndDaysStillToCome(t *testing.T) {
	e := newEnv(t)
	e.seed("TRN-1", nyMedic, "2027-03-25", 9375)

	for name, query := range map[string]string{
		"one day still to come": "?paidFrom=2027-03-25&paidTo=2027-03-25",
		"both blank":            "?paidFrom=&paidTo=",
	} {
		if got := e.list(query, http.StatusOK); len(got.Deposits) != 1 {
			t.Errorf("%s: deposits = %+v, want the one dated 2027-03-25", name, got.Deposits)
		}
	}
}

func TestList_PagesByDepositWithAWholePeriodTotal(t *testing.T) {
	e := newEnv(t)
	claimID, versionID := e.claimOf(e.Practice.ID, e.Engagement.ID, e.Staff.ID, 100)
	for i := range 27 {
		e.pay(e.Practice.ID, claimID, versionID, fmt.Sprintf("T%02d", i), nyMedic, "2027-03-01", 100)
	}

	first := e.list("", http.StatusOK)
	if len(first.Deposits) != 25 || !first.HasMore || first.NextCursor == nil || first.TotalCents != 2700 || first.DepositCount != 27 {
		t.Fatalf("first page: %d deposits, more %v, total %d", len(first.Deposits), first.HasMore, first.TotalCents)
	}
	last := first.Deposits[24]
	if held, err := base64.RawURLEncoding.DecodeString(*first.NextCursor); err != nil || string(held) != last.PaidOn+"|"+last.TraceNumber {
		t.Fatalf("the cursor holds %q (%v), want only the day the payer paid and the trace number", held, err)
	}
	second := e.list("?cursor="+url.QueryEscape(*first.NextCursor), http.StatusOK)
	if len(second.Deposits) != 2 || second.HasMore || second.NextCursor != nil || second.TotalCents != 2700 {
		t.Fatalf("second page: %d deposits, more %v", len(second.Deposits), second.HasMore)
	}
	if first.Deposits[24].TraceNumber == second.Deposits[0].TraceNumber {
		t.Error("a deposit is on both pages")
	}
}

func TestList_AnEmptyBookIsAnEmptyList(t *testing.T) {
	e := newEnv(t)

	got := e.list("", http.StatusOK)

	if got.Deposits == nil || got.Payers == nil || len(got.Deposits) != 0 || got.TotalCents != 0 {
		t.Fatalf("response = %+v", got)
	}
}

func TestList_OnlyAnOwnerOrAdminReadsItAndNeverAnotherPracticesMoney(t *testing.T) {
	for name, tc := range map[string]struct {
		staff []fixture.StaffOption
		want  int
	}{
		"owner":      {[]fixture.StaffOption{fixture.Owner()}, http.StatusOK},
		"admin":      {[]fixture.StaffOption{fixture.Admin()}, http.StatusOK},
		"doula":      {[]fixture.StaffOption{fixture.Doula()}, http.StatusForbidden},
		"contractor": {[]fixture.StaffOption{fixture.Doula(), fixture.Contractor()}, http.StatusForbidden},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, tc.staff...)
			other := fixture.Practice(t, e.DB)
			otherStaff := fixture.Staff(t, e.DB, other, fixture.Owner())
			otherEngagement := fixture.Engagement(t, e.DB, other)
			claimID, versionID := e.claimOf(other.ID, otherEngagement.ID, otherStaff.ID, 100)
			e.pay(other.ID, claimID, versionID, "THEIRS", nyMedic, "2027-03-18", 100)

			got := e.list("", tc.want)

			if tc.want == http.StatusOK && (len(got.Deposits) != 0 || got.TotalCents != 0) {
				t.Errorf("read another Practice's money: %+v", got)
			}
		})
	}
}

func TestList_APaymentEnteredFromPaperSaysWhoEnteredItAndWhen(t *testing.T) {
	e := newEnv(t)
	claimID, versionID := e.claimOf(e.Practice.ID, e.Engagement.ID, e.Staff.ID, 9375)
	e.Exec(`INSERT INTO claim_payer_answers (practice_id, claim_id, version_id, given_by, answer, paid_cents, answered_on, recorded_by, recorded_at)
	        VALUES ($1, $2, $3, 'paper', 'paid', 5000, '2027-03-18', $4, $5)`, e.Practice.ID, claimID, versionID, e.Staff.ID, today)

	got := e.list("", http.StatusOK)

	if len(got.Deposits) != 1 || got.TotalCents != 5000 {
		t.Fatalf("response = %+v", got)
	}
	if d := got.Deposits[0]; d.TraceNumber != "" || d.FromPaper == nil || d.FromPaper.EnteredByName == "" || d.FromPaper.EnteredOn != "2027-03-20" {
		t.Fatalf("deposit = %+v, paper = %+v", d, d.FromPaper)
	}
}
