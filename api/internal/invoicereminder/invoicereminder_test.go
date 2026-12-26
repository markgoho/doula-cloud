package invoicereminder_test

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/invoicereminder"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

const (
	dueDay     = "2027-01-20"
	beforeDay  = "2027-01-17"
	afterDay   = "2027-01-23"
	statusSent = "sent"
	statusDead = "dead_lettered"
	raisedMail = "raised"
)

var (
	before = []invoicereminder.Timing{invoicereminder.Before}
	after  = []invoicereminder.Timing{invoicereminder.After}
	both   = invoicereminder.Timings()
)

type env struct {
	t          *testing.T
	db         *testdb.DB
	zone       *time.Location
	practice   fixture.PracticeRecord
	staff      fixture.StaffRecord
	engagement fixture.EngagementRecord
	invoice    string
}

// newEnv is one Client with one open Invoice due January 20, and no reminder.
func newEnv(t *testing.T) *env {
	t.Helper()
	db := testdb.New(t)
	zone, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	p := fixture.Practice(t, db)
	e := &env{t: t, db: db, zone: zone, practice: p, staff: fixture.Staff(t, db, p, fixture.Owner(), fixture.StaffName("Maya Chen")), engagement: fixture.Engagement(t, db, p)}
	e.invoice = e.invoiceOn(e.engagement.ID, dueDay)
	return e
}

func (e *env) invoiceOn(engagementID, due string) string {
	e.t.Helper()
	return testdb.Scalar[string](e.t, e.db.Admin,
		`WITH held AS (SELECT id FROM contracts WHERE engagement_id = $1),
		      made AS (INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at)
		               SELECT $1, 'signed', '', 90000, now(), now() WHERE NOT EXISTS (SELECT 1 FROM held) RETURNING id),
		      c AS (SELECT id FROM held UNION ALL SELECT id FROM made)
		 INSERT INTO invoices (practice_id, contract_id, status, amount_cents, reference, due_at, billing_mode)
		 SELECT $2, c.id, 'open', 90000, 'INV-' || gen_random_uuid(), $3, 'stripe' FROM c RETURNING id::text`,
		engagementID, e.practice.ID, e.at(due, 17))
}

func (e *env) at(day string, hour int) time.Time {
	d := practicetimezone.Day(day).Time()
	return time.Date(d.Year(), d.Month(), d.Day(), hour, 0, 0, 0, e.zone)
}

// in runs act at an instant, as the Practice or as the drain's worker, and
// commits it.
func (e *env) in(at time.Time, who testdb.SessionVar, act func(context.Context, *sql.Tx) error) {
	e.t.Helper()
	tx := e.db.BeginAs(e.t, who)
	if err := act(clock.Into(e.t.Context(), func() time.Time { return at }), tx); err != nil {
		e.t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		e.t.Fatal(err)
	}
}

func (e *env) turn(invoiceID string, timings []invoicereminder.Timing, isOn bool) {
	e.t.Helper()
	e.in(e.at("2027-01-02", 9), testdb.Practice(e.practice.ID), func(ctx context.Context, tx *sql.Tx) error {
		return invoicereminder.Turn(ctx, tx, e.practice.ID, invoiceID, e.staff.ID, timings, isOn)
	})
}

func (e *env) tick(at time.Time) {
	e.t.Helper()
	e.in(at, testdb.NotificationWorker(), invoicereminder.Sender{}.ProcessPending)
}

// states is "timing day state by" for each of invoiceID's reminders.
func (e *env) states(at time.Time, invoiceID string) []string {
	e.t.Helper()
	var out []string
	e.in(at, testdb.Practice(e.practice.ID), func(ctx context.Context, tx *sql.Tx) error {
		read, err := invoicereminder.Read(ctx, tx, []string{invoiceID}, e.zone)
		if err != nil {
			e.t.Error(err)
		}
		for _, r := range read[invoiceID] {
			out = append(out, strings.TrimSpace(fmt.Sprintf("%s %s %s %s", r.Timing, r.On, r.State, r.By)))
		}
		return nil
	})
	return out
}

