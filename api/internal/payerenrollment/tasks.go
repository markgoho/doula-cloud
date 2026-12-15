package payerenrollment

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/staffnotice"
)

const (
	actionTaskAssigned = string(activity.ActionEnrollmentTaskAssigned)
	actionTaskUploaded = string(activity.ActionEnrollmentTaskUploaded)
	actionTaskClosed   = string(activity.ActionEnrollmentTaskClosed)

	// maxPDFBytes is the same 10 MB the Message attachments take.
	maxPDFBytes        = 10 << 20
	maxUploadBodyBytes = maxPDFBytes + 64<<10
	fileField          = "file"
	pdfType            = "application/pdf"
)

const (
	msgNoSuchTask     = "That task was not found"
	msgTaskDone       = "This task is already done"
	msgFileTooLarge   = "The selected file must be smaller than 10MB"
	msgFileEmpty      = "The selected file is empty"
	msgFileNotPDF     = "The selected file must be a PDF"
	msgFileMissing    = "Select a signed PDF"
	msgFileUnreadable = "The selected file could not be read"
	msgNotAMember     = "Choose someone who works at this Practice"
	msgUploadFailed   = "DoulaCloud could not send the signed form to the clearinghouse. It is saved here. Try again in a few minutes"
)

// Person is a Staff member as a task names her.
type Person struct {
	StaffID string `json:"staffId"`
	Name    string `json:"name"`
}

// Task is one clearinghouse task that needs a person, as its screen reads it.
type Task struct {
	ID              string `json:"id"`
	PayerName       string `json:"payerName"`
	TransactionType string `json:"transactionType"`
	// Instructions are the clearinghouse's words, as it wrote them.
	Instructions string `json:"instructions"`
	// FormURL is where the form to sign downloads from, empty when the task
	// has none.
	FormURL string `json:"formUrl"`
	// AsksForDocument is true when the task wants a signed PDF back.
	AsksForDocument bool    `json:"asksForDocument"`
	IsComplete      bool    `json:"isComplete"`
	AssignedTo      *Person `json:"assignedTo,omitzero"`
	AssignedAt      string  `json:"assignedAt"`
	UploadedBy      *Person `json:"uploadedBy,omitzero"`
	UploadedAt      string  `json:"uploadedAt"`
	FileName        string  `json:"fileName"`
	CompletedAt     string  `json:"completedAt"`
}

// ReassignRequest names who the task goes to.
type ReassignRequest struct {
	StaffID string `json:"staffId"`
}

type taskDiff struct {
	TaskID     string `json:"taskId"`
	AssignedTo string `json:"assignedTo,omitzero"`
	FileName   string `json:"fileName,omitzero"`
}

const selectTasks = `
SELECT t.id, COALESCE(e.payer_id, ''), COALESCE(e.transaction_type, ''), t.instructions, t.form_download_url,
       t.requested_document <> '' OR t.fields @> '[{"Type":"document"}]'::jsonb, t.complete,
       COALESCE(t.assigned_to::text, ''), COALESCE(a.name, ''), t.assigned_at,
       COALESCE(t.uploaded_by::text, ''), COALESCE(u.name, ''), t.uploaded_at,
       COALESCE(t.signed_copy_name, ''), t.completed_at
  FROM payer_enrollment_tasks t
  LEFT JOIN payer_enrollments e ON e.practice_id = t.practice_id AND e.enrollment_id = t.enrollment_id
  LEFT JOIN staff a ON a.id = t.assigned_to
  LEFT JOIN staff u ON u.id = t.uploaded_by
 WHERE t.practice_id = $1 AND t.responsible_party = 'provider'`

func scanTask(scan func(...any) error) (Task, error) {
	var (
		t                                   Task
		payerID, assignedID, uploadedID     string
		assignedName, uploadedName          string
		assignedAt, uploadedAt, completedAt sql.NullTime
	)
	if err := scan(&t.ID, &payerID, &t.TransactionType, &t.Instructions, &t.FormURL, &t.AsksForDocument, &t.IsComplete,
		&assignedID, &assignedName, &assignedAt, &uploadedID, &uploadedName, &uploadedAt, &t.FileName, &completedAt); err != nil {
		return Task{}, err
	}
	if p, ok := payerrates.Must().Payer(payerID); ok {
		t.PayerName = p.Name
	}
	if assignedID != "" {
		t.AssignedTo = &Person{StaffID: assignedID, Name: assignedName}
	}
	if uploadedID != "" {
		t.UploadedBy = &Person{StaffID: uploadedID, Name: uploadedName}
	}
	t.AssignedAt = rfc3339(assignedAt)
	t.UploadedAt = rfc3339(uploadedAt)
	t.CompletedAt = rfc3339(completedAt)
	return t, nil
}

