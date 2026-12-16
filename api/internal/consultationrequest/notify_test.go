package consultationrequest_test

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/outbox"
)

const (
	drainSecret = "drain-secret-test"
	baseURL     = "https://app.example"
	wantSubject = "DoulaCloud: a new consultation request is waiting"
)

// newNotifyEnv is an env whose clock starts months before the real instant:
// the outbox claim compares next_attempt_at with the database's own now(),
// so a row received at a test instant later than that is not yet due.
func newNotifyEnv(t *testing.T) *env {
	t.Helper()
	e := newEnv(t)
	e.now.Store(time.Date(2026, time.March, 2, 15, 0, 0, 0, time.UTC).UnixNano())
	return e
}

func (e *env) clockNow() time.Time { return time.Unix(0, e.now.Load()).UTC() }

// drain drives one pass of proc through the handler the drain calls, with
// the notification door set as production sets it and the clock the test
// holds.
func (e *env) drain(proc outbox.Processor) {
	e.t.Helper()
	handler := clock.Middleware(e.clockNow)(
		outbox.ProcessHandler(e.db.App, proc, internalauth.FromSecret(drainSecret), outbox.NotificationDoor))
	srv := httptest.NewServer(handler)
	e.t.Cleanup(srv.Close)
	req, err := http.NewRequestWithContext(e.t.Context(), http.MethodPost, srv.URL, nil)
	if err != nil {
		e.t.Fatalf("build request: %v", err)
	}
	req.Header.Set("X-Internal-Secret", drainSecret)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatalf("drain: %v", err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		e.t.Fatalf("drain status = %d, want 200", resp.StatusCode)
	}
}

func (e *env) notify(sender mail.Sender) {
	e.t.Helper()
	e.drain(consultationrequest.NewNotifyWorker(outbox.Mailer{
		Sender: sender, Now: e.clockNow, AppBaseURL: baseURL,
		From: "DoulaCloud <notifications@mg.example.test>", ReplyTo: "support@mg.example.test",
	}))
}

func (e *env) address(staffID string) string {
	e.t.Helper()
	var address string
	if err := e.db.Admin.QueryRowContext(e.t.Context(), `SELECT email FROM staff WHERE id = $1`, staffID).Scan(&address); err != nil {
		e.t.Fatalf("read address: %v", err)
	}
	return address
}

// send posts a request with its own message, so two sends are two requests
// and not one repeated.
func (e *env) send(message string) {
	e.t.Helper()
	v := valid()
	v.Set(fMessage, message)
	if got := e.postForm(slug, v); got.status != http.StatusSeeOther {
		e.t.Fatalf("post status = %d, want 303: %s", got.status, got.body)
	}
}

func (e *env) outboxRows(status string) int {
	return e.count(`SELECT count(*) FROM consultation_request_outbox WHERE status = $1::consultation_request_outbox_status`, status)
}

func (e *env) skipped(reason string) int {
	return e.count(`SELECT count(*) FROM consultation_request_outbox
	                 WHERE status = 'skipped' AND skip_reason = $1::outbox_skip_reason`, reason)
}

func recipients(sent []mail.Message) []string {
	to := make([]string, len(sent))
	for i, m := range sent {
		to[i] = m.To
	}
	return to
}

func TestNotify_EachOwnerAndAdminGetsAnEmailAndTheDoulaGetsNone(t *testing.T) {
	e := newNotifyEnv(t)
	e.send("We are due in March and want a birth doula.")

	sender := &mail.FakeSender{}
	e.notify(sender)

	sent := sender.Sent()
	want := map[string]bool{e.address(e.owner.ID): true, e.address(e.admin.ID): true}
	if len(sent) != len(want) {
		t.Fatalf("sent %v, want one each to %v", recipients(sent), want)
	}
	for _, m := range sent {
		if !want[m.To] {
			t.Errorf("sent to %q, want only an Owner or Admin of the Practice", m.To)
		}
	}
	if e.outboxRows("sent") != 2 {
		t.Errorf("sent rows = %d, want 2", e.outboxRows("sent"))
	}
}

func TestNotify_CarriesALinkAndNothingThePersonTyped(t *testing.T) {
	e := newNotifyEnv(t)
	v := url.Values{
		fName:    {"Marisol Tran"},
		fEmail:   {"marisol.tran@example.com"},
		fPhone:   {"585-555-0199"},
		fMessage: {"Due in March, SENTINELMESSAGE"},
	}
	if got := e.postForm(slug, v); got.status != http.StatusSeeOther {
		t.Fatalf("post status = %d: %s", got.status, got.body)
	}

	sender := &mail.FakeSender{}
	e.notify(sender)

	sent := sender.Sent()
	if len(sent) == 0 {
		t.Fatal("no email was sent")
	}
	link := baseURL + "/practices/" + e.practiceID + "/consultation-requests"
	for _, m := range sent {
		if m.Subject != wantSubject {
			t.Errorf("subject = %q, want %q", m.Subject, wantSubject)
		}
		if !strings.Contains(m.Text, link) {
			t.Errorf("text = %q, want the link %q", m.Text, link)
		}
		for _, typed := range []string{"Marisol", "Tran", "marisol.tran", "585-555-0199", "5855550199", "SENTINELMESSAGE", "March"} {
			if strings.Contains(m.Subject+m.Text, typed) {
				t.Errorf("the email carries %q from the request: %s", typed, m.Text)
			}
		}
		if m.To == "marisol.tran@example.com" {
			t.Errorf("an email went to the address in the request")
		}
	}
}

