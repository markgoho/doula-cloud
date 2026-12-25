package billingneeds_test

import (
	"context"
	"database/sql"
	"net/http"
	"os"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/billingneeds"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/claimcharge"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/programenrollment"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

const (
	program  = "medicaid-ny"
	statusOn = "active"
	ffs      = "medicaid_ffs"
	march    = "2027-03-01"
)

var now = time.Date(2027, time.March, 10, 15, 0, 0, 0, time.UTC)

type env struct {
	*fixture.Scene
	admin, doula fixture.StaffRecord
	at           time.Time
}

func newEnv(t *testing.T) *env {
	t.Helper()
	s := fixture.NewScene(t, fixture.Routes(func(g *staffauth.GatedRouter, ir *idempotency.Router) {
		billingneeds.Mount(g)
		claim.Mount(g, ir)
		claimcharge.Mount(g, ir)
	}), fixture.At(now), fixture.InPractice(fixture.FlagOn(flag.MedicaidBilling)),
		fixture.SignedInAs(fixture.Owner(), fixture.StaffName("Maya Chen")))
	return &env{
		Scene: s, at: now,
		admin: s.Colleague(fixture.Admin(), fixture.StaffName("Dee Whitlock")),
		doula: s.Colleague(fixture.Doula(), fixture.StaffName("Priya Raman")),
	}
}

func (e *env) membership(staffID string) string {
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT id::text FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`, e.Practice.ID, staffID)
}

// daysOut is the date n days after the test's today.
func (e *env) daysOut(n int) string {
	return e.at.AddDate(0, 0, n).Format("2006-01-02")
}

func (e *env) certificationDueIn(staffID string, days int) string {
	e.T.Helper()
	testdb.SignStatements(e.T, e.DB, e.Practice.ID, staffID, e.at.AddDate(-1, 0, days+1).Format("2006-01-02"))
	return e.membership(staffID)
}

func TestTheStatementsDueDateIsTheOneTheSendChecks(t *testing.T) {
	e := newEnv(t)
	for _, signedOn := range []string{"2024-02-29", "2024-03-01", "2025-12-31"} {
		testdb.SignStatements(t, e.DB, e.Practice.ID, e.doula.ID, signedOn)

		got := e.block().Dates
		if len(got) != 1 || got[0].DueOn != programenrollment.DueOn(signedOn) {
			t.Fatalf("signed %s: dates = %+v, want due %s", signedOn, got, programenrollment.DueOn(signedOn))
		}
	}
}

func (e *env) enrollment(staffID, status string, revalidationDue any) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO program_enrollments (practice_id, membership_id, payer_id, status, revalidation_due)
		 VALUES ($1, $2, $3, $4, $5) RETURNING id::text`, e.Practice.ID, e.membership(staffID), program, status, revalidationDue)
}

func (e *env) block() billingneeds.Response {
	e.T.Helper()
	return reqtest.Expect[billingneeds.Response](e.T, http.MethodGet, e.PracticeURL("/billing-needs-you"), http.StatusOK, e.SignedIn)
}

func (e *env) tick() {
	e.T.Helper()
	ctx := clock.Into(e.T.Context(), func() time.Time { return e.at })
	e.DB.RunAsWorker(e.T, func(_ context.Context, tx *sql.Tx) error {
		return billingneeds.Reminders{}.ProcessPending(ctx, tx)
	})
}

func (e *env) goTo(days int) { e.at = now.AddDate(0, 0, days) }

func (e *env) queued() int {
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM staff_notice_outbox WHERE kind = 'billing_date_due'`)
}

func (e *env) recipients(leadDays int) int {
	return testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM billing_date_reminders WHERE lead_days = $1`, leadDays)
}