func rfc3339(t sql.NullTime) string {
	if !t.Valid {
		return ""
	}
	return t.Time.UTC().Format(time.RFC3339)
}

func readTasks(ctx context.Context, tx *sql.Tx, practiceID, assignedTo string) ([]Task, error) {
	query := selectTasks + ` AND ($2 = '' OR t.assigned_to::text = $2) ORDER BY t.complete, t.first_seen_at, t.id`
	rows, err := tx.QueryContext(ctx, query, practiceID, assignedTo)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("payerenrollment: read tasks: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := []Task{}
	for rows.Next() {
		t, err := scanTask(rows.Scan)
		if err != nil {
			// coverage:ignore reason: plain columns always scan
			return nil, fmt.Errorf("payerenrollment: scan task: %w", err)
		}
		out = append(out, t)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("payerenrollment: iterate tasks: %w", err)
	}
	return out, nil
}

func readTask(ctx context.Context, tx *sql.Tx, practiceID, taskID string) (Task, bool, error) {
	t, err := scanTask(tx.QueryRowContext(ctx, selectTasks+` AND t.id = $2`, practiceID, taskID).Scan)
	if errors.Is(err, sql.ErrNoRows) {
		return Task{}, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Task{}, false, fmt.Errorf("payerenrollment: read task: %w", err)
	}
	return t, true, nil
}

func fail(w http.ResponseWriter) {
	// coverage:ignore reason: reached only on a DB failure, not exercised by unit tests
	apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
}

// MyTasksHandler answers one Staff member's own tasks: the doula herself, an
// Owner or an Admin.
func MyTasksHandler() http.Handler {
	return staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
		if c.ID("staffId") != c.StaffID && !c.Reader.IsOwnerOrAdmin() {
			apierr.Write(w, http.StatusForbidden, apierr.CodeForbidden, msgNoSuchTask, nil)
			return
		}
		tasks, err := readTasks(r.Context(), c.Tx, c.PracticeID, c.ID("staffId"))
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			fail(w)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, tasks)
	}, staffauth.PathID("staff", "staffId"))
}

const (
	tasksPageSize   = 50
	tasksOrder      = "open-first"
	msgTasksCursor  = "That page of tasks is not one this list gave."
	taskKeyOpen     = "0"
	taskKeyComplete = "1"
)

// TasksPage is one page of the Practice's tasks, open ones first, oldest
// first within each.
type TasksPage struct {
	Items      []Task  `json:"items"`
	NextCursor *string `json:"nextCursor,omitempty"`
	HasMore    bool    `json:"hasMore"`
}

type taskRow struct {
	task      Task
	firstSeen time.Time
}

type taskCursor struct {
	complete  bool
	firstSeen time.Time
	id        string
}

func decodeTaskCursor(raw string) (taskCursor, error) {
	k, err := pagecursor.DecodeKeyed(raw, tasksOrder)
	if err != nil || len(k.Keys) != 2 || (k.Keys[0] != taskKeyOpen && k.Keys[0] != taskKeyComplete) {
		return taskCursor{}, errors.New("payerenrollment: not a tasks cursor")
	}
	at, err := pagecursor.ParseTimeKey(k.Keys[1])
	if err != nil {
		return taskCursor{}, fmt.Errorf("payerenrollment: tasks cursor: %w", err)
	}
	return taskCursor{complete: k.Keys[0] == taskKeyComplete, firstSeen: at, id: k.ID}, nil
}

