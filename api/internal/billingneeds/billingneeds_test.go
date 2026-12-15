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
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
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
)

var now = time.Date(2027, time.March, 10, 15, 0, 0, 0, time.UTC)

type env struct {
	*fixture.Scene
	admin, doula fixture.StaffRecord
	at           time.Time
}

func newEnv(t *testing.T) *env {
	t.Helper()
	s := fixture.NewScene(t, fixture.Routes(func(g *staffauth.GatedRouter, _ *idempotency.Router) { billingneeds.Mount(g) }), fixture.At(now),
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
	e.Exec(`UPDATE practice_memberships SET certification_statement_signed_on = $1::date - interval '1 year'
	         WHERE practice_id = $2 AND staff_id = $3`, e.daysOut(days), e.Practice.ID, staffID)
	return e.membership(staffID)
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

	if got.Tasks == nil || got.Rejections == nil || got.Dates == nil ||
		len(got.Tasks)+len(got.Rejections)+len(got.Dates) != 0 {
		t.Fatalf("block = %+v, want three empty lists", got)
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