func TestBlock_IsEmptyListsNotNullWhenNothingNeedsAnyone(t *testing.T) {
	e := newEnv(t)

	got := e.block()

	if got.Tasks == nil || got.Rejections == nil || got.Dates == nil || got.Checks == nil || got.Charges == nil ||
		len(got.Tasks)+len(got.Rejections)+len(got.Dates)+len(got.Checks)+len(got.Charges) != 0 {
		t.Fatalf("block = %+v, want five empty lists", got)
	}
}

func TestBlock_ListsAnOpenTaskNamingThePayerAndWhoHasIt(t *testing.T) {
	e := newEnv(t)
	e.Exec(`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, enrollment_id, status, status_since, requested_at)
	        VALUES ($1, $2, 'claims', 'enr-1', 'provider_action_required', now(), now())`, e.Practice.ID, program)
	e.Exec(`INSERT INTO payer_enrollment_tasks (practice_id, enrollment_id, task_id, responsible_party, first_seen_at, assigned_to)
	        VALUES ($1, 'enr-1', 'tsk-open', 'provider', now(), $2),
	               ($1, 'enr-1', 'tsk-done', 'provider', now(), $2),
	               ($1, 'enr-1', 'tsk-theirs', 'clearinghouse', now(), NULL)`, e.Practice.ID, e.doula.ID)
	e.Exec(`UPDATE payer_enrollment_tasks SET complete = true WHERE task_id = 'tsk-done'`)

	got := e.block()

	if len(got.Tasks) != 1 || got.Tasks[0].AssignedTo != "Priya Raman" || got.Tasks[0].PayerName == "" || got.Tasks[0].PayerName == program {
		t.Fatalf("tasks = %+v, want the one open task, with the payer's name and Priya Raman", got.Tasks)
	}
}

func TestBlock_ListsARejectionUntilItIsSentAgain(t *testing.T) {
	e := newEnv(t)
	e.Exec(`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, note, status_since, requested_at)
	        VALUES ($1, $2, 'claims', 'rejected', 'NPI does not match', now(), now() - interval '2 days'),
	               ($1, $2, 'eligibility', 'rejected', '', now(), now() - interval '2 days'),
	               ($1, $2, 'eligibility', 'live', '', now(), now())`, e.Practice.ID, program)

	got := e.block()

	if len(got.Rejections) != 1 || got.Rejections[0].TransactionType != "claims" || got.Rejections[0].Note != "NPI does not match" {
		t.Fatalf("rejections = %+v, want only the claims one, which nobody sent again", got.Rejections)
	}
}

func TestBlock_LeavesOutARejectionThePayerNoLongerNeedsAnswered(t *testing.T) {
	e := newEnv(t)
	e.Exec(`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_at)
	        VALUES ($1, 'mmc-ny-fidelis', 'claims', 'rejected', now(), now()),
	               ($1, 'mmc-ny-fidelis', 'remittance', 'rejected', now(), now()),
	               ($1, 'mmc-ny-hip', 'claim_status', 'rejected', now(), now())`, e.Practice.ID)

	if got := e.block().Rejections; len(got) != 1 || got[0].TransactionType != "remittance" {
		t.Fatalf("rejections = %+v, want only the remittance one, which Fidelis Care still needs", got)
	}
}

func TestBlock_ANamelessPayerIsShownByItsId(t *testing.T) {
	e := newEnv(t)
	e.Exec(`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_at)
	        VALUES ($1, 'dropped-payer', 'claims', 'rejected', now(), now())`, e.Practice.ID)

	if got := e.block().Rejections; len(got) != 1 || got[0].PayerName != "dropped-payer" {
		t.Fatalf("rejections = %+v, want the payer id where the rates file has no name", got)
	}
}

