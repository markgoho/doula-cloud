package payerenrollment_test

import (
	"bytes"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/payerenrollment"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	formURL   = "https://example.test/form.pdf"
	errDown   = "down"
	taskKey   = "tsk-1"
	signedPDF = "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"
)

func taskFor() clearinghouse.EnrollmentTask {
	return clearinghouse.EnrollmentTask{
		ID: taskKey, ResponsibleParty: clearinghouse.TaskForProvider, Instructions: "Sign the form and send it back",
		Fields:          []clearinghouse.TaskField{{Key: "form", Type: clearinghouse.FieldDocument}},
		FormDownloadURL: formURL,
	}
}

// taskArrives has the clearinghouse report one open task for the claims
// enrollment, and returns the task's own id.
func (e *env) taskArrives(fake *clearinghouse.Fake) string {
	e.T.Helper()
	id := e.enrollmentOf(clearinghouse.TransactionClaims)
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment,
		clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentProviderAction, Tasks: []clearinghouse.EnrollmentTask{taskFor()}}, nil)
	e.webhook("msg_task", "enrollment.task.assigned", id)
	return testdb.Scalar[string](e.T, e.DB.Admin, `SELECT id FROM payer_enrollment_tasks WHERE task_id = $1`, taskKey)
}

// clearinghouseCompletesTheTask has the clearinghouse report the task done.
func (e *env) clearinghouseCompletesTheTask(fake *clearinghouse.Fake) {
	e.T.Helper()
	id := e.enrollmentOf(clearinghouse.TransactionClaims)
	done := taskFor()
	done.Complete = true
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment,
		clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentProvisioning, Tasks: []clearinghouse.EnrollmentTask{done}}, nil)
	e.webhook("msg_2", "enrollment.task.completed", id)
}

func (e *env) taskURL(taskID, suffix string) string {
	return e.PracticeURL("/enrollment-tasks/" + taskID + suffix)
}

func multipartOf(t *testing.T, fill func(w *multipart.Writer) error) reqtest.Option {
	t.Helper()
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	if err := fill(w); err != nil {
		t.Fatal(err)
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return reqtest.Body(w.FormDataContentType(), buf.Bytes())
}

func multipartFile(t *testing.T, filename, content string) reqtest.Option {
	t.Helper()
	return multipartOf(t, func(w *multipart.Writer) error {
		part, err := w.CreateFormFile("file", filename)
		if err != nil {
			return fmt.Errorf("form file: %w", err)
		}
		if _, err := io.WriteString(part, content); err != nil {
			return fmt.Errorf("write file: %w", err)
		}
		return nil
	})
}

func (e *env) upload(taskID, content string, want int, opts ...reqtest.Option) []byte {
	e.T.Helper()
	opts = append([]reqtest.Option{e.SignedIn, multipartFile(e.T, "signed.pdf", content)}, opts...)
	return reqtest.ExpectBody(e.T, http.MethodPost, e.taskURL(taskID, "/document"), want, opts...)
}

func TestTask_LandsOnTheOwnerWithOneContentFreeNoticeAndAnActivityEntry(t *testing.T) {
	e, fake := filedEnv(t)
	taskID := e.taskArrives(fake)

	task := reqtest.Expect[payerenrollment.Task](t, http.MethodGet, e.taskURL(taskID, ""), http.StatusOK, e.SignedIn)
	if task.AssignedTo == nil || task.AssignedTo.StaffID != e.Staff.ID || task.Instructions != "Sign the form and send it back" ||
		task.FormURL != formURL || !task.AsksForDocument || task.IsComplete || task.PayerName == "" {
		t.Fatalf("task = %+v, want an open task for the Owner with the clearinghouse's instructions and form", task)
	}
	if got := e.count(`SELECT count(*) FROM staff_notice_outbox WHERE kind = 'enrollment_task_assigned' AND recipient_staff_id = $1 AND subject_id = $2`, e.Staff.ID, taskID); got != 1 {
		t.Fatalf("notices = %d, want 1", got)
	}
	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'enrollment_task_assigned' AND actor_kind = 'system' AND practice_id = $1`, e.Practice.ID); got != 1 {
		t.Fatalf("assignment entries = %d, want 1", got)
	}

	e.webhook("msg_2", "enrollment.updated", e.enrollmentOf(clearinghouse.TransactionClaims))
	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'enrollment_task_assigned'`); got != 1 {
		t.Fatalf("assignment entries after a second event = %d, want still 1", got)
	}
}

