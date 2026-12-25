package storedobject_test

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"image"
	"image/png"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/payerenrollment"
	"doula-cloud/api/internal/practicedeletion"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/storedobject"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

const (
	noSuchID    = "00000000-0000-4000-8000-000000000000"
	signedPDF   = "%PDF-1.4\n"
	unnamedFile = "00000000-0000-4000-8000-00000000dead"
)

// store calls uploaded once an upload lands and before the request that made
// it can go on, fails to delete while stuck, refuses the paths in refused, and while cutOff reports an
// upload that landed as failed.
type store struct {
	*objectstore.MemoryStore

	uploaded func()
	stuck    bool
	refused  map[string]error
	unlisted bool
	cutOff   bool
	listed   int
}

func (s *store) Put(ctx context.Context, path, contentType string, r io.Reader) error {
	err := s.MemoryStore.Put(ctx, path, contentType, r)
	if s.uploaded != nil {
		s.uploaded()
	}
	if s.cutOff {
		return errors.New("the connection was lost")
	}
	return err //nolint:wrapcheck // a test double
}

func (s *store) Delete(ctx context.Context, path string) error {
	if s.stuck {
		return errors.New("the store cannot delete")
	}
	if err := s.refused[path]; err != nil {
		return fmt.Errorf("%w: %s", err, path)
	}
	return s.MemoryStore.Delete(ctx, path) //nolint:wrapcheck // a test double
}

func (s *store) List(ctx context.Context, prefix, from string, limit int) ([]string, error) {
	if s.unlisted {
		return nil, errors.New("the store cannot list")
	}
	paths, err := s.MemoryStore.List(ctx, prefix, from, limit)
	s.listed += len(paths)
	return paths, err //nolint:wrapcheck // a test double
}

type env struct {
	*fixture.Scene

	store *store
}

func newEnv(t *testing.T, opts ...fixture.SceneOption) *env {
	t.Helper()
	e := &env{store: &store{MemoryStore: objectstore.NewMemoryStore()}}
	mount := func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
		message.Mount(g, ir, app, e.store, push.NewFakePusher())
		payerenrollment.Mount(g, ir, clearinghouse.NewFake(), nil, clearinghouse.NewRegistry(), e.store)
		staffauth.Mount(g, ir, app, authntest.Verifier{}, authntest.NewFakeAccountManager(), tasknudge.NoOpEnqueuer{}, nil, e.store, offer.WithdrawForDeparture, nil)
		client.Mount(g, ir)
	}
	if len(opts) == 0 {
		opts = []fixture.SceneOption{fixture.SignedInAs(fixture.Owner())}
	}
	e.Scene = fixture.NewScene(t, mount, append(opts, fixture.InPractice(fixture.FlagOn(flag.MedicaidBilling)), fixture.WithClient(fixture.WithPortalLogin()))...)
	return e
}

func (e *env) stored() []string {
	e.T.Helper()
	paths, err := e.store.MemoryStore.List(e.T.Context(), "", "", 1_000_000)
	if err != nil {
		e.T.Fatal(err)
	}
	return paths
}

func (e *env) requireStored(want ...string) {
	e.T.Helper()
	slices.Sort(want)
	if got := e.stored(); !slices.Equal(got, want) {
		e.T.Errorf("stored = %q, want %q", got, want)
	}
}

func (e *env) keep(path string) string {
	e.T.Helper()
	if err := e.store.MemoryStore.Put(e.T.Context(), path, "", strings.NewReader("x")); err != nil {
		e.T.Fatal(err)
	}
	return path
}

func (e *env) sweeps(prefix string) {
	e.T.Helper()
	e.DB.RunAsWorker(e.T, storedobject.Sweeper{Store: e.store, Prefix: prefix}.ProcessPending)
}

func form(t *testing.T, field, name string, content []byte) reqtest.Option {
	t.Helper()
	var body bytes.Buffer
	w := multipart.NewWriter(&body)
	part, err := w.CreateFormFile(field, name)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = part.Write(content)
	_ = w.Close()
	return reqtest.Body(w.FormDataContentType(), body.Bytes())
}

func (e *env) sends(url string, as reqtest.Option) int {
	return e.answers(http.MethodPost, url, as, form(e.T, "attachment", "scan.pdf", []byte(signedPDF)), reqtest.Header("Idempotency-Key", "one-send"))
}