func (e *env) requireStates(at time.Time, invoiceID string, want ...string) {
	e.t.Helper()
	if got := e.states(at, invoiceID); !slices.Equal(got, want) {
		e.t.Fatalf("reminders = %q, want %q", got, want)
	}
}

// mails counts the reminders the drain queued.
func (e *env) mails() int {
	e.t.Helper()
	return testdb.Scalar[int](e.t, e.db.Admin, `SELECT count(*) FROM invoice_notice_outbox WHERE kind = 'reminder' AND triggered_by_staff_id IS NULL`)
}

func (e *env) markMail(status string) {
	e.t.Helper()
	testdb.Exec(e.t, e.db, `UPDATE invoice_notice_outbox SET status = $1::invoice_notice_outbox_status, sent_at = CASE WHEN $1 = 'sent' THEN now() END,
	               dead_letter_reason = CASE WHEN $1 = 'dead_lettered' THEN 'own_data'::outbox_dead_letter_reason END`, status)
}

func TestIsKnown(t *testing.T) {
	if !invoicereminder.IsKnown(both) || !invoicereminder.IsKnown(nil) || invoicereminder.IsKnown([]invoicereminder.Timing{"before", "weekly"}) {
		t.Fatal("known is before and after, and nothing else")
	}
}

func TestChoiceOf(t *testing.T) {
	for want, timings := range map[invoicereminder.Choice][]invoicereminder.Timing{
		invoicereminder.Neither: nil, invoicereminder.OnlyBefore: before, invoicereminder.OnlyAfter: after, invoicereminder.Both: both,
	} {
		if got := invoicereminder.ChoiceOf(timings); got != want {
			t.Errorf("ChoiceOf(%v) = %q, want %q", timings, got, want)
		}
	}
}

func TestToCome_LeavesOutAReminderWhoseDayHasCome(t *testing.T) {
	for today, want := range map[practicetimezone.Day][]invoicereminder.Timing{
		"2027-01-16": both, beforeDay: after, "2027-01-22": after, afterDay: {},
	} {
		if got := invoicereminder.ToCome(both, dueDay, today); !slices.Equal(got, want) {
			t.Errorf("on %s = %v, want %v", today, got, want)
		}
	}
}

func TestRememberChoice_KeepsWhatWasNotOffered(t *testing.T) {
	e := newEnv(t)
	last := func() []invoicereminder.Timing {
		var out []invoicereminder.Timing
		e.in(time.Now(), testdb.Practice(e.practice.ID), func(ctx context.Context, tx *sql.Tx) error {
			var err error
			if out, err = invoicereminder.LastChoice(ctx, tx, e.practice.ID); err != nil {
				t.Error(err)
			}
			return nil
		})
		return out
	}
	if got := last(); got == nil || len(got) != 0 {
		t.Fatalf("before any Invoice = %v, want an empty choice", got)
	}
	for _, step := range []struct{ chosen, offered, want []invoicereminder.Timing }{
		{both, both, both},
		{nil, after, before},
		{after, both, after},
		{nil, both, []invoicereminder.Timing{}},
	} {
		e.in(time.Now(), testdb.Practice(e.practice.ID), func(ctx context.Context, tx *sql.Tx) error {
			return invoicereminder.RememberChoice(ctx, tx, e.practice.ID, step.chosen, step.offered)
		})
		if got := last(); !reflect.DeepEqual(got, step.want) {
			t.Fatalf("after choosing %v of %v = %v, want %v", step.chosen, step.offered, got, step.want)
		}
	}
}

func TestTurn_OnAndOffAgain(t *testing.T) {
	e := newEnv(t)
	morning := e.at("2027-01-02", 9)
	e.requireStates(morning, e.invoice, "before 2027-01-17 off", "after 2027-01-23 off")

	e.turn(e.invoice, both, true)
	e.requireStates(morning, e.invoice, "before 2027-01-17 on Maya Chen", "after 2027-01-23 on Maya Chen")

	e.turn(e.invoice, before, false)
	e.requireStates(morning, e.invoice, "before 2027-01-17 off Maya Chen", "after 2027-01-23 on Maya Chen")
	e.requireStates(e.at(beforeDay, 9), e.invoice, "after 2027-01-23 on Maya Chen")
}