func TestTask_AClearinghouseTaskIsLeftUnassignedWhenThePracticeHasNoOwner(t *testing.T) {
	e, fake := filedEnv(t)
	e.Exec(`DELETE FROM practice_memberships WHERE practice_id = $1`, e.Practice.ID)
	e.taskArrives(fake)

	if got := e.count(`SELECT count(*) FROM payer_enrollment_tasks WHERE assigned_to IS NULL`); got != 1 {
		t.Fatalf("unassigned tasks = %d, want 1", got)
	}
}

func TestTask_ATaskForTheClearinghouseIsNotAssignedOrListed(t *testing.T) {
	e, fake := filedEnv(t)
	id := e.enrollmentOf(clearinghouse.TransactionClaims)
	own := clearinghouse.EnrollmentTask{ID: "tsk-stedi", ResponsibleParty: clearinghouse.TaskForClearinghouse, Instructions: "We are on it"}
	clearinghouse.Script(fake, clearinghouse.MethodRetrieveEnrollment,
		clearinghouse.Enrollment{ID: id, Status: clearinghouse.EnrollmentClearinghouseAction, Tasks: []clearinghouse.EnrollmentTask{own}}, nil)
	e.webhook("msg_1", "enrollment.task.assigned", id)

	list := reqtest.Expect[payerenrollment.TasksPage](t, http.MethodGet, e.url("enrollment-tasks"), http.StatusOK, e.SignedIn).Items
	if len(list) != 0 || e.count(`SELECT count(*) FROM staff_notice_outbox`) != 0 {
		t.Fatalf("list = %+v, want none and no notice", list)
	}
}

func TestTask_ADoulaSeesOnlyHerOwnAndAnOwnerSeesAll(t *testing.T) {
	e, fake := filedEnv(t)
	taskID := e.taskArrives(fake)
	kimiko := e.Colleague(fixture.Doula(), fixture.StaffName("Kimiko Ito"))
	amy := e.Colleague(fixture.Doula(), fixture.StaffName("Amy Adams"))

	reqtest.Expect[payerenrollment.Task](t, http.MethodPut, e.taskURL(taskID, "/assignee"), http.StatusOK, e.SignedIn,
		reqtest.JSON(payerenrollment.ReassignRequest{StaffID: kimiko.ID}))

	mine := reqtest.Expect[[]payerenrollment.Task](t, http.MethodGet, e.PracticeURL("/staff/"+kimiko.ID+"/enrollment-tasks"), http.StatusOK, e.As(kimiko))
	if len(mine) != 1 || mine[0].ID != taskID {
		t.Fatalf("her tasks = %+v, want the one", mine)
	}
	reqtest.Expect[payerenrollment.Task](t, http.MethodGet, e.taskURL(taskID, ""), http.StatusOK, e.As(kimiko))
	if theirs := reqtest.Expect[[]payerenrollment.Task](t, http.MethodGet, e.PracticeURL("/staff/"+amy.ID+"/enrollment-tasks"), http.StatusOK, e.As(amy)); len(theirs) != 0 {
		t.Fatalf("another doula's tasks = %+v, want none", theirs)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.taskURL(taskID, ""), http.StatusNotFound, e.As(amy))
	reqtest.ExpectStatus(t, http.MethodGet, e.PracticeURL("/staff/"+kimiko.ID+"/enrollment-tasks"), http.StatusForbidden, e.As(amy))
	reqtest.ExpectStatus(t, http.MethodGet, e.url("enrollment-tasks"), http.StatusForbidden, e.As(kimiko))
	if all := reqtest.Expect[payerenrollment.TasksPage](t, http.MethodGet, e.url("enrollment-tasks"), http.StatusOK, e.SignedIn).Items; len(all) != 1 {
		t.Fatalf("Billing setup tasks = %+v, want the one", all)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.taskURL("00000000-0000-0000-0000-000000000000", ""), http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodGet, e.taskURL("not-an-id", ""), http.StatusBadRequest, e.SignedIn)
}

