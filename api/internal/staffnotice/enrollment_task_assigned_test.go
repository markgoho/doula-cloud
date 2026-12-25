package staffnotice_test

import (
	"testing"

	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/testdb"
)

func newTaskNotice(t *testing.T) (fixture, string) {
	t.Helper()
	f := newFixture(t)
	taskID := testdb.Scalar[string](t, f.db.Admin,
		`INSERT INTO payer_enrollment_tasks (practice_id, enrollment_id, task_id, responsible_party, first_seen_at, assigned_to, assigned_at)
		 VALUES ($1, 'enr-1', 'tsk-1', 'provider', now(), $2, now()) RETURNING id`, f.practiceID, f.ownerID)
	return f, taskID
}

func taskNotice(f fixture, taskID string) staffnotice.Notice {
	return staffnotice.Notice{PracticeID: f.practiceID, RecipientStaffID: f.ownerID, Kind: staffnotice.KindEnrollmentTaskAssigned, SubjectID: taskID}
}

func TestWorker_MailsTheAssigneeOneContentFreeLinkToTheTask(t *testing.T) {
	f, taskID := newTaskNotice(t)
	f.queue(t, taskNotice(f, taskID))

	requireOneLinkMail(t, f.run(t, putOnNow), "Something needs you on DoulaCloud",
		appBaseURL+"/practices/"+f.practiceID+"/enrollment-tasks/"+taskID)
}

func TestWorker_MailsNothingOnceTheTaskIsDoneOrMovedOn(t *testing.T) {
	cases := map[string]string{
		"done":     `UPDATE payer_enrollment_tasks SET complete = true`,
		"moved on": `UPDATE payer_enrollment_tasks SET assigned_to = NULL`,
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			f, taskID := newTaskNotice(t)
			f.queue(t, taskNotice(f, taskID))
			if _, err := f.db.Admin.ExecContext(t.Context(), change); err != nil {
				t.Fatalf("change: %v", err)
			}

			requireMails(t, f.run(t, putOnNow), 0)
		})
	}
}