func readTasksAfter(ctx context.Context, tx *sql.Tx, practiceID string, after *taskCursor) ([]taskRow, error) {
	query := strings.Replace(selectTasks, "t.completed_at\n  FROM", "t.completed_at, t.first_seen_at\n  FROM", 1)
	args := []any{practiceID, tasksPageSize + 1}
	if after != nil {
		query += ` AND (t.complete, t.first_seen_at, t.id) > ($3::boolean, $4::timestamptz, $5::uuid)`
		args = append(args, after.complete, after.firstSeen, after.id)
	}
	rows, err := tx.QueryContext(ctx, query+` ORDER BY t.complete, t.first_seen_at, t.id LIMIT $2`, args...)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("payerenrollment: read tasks: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []taskRow
	for rows.Next() {
		var row taskRow
		t, err := scanTask(func(dest ...any) error { return rows.Scan(append(dest, &row.firstSeen)...) })
		if err != nil {
			// coverage:ignore reason: plain columns always scan
			return nil, fmt.Errorf("payerenrollment: scan task: %w", err)
		}
		row.task = t
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("payerenrollment: iterate tasks: %w", err)
	}
	return out, nil
}

// AllTasksHandler answers the Practice's tasks a page at a time, for Billing
// setup: open ones first, then oldest first.
func AllTasksHandler() http.Handler {
	return staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
		page, ok := pagecursor.FetchKeyed(w, r, msgTasksCursor, tasksOrder, tasksPageSize, decodeTaskCursor,
			func(after *taskCursor) ([]taskRow, error) {
				return readTasksAfter(r.Context(), c.Tx, c.PracticeID, after)
			},
			func(row taskRow) ([]string, string) {
				done := taskKeyOpen
				if row.task.IsComplete {
					done = taskKeyComplete
				}
				return []string{done, pagecursor.TimeKey(row.firstSeen)}, row.task.ID
			})
		if !ok {
			return
		}
		out := TasksPage{Items: make([]Task, 0, len(page.Items)), NextCursor: page.Next, HasMore: page.HasMore}
		for _, row := range page.Items {
			out.Items = append(out.Items, row.task)
		}
		apierr.WriteJSON(w, http.StatusOK, out)
	})
}

// mayWork reports whether the caller may open and work the task: whoever it
// is assigned to, an Owner or an Admin.
func mayWork(c staffauth.Call, t Task) bool {
	return c.Reader.IsOwnerOrAdmin() || (t.AssignedTo != nil && t.AssignedTo.StaffID == c.StaffID)
}

// TaskHandler answers one task. A task that is not hers is not found.
func TaskHandler() http.Handler {
	return staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
		t, found, err := readTask(r.Context(), c.Tx, c.PracticeID, c.ID("taskId"))
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			fail(w)
			return
		}
		if !found || !mayWork(c, t) {
			apierr.WriteError(w, msgNoSuchTask, http.StatusNotFound)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, t)
	}, staffauth.PathID("task", "taskId"))
}

// UploadHandler takes the signed PDF: it is kept in the object store beside
// Message attachments, sent on to the clearinghouse, and the task closes
// when the clearinghouse takes it.
func UploadHandler(client clearinghouse.Client, store objectstore.ObjectStore) http.Handler {
	return staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
		ctx := r.Context()
		taskID := c.ID("taskId")
		var enrollmentID, clearinghouseTaskID string
		err := c.Tx.QueryRowContext(ctx,
			`SELECT enrollment_id, task_id FROM payer_enrollment_tasks WHERE id = $1 AND practice_id = $2 AND responsible_party = 'provider' FOR UPDATE`,
			taskID, c.PracticeID).Scan(&enrollmentID, &clearinghouseTaskID)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, msgNoSuchTask, http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			fail(w)
			return
		}
		t, _, err := readTask(ctx, c.Tx, c.PracticeID, taskID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			fail(w)
			return
		}
		if !mayWork(c, t) {
			apierr.WriteError(w, msgNoSuchTask, http.StatusNotFound)
			return
		}
		if t.IsComplete {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgTaskDone, nil)
			return
		}
		pdf, name, ok := readPDF(w, r)
		if !ok {
			return
		}
		now := clock.Now(ctx)
		path := fmt.Sprintf("enrollment-tasks/%s/%s/%d.pdf", c.PracticeID, taskID, now.UnixNano())
		if err := store.Put(ctx, path, pdfType, bytes.NewReader(pdf)); err != nil {
			// coverage:ignore reason: the memory store never fails, and a GCS failure is not reproducible in a unit test
			fail(w)
			return
		}
		receipt, err := client.UploadEnrollmentDocument(ctx, clearinghouse.EnrollmentDocument{
			EnrollmentID: enrollmentID, TaskID: clearinghouseTaskID, Name: name, PDF: pdf,
		})
		if err != nil {
			log.Printf("payerenrollment: sending signed form for task %s: %v", taskID, err)
			apierr.WriteError(w, msgUploadFailed, http.StatusBadGateway)
			return
		}
		if _, err := c.Tx.ExecContext(ctx,
			`UPDATE payer_enrollment_tasks
			    SET signed_copy_path = $2, signed_copy_name = $3, document_id = $4, uploaded_by = $5, uploaded_at = $6,
			        complete = true, completed_at = $6
			  WHERE id = $1`,
			taskID, path, name, receipt.DocumentID, c.StaffID, now); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			fail(w)
			return
		}
		actor := activity.StaffActor(c.StaffID)
		for _, e := range []struct {
			action string
			diff   taskDiff
		}{
			{actionTaskUploaded, taskDiff{TaskID: taskID, FileName: name}},
			{actionTaskClosed, taskDiff{TaskID: taskID}},
		} {
			if err := recordTask(ctx, c.Tx, c.PracticeID, e.action, e.diff, actor, now); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				fail(w)
				return
			}
		}
		done, _, err := readTask(ctx, c.Tx, c.PracticeID, taskID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			fail(w)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, done)
	}, staffauth.PathID("task", "taskId"))
}