func TestReassign_NotifiesTheNewPersonRecordsWhoAndRefusesWhatItShould(t *testing.T) {
	e, fake := filedEnv(t)
	taskID := e.taskArrives(fake)
	kimiko := e.Colleague(fixture.Doula(), fixture.StaffName("Kimiko Ito"))
	url := e.taskURL(taskID, "/assignee")

	moved := reqtest.Expect[payerenrollment.Task](t, http.MethodPut, url, http.StatusOK, e.SignedIn, reqtest.JSON(payerenrollment.ReassignRequest{StaffID: kimiko.ID}))
	if moved.AssignedTo == nil || moved.AssignedTo.Name != "Kimiko Ito" {
		t.Fatalf("task = %+v, want it on Kimiko", moved)
	}
	if got := e.count(`SELECT count(*) FROM staff_notice_outbox WHERE recipient_staff_id = $1 AND triggered_by_staff_id = $2`, kimiko.ID, e.Staff.ID); got != 1 {
		t.Fatalf("notices to her = %d, want 1", got)
	}
	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'enrollment_task_assigned' AND actor_staff_id = $1`, e.Staff.ID); got != 1 {
		t.Fatalf("assignment entries by the Owner = %d, want 1", got)
	}

	reqtest.Expect[payerenrollment.Task](t, http.MethodPut, url, http.StatusOK, e.SignedIn, reqtest.JSON(payerenrollment.ReassignRequest{StaffID: kimiko.ID}))
	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'enrollment_task_assigned'`); got != 2 {
		t.Fatalf("assignment entries after a repeat = %d, want 2", got)
	}
	reqtest.ExpectStatus(t, http.MethodPut, url, http.StatusBadRequest, e.SignedIn, reqtest.JSON(payerenrollment.ReassignRequest{StaffID: "00000000-0000-0000-0000-000000000000"}))
	reqtest.ExpectStatus(t, http.MethodPut, url, http.StatusForbidden, e.As(kimiko), reqtest.JSON(payerenrollment.ReassignRequest{StaffID: kimiko.ID}))
	reqtest.ExpectStatus(t, http.MethodPut, e.taskURL("00000000-0000-0000-0000-000000000000", "/assignee"), http.StatusNotFound, e.SignedIn,
		reqtest.JSON(payerenrollment.ReassignRequest{StaffID: kimiko.ID}))
	reqtest.ExpectStatus(t, http.MethodPut, url, http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte("{")))

	e.Exec(`UPDATE payer_enrollment_tasks SET complete = true`)
	reqtest.ExpectStatus(t, http.MethodPut, url, http.StatusConflict, e.SignedIn, reqtest.JSON(payerenrollment.ReassignRequest{StaffID: e.Staff.ID}))
}

