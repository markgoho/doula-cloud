package staffnotice_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffnotice"
)

// Before the wall clock, so the held notice is due.
var queuedAt = time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

// jscpd:ignore-start -- a test helper on this package's own fixture
func (f putOnFixture) exec(t *testing.T, query string, args ...any) {
	t.Helper()
	if _, err := f.db.Admin.ExecContext(t.Context(), query, args...); err != nil {
		t.Fatalf("exec: %v", err)
	}
}

// jscpd:ignore-end

func (f putOnFixture) onCall() staffnotice.OnCall {
	return staffnotice.OnCall{
		PracticeID:       f.practiceID,
		RecipientStaffID: f.employeeID,
		EngagementID:     f.engagementID,
		TriggeredBy:      f.ownerID,
	}
}

func (f putOnFixture) queueOnCall(t *testing.T, c staffnotice.OnCall) {
	t.Helper()
	tx := f.db.BeginAdmin(t)
	if err := staffnotice.QueueOnCall(clock.Into(t.Context(), func() time.Time { return queuedAt }), tx, c); err != nil {
		t.Fatalf("queue: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
}

func (f putOnFixture) cover(t *testing.T) string {
	t.Helper()
	var gapID string
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`INSERT INTO engagement_coverage_gaps (engagement_id, staff_id, covering_staff_id, starts_at, ends_at, created_by)
		 VALUES ($1, $2, $3, '2030-03-02', '2030-03-03', $2) RETURNING id`,
		f.engagementID, f.ownerID, f.employeeID,
	).Scan(&gapID); err != nil {
		t.Fatalf("seed gap: %v", err)
	}
	return gapID
}

func (f putOnFixture) changeDays(t *testing.T) {
	t.Helper()
	c := f.onCall()
	c.DaysChange = true
	f.queueOnCall(t, c)
	f.exec(t, `INSERT INTO on_call_stretches (practice_id, attachment_id, first_day)
		SELECT $1, id, '2030-03-02' FROM engagement_attachments WHERE engagement_id = $2 AND staff_id = $3`,
		f.practiceID, f.engagementID, f.employeeID)
}

func TestWorker_MailsAnOnCallChange(t *testing.T) {
	cases := map[string]struct {
		change  func(putOnFixture, *testing.T)
		subject string
	}{
		"put on to be on call": {func(f putOnFixture, t *testing.T) {
			c := f.onCall()
			c.Added = true
			f.queueOnCall(t, c)
		}, "You've been put on call on DoulaCloud"},
		"named as cover": {func(f putOnFixture, t *testing.T) {
			c := f.onCall()
			c.GapIDs = []string{f.cover(t)}
			f.queueOnCall(t, c)
		}, "You've been put on call on DoulaCloud"},
		"days changed": {putOnFixture.changeDays, "Your on-call days changed on DoulaCloud"},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			f := newPutOnFixture(t)
			tc.change(f, t)

			msg := requireMails(t, f.run(t, putOnNow), 1)[0]
			if msg.Subject != tc.subject {
				t.Fatalf("subject = %q, want %q", msg.Subject, tc.subject)
			}
		})
	}
}

func TestWorker_MailsNoOnCallChangeThatWasUndone(t *testing.T) {
	cases := map[string]func(putOnFixture, *testing.T){
		"put on, then taken off": func(f putOnFixture, t *testing.T) {
			c := f.onCall()
			c.Added = true
			f.queueOnCall(t, c)
			f.endAttachment(t)
		},
		"days changed, then put back": func(f putOnFixture, t *testing.T) {
			f.changeDays(t)
			f.exec(t, `DELETE FROM on_call_stretches`)
		},
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			f := newPutOnFixture(t)
			change(f, t)

			requireMails(t, f.run(t, putOnNow), 0)
		})
	}
}

func TestQueueOnCall_QueuesNothingForYourOwnAct(t *testing.T) {
	f := newPutOnFixture(t)
	c := f.onCall()
	c.TriggeredBy = f.employeeID

	f.queueOnCall(t, c)

	requireMails(t, f.run(t, putOnNow), 0)
}