// readPDF reads the one file of an upload, refusing what is not a PDF or is
// over 10 MB or empty. The type is sniffed, never taken from the header.
func readPDF(w http.ResponseWriter, r *http.Request) (pdf []byte, name string, ok bool) {
	refuse := func(status int, msg string) ([]byte, string, bool) {
		code := apierr.CodeInvalidArgument
		if status == http.StatusRequestEntityTooLarge {
			code = apierr.CodePayloadTooLarge
		}
		apierr.WriteFieldError(w, status, code, fileField, msg)
		return nil, "", false
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxUploadBodyBytes)
	if err := r.ParseMultipartForm(1 << 20); err != nil { //nolint:gosec // bounded by the MaxBytesReader wrap above
		if _, tooBig := errors.AsType[*http.MaxBytesError](err); tooBig {
			return refuse(http.StatusRequestEntityTooLarge, msgFileTooLarge)
		}
		return refuse(http.StatusBadRequest, msgFileMissing)
	}
	file, header, err := r.FormFile(fileField)
	if err != nil {
		return refuse(http.StatusBadRequest, msgFileMissing)
	}
	defer func() { _ = file.Close() }()
	if header.Size > maxPDFBytes {
		return refuse(http.StatusRequestEntityTooLarge, msgFileTooLarge)
	}
	if header.Size == 0 {
		return refuse(http.StatusBadRequest, msgFileEmpty)
	}
	body, err := io.ReadAll(io.LimitReader(file, maxPDFBytes+1))
	if err != nil {
		// coverage:ignore reason: a parsed multipart.File failing mid-read is a filesystem-level failure
		return refuse(http.StatusBadRequest, msgFileUnreadable)
	}
	if http.DetectContentType(body) != pdfType {
		return refuse(http.StatusBadRequest, msgFileNotPDF)
	}
	return body, header.Filename, true
}

// ReassignHandler moves an open task to another person at the Practice. Owner
// and Admin, declared at the mount.
func ReassignHandler() http.Handler {
	return staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
		var req ReassignRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		ctx := r.Context()
		var current sql.NullString
		var complete bool
		err := c.Tx.QueryRowContext(ctx,
			`SELECT assigned_to::text, complete FROM payer_enrollment_tasks
			  WHERE id = $1 AND practice_id = $2 AND responsible_party = 'provider' FOR UPDATE`,
			c.ID("taskId"), c.PracticeID).Scan(&current, &complete)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, msgNoSuchTask, http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			fail(w)
			return
		}
		if complete {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, msgTaskDone, nil)
			return
		}
		var isMember bool
		if err := c.Tx.QueryRowContext(ctx,
			`SELECT EXISTS (SELECT 1 FROM practice_memberships WHERE practice_id = $1 AND staff_id::text = $2)`,
			c.PracticeID, req.StaffID).Scan(&isMember); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			fail(w)
			return
		}
		if !isMember {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, msgNotAMember, map[string]string{"staffId": msgNotAMember})
			return
		}
		if current.String != req.StaffID {
			if err := assign(ctx, c.Tx, c.PracticeID, c.ID("taskId"), req.StaffID, activity.StaffActor(c.StaffID), c.StaffID, clock.Now(ctx)); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				fail(w)
				return
			}
		}
		t, _, err := readTask(ctx, c.Tx, c.PracticeID, c.ID("taskId"))
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			fail(w)
			return
		}
		apierr.WriteJSON(w, http.StatusOK, t)
	}, staffauth.PathID("task", "taskId"))
}