func TestBlock_ListsDatesWithinSixtyDaysAndThoseAlreadyPastSoonestFirst(t *testing.T) {
	e := newEnv(t)
	e.certificationDueIn(e.doula.ID, 60)
	e.enrollment(e.doula.ID, statusOn, e.daysOut(-3))
	owner := e.enrollment(e.Staff.ID, statusOn, e.daysOut(61))
	ended := e.enrollment(e.admin.ID, "ended", e.daysOut(5))
	if owner == "" || ended == "" {
		t.Fatal("seed")
	}

	got := e.block().Dates

	if len(got) != 2 {
		t.Fatalf("dates = %+v, want the past revalidation and the certification at 60 days, not 61 and not an ended enrollment", got)
	}
	if got[0].Kind != billingneeds.DateRevalidation || got[0].DaysLeft != -3 || got[0].DoulaName != "Priya Raman" || got[0].PayerName == "" {
		t.Errorf("first = %+v, want Priya's revalidation 3 days past", got[0])
	}
	if got[1].Kind != billingneeds.DateCertificationStatement || got[1].DaysLeft != 60 || got[1].DueOn != e.daysOut(60) || got[1].StaffID != e.doula.ID {
		t.Errorf("second = %+v, want her Certification Statement at 60 days", got[1])
	}
}

func (e *env) payer(engagementID, kind, jurisdiction, plan, from string, to any) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from, effective_to)
		 VALUES ($1, $2, $3, NULLIF($4, ''), NULLIF($5, ''), 'AB12345C', 'F', $6, $7) RETURNING id::text`,
		e.Practice.ID, engagementID, kind, jurisdiction, plan, from, to)
}

func (e *env) eligibilityLive() {
	e.T.Helper()
	e.Exec(`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, enrollment_id, status, status_since, requested_at, live_from)
	        VALUES ($1, $2, 'eligibility', 'enr-e', 'live', now(), now(), $3)`, e.Practice.ID, program, e.daysOut(-60))
}

func TestBlock_ListsACheckOnceItsMonthArrivesAndUntilItIsMade(t *testing.T) {
	e := newEnv(t)
	e.eligibilityLive()
	work := e.AnotherEngagement()
	e.Exec(`UPDATE clients SET given_name = 'Amara', preferred_name = NULL, family_name = 'Okafor' WHERE id = $1`, work.Client.ID)
	id := e.payer(work.ID, ffs, "NY", program, "2027-04-15", nil)

	if got := e.block().Checks; len(got) != 0 {
		t.Fatalf("checks in March = %+v, want none for a Payer from April", got)
	}

	e.MoveClockTo(time.Date(2027, time.April, 1, 15, 0, 0, 0, time.UTC))
	e.SignedIn = e.As(e.Staff)
	got := e.block().Checks
	if len(got) != 1 || got[0].ID != id || got[0].EngagementID != work.ID || got[0].ClientName != "Amara Okafor" || got[0].PayerName != "New York Medicaid" {
		t.Fatalf("checks on April 1 = %+v, want Amara Okafor's", got)
	}

	e.Exec(`INSERT INTO eligibility_checks (practice_id, engagement_id, payer_period_id, checked_at, date_of_service, clearinghouse_payer_id, outcome)
	        VALUES ($1, $2, $3, now(), '2027-04-15', 'MCDNY', 'not_covered')`, e.Practice.ID, work.ID, id)
	if got := e.block().Checks; len(got) != 0 {
		t.Fatalf("checks once made = %+v, want none", got)
	}
}

func TestBlock_ListsNoCheckThatCannotRunOrNobodyNeeds(t *testing.T) {
	e := newEnv(t)
	enrolled := e.AnotherEngagement()
	e.payer(enrolled.ID, ffs, "NY", program, march, nil)
	if got := e.block().Checks; len(got) != 0 {
		t.Fatalf("checks with no live enrollment = %+v, want none", got)
	}
	e.eligibilityLive()
	if got := e.block().Checks; len(got) != 1 {
		t.Fatalf("checks once enrolled = %+v, want one", got)
	}

	second := e.AnotherEngagement()
	e.payer(second.ID, "medicaid_managed_care", "NY", "", "2027-03-02", nil)
	e.payer(e.AnotherEngagement().ID, "tricare", "", "", march, nil)
	e.payer(e.AnotherEngagement().ID, "commercial", "", "", march, nil)
	e.payer(e.AnotherEngagement().ID, ffs, "NY", program, "2027-02-01", "2027-03-09")
	completed := e.AnotherEngagement(fixture.Status("completed"))
	e.payer(completed.ID, ffs, "NY", program, march, nil)
	erased := e.AnotherEngagement()
	e.payer(erased.ID, ffs, "NY", program, march, nil)
	fixture.EraseClient(t, e.DB, erased.Client.ID)

	if got := e.block().Checks; len(got) != 2 || got[0].EngagementID != enrolled.ID || got[1].EngagementID != second.ID {
		t.Fatalf("checks = %+v, want only the two open, enrolled Payers in force", got)
	}
}

func TestBlock_CountsTheDayInThePracticesOwnZone(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE practices SET timezone = 'Pacific/Auckland' WHERE id = $1`, e.Practice.ID)
	e.enrollment(e.doula.ID, statusOn, "2027-03-11")

	// 15:00 UTC on the 10th is already the 11th in Auckland.
	if got := e.block().Dates; len(got) != 1 || got[0].DaysLeft != 0 {
		t.Fatalf("dates = %+v, want one due today", got)
	}
}