func TestRead_NamesAFormerColleague(t *testing.T) {
	e := newEnv(t)
	e.turn(e.invoice, after, true)
	testdb.Exec(e.t, e.db, `UPDATE staff SET deleted_at = now() WHERE id = $1`, e.staff.ID)

	e.requireStates(e.at(dueDay, 9), e.invoice, "after 2027-01-23 on "+activity.DepartedStaffName)
}

// Each reminder goes once, from 10 in the morning of its own day in the
// Practice's zone, and says what became of its mail.
func TestSender_RemindsOnEachDayFromTen(t *testing.T) {
	e := newEnv(t)
	e.turn(e.invoice, both, true)

	e.tick(e.at(beforeDay, 9))
	if got := e.mails(); got != 0 {
		t.Fatalf("mails at 9 = %d, want none", got)
	}
	e.tick(e.at(beforeDay, 10))
	e.tick(e.at(beforeDay, 11))
	if got := e.mails(); got != 1 {
		t.Fatalf("mails = %d, want 1", got)
	}
	e.requireStates(e.at(beforeDay, 12), e.invoice, "before 2027-01-17 queued Maya Chen", "after 2027-01-23 on Maya Chen")
	e.markMail(statusSent)

	e.tick(e.at(afterDay, 10))
	if got := e.mails(); got != 2 {
		t.Fatalf("mails = %d, want 2", got)
	}
	testdb.Exec(e.t, e.db, `UPDATE invoice_notice_outbox SET status = 'dead_lettered', dead_letter_reason = 'own_data' WHERE status = 'pending'`)
	e.requireStates(e.at(afterDay, 12), e.invoice, "before 2027-01-17 sent Maya Chen", "after 2027-01-23 not_delivered Maya Chen")
}

func TestSender_DropsWhatShouldNotGo(t *testing.T) {
	today := func(e *env) time.Time { return e.at(beforeDay, 8) }
	for name, tc := range map[string]struct {
		prepare func(e *env)
		on      string
	}{
		"voided":                    {func(e *env) { testdb.Exec(e.t, e.db, `UPDATE invoices SET status = 'void'`) }, beforeDay},
		"a bank payment on its way": {func(e *env) { testdb.Exec(e.t, e.db, `UPDATE invoices SET payment_processing_since = now()`) }, beforeDay},
		"its day went by":           {func(*env) {}, "2027-01-18"},
		"already emailed today": {func(e *env) {
			testdb.Exec(e.t, e.db, `INSERT INTO invoice_notice_outbox (practice_id, invoice_id, kind, status, next_attempt_at, created_at, sent_at) VALUES ($1, $2, $3::invoice_notice_kind, 'sent', $4, $4, $4)`,
				e.practice.ID, e.invoice, raisedMail, today(e))
		}, beforeDay},
		"an earlier one still waiting": {func(e *env) {
			testdb.Exec(e.t, e.db, `INSERT INTO invoice_notice_outbox (practice_id, invoice_id, kind, triggered_by_staff_id, next_attempt_at, created_at) VALUES ($1, $2, 'reminder', $3, $4, $4)`,
				e.practice.ID, e.invoice, e.staff.ID, today(e).AddDate(0, 0, -2))
		}, beforeDay},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.turn(e.invoice, before, true)
			tc.prepare(e)

			e.tick(e.at(tc.on, 10))

			if got := e.mails(); got != 0 {
				t.Fatalf("mails = %d, want none", got)
			}
			e.requireStates(e.at(tc.on, 12), e.invoice, "before 2027-01-17 not_sent Maya Chen", "after 2027-01-23 off")
		})
	}
}