func recordTask(ctx context.Context, tx *sql.Tx, practiceID, action string, diff taskDiff, actor activity.Actor, now time.Time) error {
	body, _ := json.Marshal(diff)
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID: practiceID, SubjectKind: activity.SubjectPractice, SubjectID: practiceID,
		Action: action, Diff: body, Actor: actor, CreatedAt: now,
	}, activity.ScopedTo(practiceID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: record %s: %w", action, err)
	}
	return nil
}

// assign puts the task on staffID, records it, and queues the one email that
// tells her. triggeredBy is the person who moved it, empty when the
// clearinghouse's event did.
func assign(ctx context.Context, tx *sql.Tx, practiceID, taskID, staffID string, actor activity.Actor, triggeredBy string, now time.Time) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE payer_enrollment_tasks SET assigned_to = $2, assigned_at = $3 WHERE id = $1`, taskID, staffID, now); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: assign task: %w", err)
	}
	if err := recordTask(ctx, tx, practiceID, actionTaskAssigned, taskDiff{TaskID: taskID, AssignedTo: staffID}, actor, now); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: record assignment: %w", err)
	}
	if err := staffnotice.Queue(ctx, tx, staffnotice.Notice{
		PracticeID: practiceID, RecipientStaffID: staffID, Kind: staffnotice.KindEnrollmentTaskAssigned,
		SubjectID: taskID, TriggeredBy: triggeredBy,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payerenrollment: tell assignee: %w", err)
	}
	return nil
}

// defaultAssignee is the Owner a task lands on when no one else's signature
// is known: the Owner who asked for the enrollment, else the Practice's
// longest-standing Owner. Empty when the Practice has none.
func defaultAssignee(ctx context.Context, tx *sql.Tx, practiceID, enrollmentID string) (string, error) {
	var id string
	err := tx.QueryRowContext(ctx,
		`SELECT pm.staff_id::text FROM practice_memberships pm
		  WHERE pm.practice_id = $1 AND 'owner' = ANY(pm.roles)
		  ORDER BY pm.staff_id = (SELECT requested_by FROM payer_enrollments WHERE practice_id = $1 AND enrollment_id = $2 LIMIT 1) DESC NULLS LAST,
		           pm.created_at, pm.staff_id
		  LIMIT 1`, practiceID, enrollmentID).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("payerenrollment: find owner: %w", err)
	}
	return id, nil
}

// noteTask runs after a task is stored: a new task for the provider is
// assigned, and an open one the clearinghouse now reports done is closed.
func noteTask(ctx context.Context, tx *sql.Tx, practiceID string, e clearinghouse.Enrollment, t clearinghouse.EnrollmentTask, wasKnown, wasComplete bool, now time.Time) error {
	var rowID string
	var assigned sql.NullString
	if err := tx.QueryRowContext(ctx,
		`SELECT id, assigned_to::text FROM payer_enrollment_tasks WHERE practice_id = $1 AND task_id = $2`,
		practiceID, t.ID).Scan(&rowID, &assigned); err != nil {
		// coverage:ignore reason: the row was just written
		return fmt.Errorf("payerenrollment: read stored task: %w", err)
	}
	if t.ResponsibleParty == clearinghouse.TaskForProvider && !t.Complete && !assigned.Valid {
		owner, err := defaultAssignee(ctx, tx, practiceID, e.ID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
		if owner != "" {
			return assign(ctx, tx, practiceID, rowID, owner, activity.SystemActor(), "", now)
		}
		return nil
	}
	if wasKnown && !wasComplete && t.Complete && t.ResponsibleParty == clearinghouse.TaskForProvider {
		return recordTask(ctx, tx, practiceID, actionTaskClosed, taskDiff{TaskID: rowID}, activity.SystemActor(), now)
	}
	return nil
}