func (e *env) answers(method, url string, opts ...reqtest.Option) int {
	e.T.Helper()
	resp := reqtest.Do(e.T, method, url, opts...)
	_ = resp.Body.Close()
	return resp.StatusCode
}

func (e *env) staffMessages() string {
	return e.PracticeURL("/engagements/" + e.Engagement.ID + "/messages")
}

func (e *env) seedTask() string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO payer_enrollment_tasks (practice_id, enrollment_id, task_id, responsible_party, fields, first_seen_at)
		 VALUES ($1, 'enr-1', gen_random_uuid()::text, 'provider', '[{"Key":"FORM","Type":"document"}]', now()) RETURNING id`, e.Practice.ID)
}

func (e *env) messageBeside() string { return "messages/" + e.Engagement.ID + "/" + unnamedFile }

const namedByMessage = `SELECT attachment_object_path FROM messages`

// upload is one way an object is stored before its row: who sends it, what
// the database can refuse after it, the row's own read of its path, and an
// unnamed path beside it.
type upload struct {
	name, prefix   string
	send           func(*env) int
	table, refusal string
	named          string
	beside         func(*env) string
}

var uploads = []upload{
	{
		"a Staff member's Message", storedobject.MessageAttachments,
		func(e *env) int { return e.sends(e.staffMessages(), e.SignedIn) },
		"messages", `attachment_object_path IS NULL`, namedByMessage, (*env).messageBeside,
	},
	{
		"a Client's Message", storedobject.MessageAttachments,
		func(e *env) int {
			return e.sends(e.URL("/api/portal/engagements/"+e.Engagement.ID+"/messages"), e.AsClient)
		},
		"messages", `attachment_object_path IS NULL`, namedByMessage, (*env).messageBeside,
	},
	{
		"an enrollment task's PDF", storedobject.EnrollmentTaskPDFs,
		func(e *env) int {
			return e.answers(http.MethodPost, e.PracticeURL("/enrollment-tasks/"+e.seedTask()+"/completion"), e.SignedIn, form(e.T, "file", "signed.pdf", []byte(signedPDF)))
		},
		"payer_enrollment_tasks", `signed_copy_path IS NULL`, `SELECT signed_copy_path FROM payer_enrollment_tasks WHERE signed_copy_path IS NOT NULL`,
		func(e *env) string {
			return "enrollment-tasks/" + e.Practice.ID + "/" + e.seedTask() + "/" + unnamedFile + ".pdf"
		},
	},
	{
		"a Staff member's picture", storedobject.StaffPictures,
		func(e *env) int {
			var picture bytes.Buffer
			if err := png.Encode(&picture, image.NewRGBA(image.Rect(0, 0, 100, 100))); err != nil {
				e.T.Fatal(err)
			}
			return e.answers(http.MethodPut, e.URL("/api/staff/picture"), e.SignedIn, form(e.T, "picture", "me.png", picture.Bytes()))
		},
		"staff", `picture_version IS NULL`,
		`SELECT 'staff-pictures/' || id || '/' || picture_version || '.jpg' FROM staff WHERE picture_version IS NOT NULL`,
		func(e *env) string { return "staff-pictures/" + e.Staff.ID + "/" + unnamedFile + ".jpg" },
	},
}

func (e *env) requireNamedAlone(u upload) {
	e.T.Helper()
	e.requireStored(testdb.Scalar[string](e.T, e.DB.Admin, u.named))
}

func TestSweep_BetweenAnUploadAndItsCommitDeletesNothingInFlight(t *testing.T) {
	for _, u := range uploads {
		t.Run(u.name, func(t *testing.T) {
			e := newEnv(t)
			e.DB.OptOutOfOneConnectionPool("the sweep overlaps the upload on purpose, each on its own connection")
			lost := e.keep(u.beside(e))
			var during []string
			e.store.uploaded = func() {
				e.sweeps(u.prefix)
				during = e.stored()
			}

			if got := u.send(e); got >= http.StatusBadRequest {
				t.Fatalf("answer = %d", got)
			}

			if len(during) != 1 || during[0] == lost {
				t.Errorf("stored during the upload = %q, want the one just uploaded and not %q", during, lost)
			}
			e.sweeps(u.prefix)
			e.requireNamedAlone(u)
		})
	}
}

func TestPut_AFailedUploadThatLandedIsDeleted(t *testing.T) {
	for _, u := range uploads {
		t.Run(u.name, func(t *testing.T) {
			e := newEnv(t)
			e.store.cutOff = true

			if got := u.send(e); got != http.StatusInternalServerError {
				t.Fatalf("answer = %d, want 500", got)
			}

			e.requireStored()
		})
	}
}

func TestSweep_DeletesWhatAFailedRequestCouldNot(t *testing.T) {
	for _, u := range uploads {
		t.Run(u.name, func(t *testing.T) {
			e := newEnv(t)
			e.Exec(`ALTER TABLE ` + u.table + ` ADD CONSTRAINT refused_by_test CHECK (` + u.refusal + `)`)
			e.store.stuck = true
			if got := u.send(e); got != http.StatusInternalServerError {
				t.Fatalf("answer = %d, want 500", got)
			}
			left := e.stored()
			if len(left) != 1 {
				t.Fatalf("stored = %q, want the upload nothing could delete", left)
			}
			if err := e.sweepFails(u.prefix); err == nil {
				t.Error("sweep = nil, want the store's failure")
			}
			e.requireStored(left...)

			e.store.stuck = false
			logged := logs(func() { e.sweeps(u.prefix) })

			e.requireStored()
			if !strings.Contains(logged, left[0]) {
				t.Errorf("log = %q, want the deleted path %q in it", logged, left[0])
			}
		})
	}
}

func logs(run func()) string {
	var logged bytes.Buffer
	was := log.Writer()
	log.SetOutput(&logged)
	defer log.SetOutput(was)
	run()
	return logged.String()
}

// sweepFails runs one sweep that is expected to fail, and answers its error.
func (e *env) sweepFails(prefix string, vars ...testdb.SessionVar) error {
	e.T.Helper()
	if len(vars) == 0 {
		vars = []testdb.SessionVar{testdb.NotificationWorker()}
	}
	tx := e.DB.BeginAs(e.T, vars...)
	defer func() { _ = tx.Rollback() }()
	return storedobject.Sweeper{Store: e.store, Prefix: prefix}.ProcessPending(e.T.Context(), tx) //nolint:wrapcheck // the test reads it as it is
}

// The write that puts the Doula on the Engagement comes after the answer, so
// the request cannot delete its own upload.
func TestSweep_DeletesTheAttachmentOfAMessageRolledBackAfterItsAnswer(t *testing.T) {
	e := newEnv(t, fixture.SignedInAs(fixture.Doula()))
	e.Exec(`ALTER TABLE engagement_attachments ADD CONSTRAINT refused_by_test CHECK (false)`)
	e.sends(e.staffMessages(), e.SignedIn)
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM messages`); n != 0 || len(e.stored()) != 1 {
		t.Fatalf("Messages = %d and stored = %q, want the Message rolled back and its upload left", n, e.stored())
	}

	e.sweeps(storedobject.MessageAttachments)

	e.requireStored()
}