func TestUpload_KeepsTheSignedCopySendsItOnAndClosesTheTask(t *testing.T) {
	e, fake := filedEnv(t)
	taskID := e.taskArrives(fake)
	kimiko := e.Colleague(fixture.Doula(), fixture.StaffName("Kimiko Ito"))
	reqtest.Expect[payerenrollment.Task](t, http.MethodPut, e.taskURL(taskID, "/assignee"), http.StatusOK, e.SignedIn,
		reqtest.JSON(payerenrollment.ReassignRequest{StaffID: kimiko.ID}))

	body := e.upload(taskID, signedPDF, http.StatusOK, e.As(kimiko))
	if !strings.Contains(string(body), `"isComplete":true`) || !strings.Contains(string(body), "Kimiko Ito") {
		t.Fatalf("answer = %s, want the task closed and Kimiko named", body)
	}

	sent := fake.Calls(clearinghouse.MethodUploadEnrollmentDocument)
	if len(sent) != 1 {
		t.Fatalf("clearinghouse uploads = %d, want 1", len(sent))
	}
	doc, _ := sent[0].Arg.(clearinghouse.EnrollmentDocument)
	if doc.TaskID != taskKey || doc.EnrollmentID != e.enrollmentOf(clearinghouse.TransactionClaims) || string(doc.PDF) != signedPDF || doc.Name != "signed.pdf" {
		t.Fatalf("document = %+v, want the signed PDF for the task", doc)
	}
	path := testdb.Scalar[string](t, e.DB.Admin, `SELECT signed_copy_path FROM payer_enrollment_tasks WHERE id = $1`, taskID)
	stored, err := e.store.Get(t.Context(), path)
	if err != nil {
		t.Fatalf("stored copy: %v", err)
	}
	copied, _ := io.ReadAll(stored)
	_ = stored.Close()
	if string(copied) != signedPDF {
		t.Fatalf("stored copy = %q", copied)
	}
	for _, action := range []string{"enrollment_task_uploaded", "enrollment_task_closed"} {
		if got := e.count(`SELECT count(*) FROM activity WHERE action = $1 AND actor_staff_id = $2 AND practice_id = $3`, action, kimiko.ID, e.Practice.ID); got != 1 {
			t.Fatalf("%s entries = %d, want 1 by her", action, got)
		}
	}

	e.upload(taskID, signedPDF, http.StatusConflict, e.As(kimiko))
	if len(fake.Calls(clearinghouse.MethodUploadEnrollmentDocument)) != 1 {
		t.Fatal("a second file went to the clearinghouse")
	}
}