// Two Invoices with a reminder on one day are one mail, and another Client's
// is their own.
func TestSender_OneMailForEachClient(t *testing.T) {
	e := newEnv(t)
	second := e.invoiceOn(e.engagement.ID, "2027-01-14")
	other := fixture.Engagement(t, e.db, e.practice)
	theirs := e.invoiceOn(other.ID, dueDay)
	e.turn(e.invoice, before, true)
	e.turn(second, after, true)
	e.turn(theirs, before, true)

	e.tick(e.at(beforeDay, 10))

	if got := e.mails(); got != 2 {
		t.Fatalf("mails = %d, want one for each Client", got)
	}
	if got := testdb.Scalar[int](t, e.db.Admin,
		`SELECT count(*) FROM invoice_notice_outbox WHERE invoice_id = $1 AND schedule_invoice_ids = ARRAY[$1, $2]::uuid[]`, second, e.invoice); got != 1 {
		t.Fatal("no mail names both of the Client's Invoices, the earlier due day first")
	}
	e.requireStates(e.at(beforeDay, 12), e.invoice, "before 2027-01-17 queued Maya Chen", "after 2027-01-23 off")
	e.requireStates(e.at(beforeDay, 12), second, "after 2027-01-17 queued Maya Chen")
}

func (e *env) stop(at time.Time, isLoss bool) {
	e.t.Helper()
	e.in(at, testdb.Practice(e.practice.ID), func(ctx context.Context, tx *sql.Tx) error {
		return invoicereminder.StopForBirth(ctx, tx, e.practice.ID, e.engagement.ID, e.staff.ID, isLoss)
	})
}

func (e *env) stopEntries() int {
	e.t.Helper()
	return testdb.Scalar[int](e.t, e.db.Admin, `SELECT count(*) FROM activity WHERE action = 'invoice_reminders_stopped' AND actor_staff_id = $1`, e.staff.ID)
}

func TestStopForBirth_StopsWhatIsStillToCome(t *testing.T) {
	e := newEnv(t)
	e.turn(e.invoice, both, true)

	e.stop(e.at("2027-01-10", 9), false)

	e.requireStates(e.at("2027-01-10", 9), e.invoice, "before 2027-01-17 stopped Maya Chen", "after 2027-01-23 stopped Maya Chen")
	if got := e.stopEntries(); got != 1 {
		t.Fatalf("Activity entries = %d, want one for the Invoice", got)
	}
	e.tick(e.at(beforeDay, 10))
	if got := e.mails(); got != 0 {
		t.Fatalf("mails = %d, want none", got)
	}

	e.turn(e.invoice, after, true)
	e.requireStates(e.at(beforeDay, 12), e.invoice, "after 2027-01-23 on Maya Chen")
}

// A mail still in the queue stops too; one that went out stays as it was.
func TestStopForBirth_AndTheMailAlreadyMade(t *testing.T) {
	for status, wantOn := range map[string]bool{"pending": false, statusSent: true, statusDead: true} {
		t.Run(status, func(t *testing.T) {
			e := newEnv(t)
			e.turn(e.invoice, before, true)
			e.tick(e.at(beforeDay, 10))
			e.markMail(status)

			e.stop(e.at(beforeDay, 11), false)

			if got := testdb.Scalar[bool](t, e.db.Admin, `SELECT is_on FROM invoice_reminders`); got != wantOn {
				t.Fatalf("is on = %v, want %v", got, wantOn)
			}
		})
	}
}

func TestStopForBirth_ALossStopsPostpartumCareToo(t *testing.T) {
	for _, isLoss := range []bool{false, true} {
		e := newEnv(t)
		postpartum := e.invoiceOn(fixture.Engagement(t, e.db, e.practice, fixture.ForClient(e.engagement.Client), fixture.Kind(fixture.KindPostpartum)).ID, dueDay)
		anotherClients := e.invoiceOn(fixture.Engagement(t, e.db, e.practice, fixture.Kind(fixture.KindPostpartum)).ID, dueDay)
		e.turn(postpartum, before, true)
		e.turn(anotherClients, before, true)

		e.stop(e.at("2027-01-10", 9), isLoss)

		want := "before 2027-01-17 on Maya Chen"
		e.requireStates(e.at("2027-01-10", 9), anotherClients, want, "after 2027-01-23 off")
		if isLoss {
			want = "before 2027-01-17 stopped Maya Chen"
		}
		e.requireStates(e.at("2027-01-10", 9), postpartum, want, "after 2027-01-23 off")
	}
}