func TestSweep_LeavesWhatItCannotPlaceAndEveryOtherPrefix(t *testing.T) {
	e := newEnv(t)
	kept := []string{
		e.keep("messages/" + noSuchID + "/" + unnamedFile),
		e.keep("messages/unreadable/" + unnamedFile),
		e.keep("messages/unreadable"),
		e.keep("enrollment-tasks/" + e.Practice.ID + "/" + noSuchID + "/" + unnamedFile + ".pdf"),
		e.keep("staff-pictures/" + noSuchID + "/" + unnamedFile + ".jpg"),
		e.keep("contracts/" + e.Engagement.ID + "/" + noSuchID + "/" + unnamedFile + ".pdf"),
		e.keep("other/" + e.Engagement.ID + "/" + unnamedFile),
	}
	for _, prefix := range []string{storedobject.SignedPDFs, storedobject.EnrollmentTaskPDFs, storedobject.StaffPictures, "other/"} {
		e.sweeps(prefix)
	}
	beside := e.keep(e.messageBeside())
	e.sweeps(storedobject.EnrollmentTaskPDFs)
	e.requireStored(append(kept, beside)...)

	e.sweeps(storedobject.MessageAttachments)

	e.requireStored(kept...)
}

func TestSweep_RefusedOutsideTheWorkerDoorAndWhenTheStoreCannotList(t *testing.T) {
	e := newEnv(t)
	beside := e.keep(e.messageBeside())

	if err := e.sweepFails(storedobject.MessageAttachments, testdb.Practice(e.Practice.ID)); err == nil || !strings.Contains(err.Error(), "row-level security") {
		t.Errorf("sweep = %v, want it refused", err)
	}
	func() {
		tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID))
		defer func() { _ = tx.Rollback() }()
		if _, err := tx.ExecContext(t.Context(), `SELECT unnamed_objects($1::text[])`, []string{beside}); err == nil || !strings.Contains(err.Error(), "only by the scheduled sweep") {
			t.Errorf("unnamed_objects = %v, want it refused", err)
		}
	}()
	e.store.unlisted = true
	if err := e.sweepFails(storedobject.MessageAttachments); err == nil {
		t.Error("sweep = nil, want the store's failure")
	}
	e.requireStored(beside)
}