func TestBlock_IsForOwnersAndAdminsOnly(t *testing.T) {
	e := newEnv(t)

	if got := apierrtest.Expect(t, http.MethodGet, e.PracticeURL("/billing-needs-you"), http.StatusForbidden, e.As(e.doula)).Code; got != apierr.CodeForbidden {
		t.Fatalf("code = %q, want %q", got, apierr.CodeForbidden)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.PracticeURL("/billing-needs-you"), http.StatusOK, e.As(e.admin))
}

func TestReminders_OneAtSixtyAndOneAtFourteenToTheDoulaAndEveryOwnerAndAdmin(t *testing.T) {
	e := newEnv(t)
	e.certificationDueIn(e.doula.ID, 60)

	e.tick()
	if got := e.queued(); got != 3 {
		t.Fatalf("notices at 60 days = %d, want 3: Priya, Maya and Dee", got)
	}
	e.tick()
	if got := e.queued(); got != 3 {
		t.Fatalf("notices after a second scan = %d, want still 3: each goes once", got)
	}

	e.goTo(46)
	e.tick()
	if e.recipients(60) != 3 || e.recipients(14) != 3 {
		t.Fatalf("ledger = %d at 60, %d at 14, want 3 and 3", e.recipients(60), e.recipients(14))
	}
	e.tick()
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM billing_date_reminders`); got != 6 {
		t.Fatalf("ledger rows after a rescan = %d, want 6", got)
	}
}

func TestReminders_ADoulaWhoIsAlsoTheOwnerIsToldOnceNotTwice(t *testing.T) {
	e := newEnv(t)
	e.certificationDueIn(e.Staff.ID, 30)

	e.tick()

	if got := e.recipients(60); got != 2 {
		t.Fatalf("notices = %d, want 2: Maya once though she is the doula too, and Dee", got)
	}
}

func TestReminders_ADateEnteredInsideFourteenDaysEarnsOnlyTheFourteenDayReminder(t *testing.T) {
	e := newEnv(t)
	e.enrollment(e.doula.ID, statusOn, e.daysOut(10))

	e.tick()

	if e.recipients(14) != 3 || e.recipients(60) != 0 {
		t.Fatalf("ledger = %d at 14, %d at 60, want 3 and 0", e.recipients(14), e.recipients(60))
	}
}

func TestReminders_NothingForADateOutsideTheWindowPastOrNotSet(t *testing.T) {
	e := newEnv(t)
	e.certificationDueIn(e.doula.ID, 61)
	e.enrollment(e.admin.ID, statusOn, e.daysOut(-1))
	e.enrollment(e.Staff.ID, statusOn, nil)
	e.enrollment(e.doula.ID, "ended", e.daysOut(20))

	e.tick()

	if got := e.queued(); got != 0 {
		t.Fatalf("notices = %d, want none", got)
	}
}

func TestReminders_ADateChangedLaterEarnsItsOwnReminders(t *testing.T) {
	e := newEnv(t)
	id := e.enrollment(e.doula.ID, statusOn, e.daysOut(50))
	e.tick()
	e.Exec(`UPDATE program_enrollments SET revalidation_due = $1 WHERE id = $2`, e.daysOut(40), id)
	e.tick()

	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM billing_date_reminders`); got != 6 {
		t.Fatalf("ledger rows = %d, want 3 for each of the two dates", got)
	}
}