func TestNotify_TwoRequestsInAnHourSendOneEmailEach_AndTheNextHourSendsAnother(t *testing.T) {
	e := newNotifyEnv(t)
	sender := &mail.FakeSender{}

	e.send("first")
	e.notify(sender)
	if got := len(sender.Sent()); got != 2 {
		t.Fatalf("after the first request: %d emails, want 2", got)
	}

	e.advance(59 * time.Minute)
	e.send("second")
	e.notify(sender)
	if got := len(sender.Sent()); got != 2 {
		t.Fatalf("a request 59 minutes later: %d emails, want still 2", got)
	}
	if got := e.skipped("hourly_cap"); got != 2 {
		t.Errorf("rows skipped as hourly_cap = %d, want 2 (one per recipient)", got)
	}

	e.advance(time.Minute)
	e.send("third")
	e.notify(sender)
	if got := len(sender.Sent()); got != 4 {
		t.Fatalf("a request an hour after the first email: %d emails, want 4", got)
	}
}

func TestNotify_TheCapIsPerRecipientPerPractice(t *testing.T) {
	e := newNotifyEnv(t)
	other := newNotifyEnv(t)
	sender := &mail.FakeSender{}

	e.send("one Practice")
	e.notify(sender)
	other.send("another Practice")
	other.notify(sender)

	if got := len(sender.Sent()); got != 4 {
		t.Fatalf("emails = %d, want 2 for each Practice", got)
	}
}

func TestNotify_NoReminderIsEverSent(t *testing.T) {
	e := newNotifyEnv(t)
	sender := &mail.FakeSender{}
	e.send("nobody answers")
	e.notify(sender)

	for _, wait := range []time.Duration{time.Hour, 24 * time.Hour, 80 * 24 * time.Hour} {
		e.advance(wait)
		e.notify(sender)
	}
	if got := len(sender.Sent()); got != 2 {
		t.Fatalf("emails = %d after a request nobody answered, want only the 2 at receipt", got)
	}
}

func TestNotify_ASuppressedAddressIsDeadLetteredLikeEveryOtherNotification(t *testing.T) {
	e := newNotifyEnv(t)
	e.send("suppressed")

	e.notify(&mail.FakeSender{Err: mail.ErrSuppressed})

	if got := e.outboxRows("dead_lettered"); got != 2 {
		t.Errorf("dead-lettered rows = %d, want 2", got)
	}
}

func TestNotify_MailsNothingForARequestNoLongerWaiting(t *testing.T) {
	e := newNotifyEnv(t)
	e.send("gone before the email")
	e.advance(consultationrequest.Retention)
	e.drain(consultationrequest.Expirer{})

	sender := &mail.FakeSender{}
	e.notify(sender)

	if got := len(sender.Sent()); got != 0 {
		t.Errorf("emails = %d, want 0", got)
	}
	if got := e.skipped("already_resolved"); got != 2 {
		t.Errorf("rows skipped as already_resolved = %d, want 2", got)
	}
}

func TestNotify_MailsNothingToSomeoneWhoIsNoLongerAnOwnerOrAdmin(t *testing.T) {
	e := newNotifyEnv(t)
	e.send("the Admin became a Doula")
	e.exec(`UPDATE practice_memberships SET roles = ARRAY['doula']::practice_role[] WHERE staff_id = $1`, e.admin.ID)

	sender := &mail.FakeSender{}
	e.notify(sender)

	if got := recipients(sender.Sent()); len(got) != 1 || got[0] != e.address(e.owner.ID) {
		t.Fatalf("sent to %v, want only the Owner", got)
	}
	if got := e.skipped("already_resolved"); got != 1 {
		t.Errorf("rows skipped as already_resolved = %d, want 1", got)
	}
}

func TestNotify_MailsNothingForAPracticeInItsDeletionWindow(t *testing.T) {
	e := newNotifyEnv(t)
	e.send("the Practice is leaving")
	e.exec(`UPDATE practices SET deletion_requested_at = $2, deletion_requested_by = $3, deletion_finalize_at = $4 WHERE id = $1`,
		e.practiceID, e.clockNow(), e.owner.ID, e.clockNow().Add(30*24*time.Hour))

	sender := &mail.FakeSender{}
	e.notify(sender)

	if got := len(sender.Sent()); got != 0 {
		t.Errorf("emails = %d, want 0", got)
	}
	if got := e.skipped("practice_deleting"); got != 2 {
		t.Errorf("rows skipped as practice_deleting = %d, want 2", got)
	}
}