func finalizeDeletion(e *env) {
	due := time.Now().Add(-24 * time.Hour)
	e.Exec(`UPDATE practices SET deletion_requested_at = $1::timestamptz - interval '30 days', deletion_requested_by = $2, deletion_finalize_at = $1`, due, e.Staff.ID)
	e.Exec(`INSERT INTO practice_deletion_outbox (act, practice_id, next_attempt_at) SELECT 'finalize', id, $1 FROM practices`, due)
	e.DB.RunAsWorker(e.T, practicedeletion.Worker{Sender: &mail.FakeSender{}, Now: time.Now, From: "a@b.test", ReplyTo: "a@b.test", AppBaseURL: "https://app.example.test"}.ProcessPending)
	if n := testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM practices WHERE deleted_at IS NOT NULL`); n != 1 {
		e.T.Fatal("the Deletion did not finish")
	}
}

func TestSweep_AfterAnErasureOrAFinalDeletionOnlyNamedObjectsStay(t *testing.T) {
	for _, tc := range []struct {
		name, done string
		goes       func(*env)
	}{
		{"an Erasure", `SELECT count(*) FROM clients WHERE erased_at IS NOT NULL`, func(e *env) {
			reqtest.ExpectStatus(e.T, http.MethodPost, e.PracticeURL("/clients/"+e.Engagement.Client.ID+"/erasure"), http.StatusOK, e.SignedIn)
		}},
		{"a final deletion", `SELECT count(*) FROM practices WHERE deleted_at IS NOT NULL`, finalizeDeletion},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)
			var named []string
			for _, u := range uploads[1:] {
				if got := u.send(e); got >= http.StatusBadRequest {
					t.Fatalf("%s: answer = %d", u.name, got)
				}
				named = append(named, testdb.Scalar[string](t, e.DB.Admin, u.named))
				e.keep(u.beside(e))
			}

			tc.goes(e)
			if n := testdb.Scalar[int](t, e.DB.Admin, tc.done); n != 1 {
				t.Fatal("it did not finish")
			}
			for i, u := range uploads[1:] {
				if got := testdb.Scalar[string](t, e.DB.Admin, u.named); got != named[i] {
					t.Errorf("%s: the row names %q, want it to go on naming %q", u.name, got, named[i])
				}
			}
			for _, u := range uploads[1:] {
				e.sweeps(u.prefix)
			}

			e.requireStored(named...)
		})
	}
}

// A covered Practice's Messages and Contracts go with it, so their files do
// too; an enrollment task is the Practice's own record and keeps its PDF
// (#4696).
func TestSweep_AfterACoveredPracticesDeletionTheFilesOfCareGo(t *testing.T) {
	e := newEnv(t)
	var kept []string
	for _, u := range uploads[1:] {
		if got := u.send(e); got >= http.StatusBadRequest {
			t.Fatalf("%s: answer = %d", u.name, got)
		}
		path := testdb.Scalar[string](t, e.DB.Admin, u.named)
		if u.prefix != storedobject.SignedPDFs && u.prefix != storedobject.MessageAttachments {
			kept = append(kept, path)
		}
	}
	e.Exec(`INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind) SELECT id, 'practice', id, 'baa_accepted', '{}', 'system' FROM practices`)
	finalizeDeletion(e)
	for _, u := range uploads[1:] {
		e.sweeps(u.prefix)
	}
	e.requireStored(kept...)
}