func TestReminders_TheNoticeIsQueuedForTheRecordAndKindTheMailWorkerReads(t *testing.T) {
	e := newEnv(t)
	membership := e.certificationDueIn(e.doula.ID, 14)

	e.tick()

	kinds := testdb.Column[string](t, e.DB.Admin,
		`SELECT subject_id::text FROM staff_notice_outbox WHERE kind = 'billing_date_due' AND practice_id = $1 AND status = 'pending'`, e.Practice.ID)
	if len(kinds) != 3 || kinds[0] != membership {
		t.Fatalf("subjects = %v, want the Membership three times", kinds)
	}
}

func (e *env) billsAsGroup() {
	e.T.Helper()
	e.Exec(`UPDATE practices SET billing_npi = '1234567893' WHERE id = $1`, e.Practice.ID)
	e.Exec(`UPDATE staff SET npi = '1999999984' WHERE id = $1`, e.doula.ID)
}

func TestTheGroupsStatement_IsListedAndRemindsOwnersAndAdminsOnly(t *testing.T) {
	e := newEnv(t)
	e.billsAsGroup()
	testdb.SignStatements(t, e.DB, e.Practice.ID, "", "2025-01-01", e.at.AddDate(-1, 0, 61).Format("2006-01-02"))

	got := e.block().Dates
	if len(got) != 1 || got[0].Kind != billingneeds.DateGroupCertificationStatement || got[0].DaysLeft != 60 || got[0].StaffID != "" || got[0].DoulaName != "" {
		t.Fatalf("dates = %+v, want the group's newest statement at 60 days and nobody's name", got)
	}

	e.tick()
	e.goTo(46)
	e.tick()
	if e.recipients(60) != 2 || e.recipients(14) != 2 {
		t.Fatalf("ledger = %d at 60, %d at 14, want Maya and Dee each time", e.recipients(60), e.recipients(14))
	}
}

func TestTheGroupsStatement_IsNoOnesOnceThePracticeBillsUnderADoulasOwnNPI(t *testing.T) {
	e := newEnv(t)
	e.billsAsGroup()
	testdb.SignStatements(t, e.DB, e.Practice.ID, "", e.at.AddDate(-1, 0, 31).Format("2006-01-02"))
	e.Exec(`UPDATE staff SET npi = '1234567893' WHERE id = $1`, e.doula.ID)

	e.tick()

	if got := e.block().Dates; len(got) != 0 || e.queued() != 0 {
		t.Fatalf("dates = %+v and %d notices, want none", got, e.queued())
	}
}

func TestBlock_LeavesOutACheckALapsedStatementWouldStop(t *testing.T) {
	e := newEnv(t)
	e.eligibilityLive()
	e.billsAsGroup()
	e.payer(e.AnotherEngagement().ID, ffs, "NY", program, march, nil)

	if got := e.block().Checks; len(got) != 0 {
		t.Fatalf("checks with no statement for the group = %+v, want none", got)
	}
	testdb.SignStatements(t, e.DB, e.Practice.ID, "", "2027-01-05")
	if got := e.block().Checks; len(got) != 1 {
		t.Fatalf("checks once it is signed = %+v, want one", got)
	}
}