func TestUpload_AnEventThatSaysTheTaskIsDoneAfterwardsRecordsNoSecondClose(t *testing.T) {
	e, fake := filedEnv(t)
	taskID := e.taskArrives(fake)
	e.upload(taskID, signedPDF, http.StatusOK)

	e.clearinghouseCompletesTheTask(fake)

	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'enrollment_task_closed'`); got != 1 {
		t.Fatalf("close entries = %d, want 1", got)
	}
}

func TestTask_TheClearinghouseClosingATaskIsAnActivityEntryByDoulaCloud(t *testing.T) {
	e, fake := filedEnv(t)
	e.taskArrives(fake)
	e.clearinghouseCompletesTheTask(fake)

	if got := e.count(`SELECT count(*) FROM activity WHERE action = 'enrollment_task_closed' AND actor_kind = 'system'`); got != 1 {
		t.Fatalf("close entries by DoulaCloud = %d, want 1", got)
	}
}

func TestUpload_RefusesWhatIsNotASignedPDF(t *testing.T) {
	e, fake := filedEnv(t)
	taskID := e.taskArrives(fake)

	for name, c := range map[string]struct {
		content string
		status  int
		says    string
	}{
		"a picture":   {"\x89PNG\r\n\x1a\n....", http.StatusBadRequest, "must be a PDF"},
		"text":        {"hello", http.StatusBadRequest, "must be a PDF"},
		"empty":       {"", http.StatusBadRequest, "is empty"},
		"over 10 MB":  {"%PDF-" + strings.Repeat("x", 10<<20), http.StatusRequestEntityTooLarge, "smaller than 10MB"},
		"far too big": {"%PDF-" + strings.Repeat("x", 11<<20), http.StatusRequestEntityTooLarge, "smaller than 10MB"},
	} {
		if body := e.upload(taskID, c.content, c.status); !strings.Contains(string(body), c.says) {
			t.Fatalf("%s: answer = %s, want it to say %q", name, body, c.says)
		}
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.taskURL(taskID, "/document"), http.StatusBadRequest, e.SignedIn,
		reqtest.Body("application/json", []byte("{}")))
	reqtest.ExpectStatus(t, http.MethodPost, e.taskURL(taskID, "/document"), http.StatusBadRequest, e.SignedIn, noFilePart(t))
	if len(fake.Calls(clearinghouse.MethodUploadEnrollmentDocument)) != 0 || e.count(`SELECT count(*) FROM payer_enrollment_tasks WHERE complete`) != 0 {
		t.Fatal("a refused file reached the clearinghouse or closed the task")
	}
}

func noFilePart(t *testing.T) reqtest.Option {
	t.Helper()
	return multipartOf(t, func(w *multipart.Writer) error {
		if err := w.WriteField("other", "x"); err != nil {
			return fmt.Errorf("write field: %w", err)
		}
		return nil
	})
}

func TestUpload_AFailureAtTheClearinghouseLeavesTheTaskOpenToTryAgain(t *testing.T) {
	e, fake := filedEnv(t)
	taskID := e.taskArrives(fake)
	fake.Fail(clearinghouse.MethodUploadEnrollmentDocument, &clearinghouse.Error{Kind: clearinghouse.Unavailable, Message: errDown})

	if body := e.upload(taskID, signedPDF, http.StatusBadGateway); !strings.Contains(string(body), "Try again") {
		t.Fatalf("answer = %s, want the retry advice", body)
	}
	if e.count(`SELECT count(*) FROM payer_enrollment_tasks WHERE complete`) != 0 || e.count(`SELECT count(*) FROM activity WHERE action = 'enrollment_task_uploaded'`) != 0 {
		t.Fatal("a failed send closed the task or recorded an upload")
	}
	e.upload(taskID, signedPDF, http.StatusOK)
}

func TestUpload_OnlyThePersonItIsAssignedToOrAnOwnerMayUpload(t *testing.T) {
	e, fake := filedEnv(t)
	taskID := e.taskArrives(fake)
	amy := e.Colleague(fixture.Doula(), fixture.StaffName("Amy Adams"))

	e.upload(taskID, signedPDF, http.StatusNotFound, e.As(amy))
	e.upload("00000000-0000-0000-0000-000000000000", signedPDF, http.StatusNotFound)
	if len(fake.Calls(clearinghouse.MethodUploadEnrollmentDocument)) != 0 {
		t.Fatal("a refused upload reached the clearinghouse")
	}
}

func TestTask_APracticeSeesOnlyItsOwnTasks(t *testing.T) {
	e, fake := filedEnv(t)
	taskID := e.taskArrives(fake)
	other := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodGet, other.taskURL(taskID, ""), http.StatusNotFound, other.SignedIn)
	if got := reqtest.Expect[payerenrollment.TasksPage](t, http.MethodGet, other.url("enrollment-tasks"), http.StatusOK, other.SignedIn).Items; len(got) != 0 {
		t.Fatalf("another Practice's tasks = %+v, want none", got)
	}
}

func TestTask_BillingSetupListsTasksAPageAtATime(t *testing.T) {
	e, fake := filedEnv(t)
	e.taskArrives(fake)
	e.Exec(`INSERT INTO payer_enrollment_tasks (practice_id, enrollment_id, task_id, responsible_party, first_seen_at, complete, completed_at)
	        SELECT $1, 'e-' || n, 't-' || n, 'provider', now() + n * interval '1 second', true, now() FROM generate_series(1, 54) n`, e.Practice.ID)

	first := reqtest.Expect[payerenrollment.TasksPage](t, http.MethodGet, e.url("enrollment-tasks"), http.StatusOK, e.SignedIn)
	if len(first.Items) != 50 || !first.HasMore || first.NextCursor == nil {
		t.Fatalf("first page = %d items, hasMore %v, cursor %v", len(first.Items), first.HasMore, first.NextCursor)
	}
	second := reqtest.Expect[payerenrollment.TasksPage](t, http.MethodGet, e.url("enrollment-tasks")+"?cursor="+*first.NextCursor, http.StatusOK, e.SignedIn)
	if len(second.Items) != 5 || second.HasMore || second.NextCursor != nil {
		t.Fatalf("second page = %d items, hasMore %v", len(second.Items), second.HasMore)
	}
	seen := map[string]bool{}
	for _, task := range append(first.Items, second.Items...) {
		if seen[task.ID] {
			t.Fatalf("task %s listed twice across pages", task.ID)
		}
		seen[task.ID] = true
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.url("enrollment-tasks")+"?cursor=nonsense", http.StatusBadRequest, e.SignedIn)
	badTime := pagecursor.EncodeKeyed("open-first", []string{"0", "yesterday"}, first.Items[0].ID)
	reqtest.ExpectStatus(t, http.MethodGet, e.url("enrollment-tasks")+"?cursor="+badTime, http.StatusBadRequest, e.SignedIn)
}
