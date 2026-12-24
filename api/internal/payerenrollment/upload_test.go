package payerenrollment_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/testdb"
)

func (e *env) storedTaskPDFs() []string {
	e.T.Helper()
	paths, err := e.store.List(e.T.Context(), "enrollment-tasks/", "", 100)
	if err != nil {
		e.T.Fatalf("list the store: %v", err)
	}
	return paths
}

func TestUpload_AFailureAfterTheUploadLeavesNoPDF(t *testing.T) {
	refusing := func(table, check string) func(*env, *clearinghouse.Fake) func() {
		return func(e *env, _ *clearinghouse.Fake) func() {
			e.Exec(`ALTER TABLE ` + table + ` ADD CONSTRAINT refused_by_test CHECK (` + check + `)`)
			return func() { e.Exec(`ALTER TABLE ` + table + ` DROP CONSTRAINT refused_by_test`) }
		}
	}
	for _, tc := range []struct {
		name  string
		fails func(*env, *clearinghouse.Fake) func()
		want  int
	}{
		{"the clearinghouse does not answer", func(_ *env, fake *clearinghouse.Fake) func() {
			fake.Fail(clearinghouse.MethodCompleteEnrollmentTask, &clearinghouse.Error{Kind: clearinghouse.Unavailable, Message: errDown})
			return func() {}
		}, http.StatusBadGateway},
		{"the task is not saved", refusing("payer_enrollment_tasks", `signed_copy_path IS NULL`), http.StatusInternalServerError},
		{"the upload's Activity entry is not saved", refusing("activity", `action <> 'enrollment_task_uploaded'`), http.StatusInternalServerError},
		{"the close's Activity entry is not saved", refusing("activity", `action <> 'enrollment_task_closed'`), http.StatusInternalServerError},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, fake := filedEnv(t)
			taskID := e.taskArrives(fake)
			mend := tc.fails(e, fake)

			e.upload(taskID, signedPDF, tc.want)

			if left := e.storedTaskPDFs(); len(left) != 0 {
				t.Errorf("stored task PDFs = %q, want none", left)
			}
			if n := e.count(`SELECT count(*) FROM payer_enrollment_tasks WHERE complete OR signed_copy_path IS NOT NULL`); n != 0 {
				t.Errorf("tasks saved = %d, want none", n)
			}

			mend()
			e.upload(taskID, signedPDF, http.StatusOK)
			path := testdb.Scalar[string](t, e.DB.Admin, `SELECT signed_copy_path FROM payer_enrollment_tasks WHERE id = $1`, taskID)
			if got := e.storedTaskPDFs(); len(got) != 1 || got[0] != path {
				t.Errorf("stored task PDFs = %q, want %q alone", got, path)
			}
		})
	}
}
