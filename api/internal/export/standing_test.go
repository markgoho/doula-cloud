package export_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/export"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

func (e *env) latest() export.Latest {
	e.T.Helper()
	tx := e.DB.BeginAs(e.T, testdb.Practice(e.Practice.ID))
	got, err := export.ReadLatest(e.T.Context(), tx, e.Practice.ID)
	if err != nil {
		e.T.Fatalf("ReadLatest: %v", err)
	}
	return got
}

func TestReadLatest_NoExportYet(t *testing.T) {
	if got := newEnv(t).latest(); got != (export.Latest{}) {
		t.Fatalf("ReadLatest = %+v, want nothing", got)
	}
}

// A download of the real archive is current until something it would carry
// changes, and what only looked at the Practice changes nothing (#1462).
func TestReadLatest_IsCurrentUntilSomethingItWouldCarryChanges(t *testing.T) {
	cases := []struct {
		name    string
		after   func(e *env)
		current bool
	}{
		{"nothing", func(*env) {}, true},
		{"a second factor refusal", func(e *env) {
			testdb.SeedActivity(e.T, e.DB, e.Practice.ID, activity.SubjectPractice, e.Practice.ID, string(activity.ActionSecondFactorRefused), activity.StaffActor(e.Staff.ID))
		}, true},
		{"a restore", func(e *env) {
			testdb.SeedActivity(e.T, e.DB, e.Practice.ID, activity.SubjectPractice, e.Practice.ID, string(activity.ActionPracticeDeletionRestored), activity.StaffActor(e.Staff.ID))
		}, true},
		{"a change", func(e *env) {
			testdb.SeedActivity(e.T, e.DB, e.Practice.ID, activity.SubjectPractice, e.Practice.ID, string(activity.ActionPracticeNameChanged), activity.StaffActor(e.Staff.ID))
		}, false},
		{"a message", func(e *env) {
			e.Exec(`INSERT INTO messages (engagement_id, sender_type, sender_id, body) VALUES ($1, 'staff', $2, 'Hello')`, e.Engagement.ID, e.Staff.ID)
		}, false},
		{"a Credit", func(e *env) {
			testdb.SeedFoundingGrant(e.T, e.DB, e.Practice.ID, 1, time.Now().Add(time.Second))
		}, false},
		{"a request to start work", func(e *env) {
			e.Exec(`INSERT INTO engagement_requests (practice_id, client_id, kind, requested_by) VALUES ($1, $2, 'birth', $3)`, e.Practice.ID, e.Engagement.Client.ID, e.Staff.ID)
		}, false},
		{"a work state", func(e *env) {
			e.Exec(`INSERT INTO staff_work_state_events (staff_id, work_state, actor_staff_id) VALUES ($1, 'NY', $1)`, e.Staff.ID)
		}, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, fixture.WithEngagement())
			e.archive()
			tc.after(e)

			got := e.latest()
			want := testdb.Scalar[string](t, e.DB.Admin,
				`SELECT id::text FROM activity WHERE practice_id = $1 AND action = 'practice_data_exported'`, e.Practice.ID)
			if got != (export.Latest{ActivityID: want, IsCurrent: tc.current}) {
				t.Fatalf("ReadLatest = %+v, want row %s, current %v", got, want, tc.current)
			}
		})
	}
}
