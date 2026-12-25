package superbillnotice_test

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/superbillnotice"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

// jscpd:ignore-start -- the fixture, the worker-door drive and the cases are contractnotice's and staffnotice's, over this package's own worker and table

const (
	workerSecret  = "worker-secret-test"
	appBaseURL    = "https://app.example.test"
	clientName    = "Amara"
	practiceNamed = "Sunrise Doula Care"
	clientAddress = "amara@example.com"
)

type fixture struct {
	db           *testdb.DB
	practiceID   string
	staffID      string
	clientID     string
	engagementID string
	superbillID  string
}

func newFixture(t *testing.T, email string) fixture {
	t.Helper()
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, practiceNamed)
	staffID := testdb.SeedStaffAtPractice(t, db, practiceID, "uid-owner", []string{"owner"}, "employee")
	clientID, engagementID := testdb.SeedNamedEngagement(t, db, practiceID, clientName, email)
	superbillID := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO superbills (practice_id, engagement_id, status, reference, issued_at, issued_by)
		 VALUES ($1, $2, 'issued', 'SB-0001', now(), $3) RETURNING id`, practiceID, engagementID, staffID)
	return fixture{db: db, practiceID: practiceID, staffID: staffID, clientID: clientID, engagementID: engagementID, superbillID: superbillID}
}

func (f fixture) queue(t *testing.T) {
	t.Helper()
	tx := f.db.BeginAdmin(t)
	if err := superbillnotice.Queue(t.Context(), tx, f.practiceID, f.engagementID, f.superbillID, f.staffID); err != nil {
		_ = tx.Rollback()
		t.Fatalf("queue: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
}

func (f fixture) run(t *testing.T, sender mail.Sender) {
	t.Helper()
	now := time.Now()
	worker := superbillnotice.NewWorker(outbox.Mailer{
		Sender: sender, Now: func() time.Time { return now }, AppBaseURL: appBaseURL,
		From: "DoulaCloud <notifications@mg.example.test>", ReplyTo: "noreply@mg.example.test",
	})
	srv := httptest.NewServer(outbox.ProcessHandler(f.db.App, worker, internalauth.FromSecret(workerSecret), outbox.NotificationDoor))
	t.Cleanup(srv.Close)
	req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, srv.URL, nil)
	if err != nil {
		t.Fatalf("build request: %v", err)
	}
	req.Header.Set("X-Internal-Secret", workerSecret)
	resp, err := srv.Client().Do(req)
	if err != nil {
		t.Fatalf("request: %v", err)
	}
	defer func() { _ = resp.Body.Close() }()
	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("worker status = %d: %s", resp.StatusCode, body)
	}
}

func (f fixture) mails(t *testing.T) []mail.Message {
	t.Helper()
	sender := &mail.FakeSender{}
	f.run(t, sender)
	return sender.Sent()
}

func (f fixture) rows(t *testing.T) int {
	t.Helper()
	return testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM superbill_notice_outbox WHERE superbill_id = $1`, f.superbillID)
}

type outboxRow struct {
	status  string
	address *string
	reason  *string
	skip    *string
}

func (f fixture) read(t *testing.T) outboxRow {
	t.Helper()
	var r outboxRow
	if err := f.db.Admin.QueryRowContext(t.Context(),
		`SELECT status::text, sent_to_address, dead_letter_reason::text, skip_reason::text
		   FROM superbill_notice_outbox WHERE superbill_id = $1`, f.superbillID,
	).Scan(&r.status, &r.address, &r.reason, &r.skip); err != nil {
		t.Fatalf("read outbox: %v", err)
	}
	return r
}

func (f fixture) acceptedClient(t *testing.T) {
	t.Helper()
	testdb.SeedPortalUser(t, f.db, "uid-amara", f.clientID)
}

func requireContentFree(t *testing.T, msg mail.Message) {
	t.Helper()
	text := strings.ToLower(msg.Subject + strings.ReplaceAll(msg.Text, appBaseURL, ""))
	if i := strings.Index(text, "/portal/"); i >= 0 {
		text = text[:i] + text[strings.Index(text[i:], "\n")+i:]
	}
	for _, named := range []string{
		strings.ToLower(clientName), strings.ToLower(practiceNamed), "test practice", "superbill", "insurance", "insurer",
		"receipt", "sb-0001", "engagement", "invoice", "birth", "$",
	} {
		if strings.Contains(text, named) {
			t.Fatalf("mail names %q: %q / %q", named, msg.Subject, msg.Text)
		}
	}
}

func TestWorker_TellsAClientWithALoginSomethingNewIsInHerPortal(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.queue(t)

	sent := f.mails(t)

	if len(sent) != 1 {
		t.Fatalf("sent %d messages, want 1", len(sent))
	}
	msg := sent[0]
	if msg.To != clientAddress || msg.Subject != "There's something new in your DoulaCloud account" {
		t.Fatalf("to = %q subject = %q", msg.To, msg.Subject)
	}
	link := appBaseURL + "/portal/engagements/" + f.engagementID + "/invoices"
	if !strings.Contains(msg.Text, "\n"+link+"\n") {
		t.Fatalf("text = %q, want the link %q on its own line", msg.Text, link)
	}
	requireContentFree(t, msg)
	if got := f.read(t); got.status != "sent" || got.address == nil || *got.address != clientAddress {
		t.Fatalf("row = %+v, want sent to %s", got, clientAddress)
	}
}

func TestQueue_AClientWithNoPortalAccountGetsNoNotification(t *testing.T) {
	f := newFixture(t, clientAddress)
	testdb.SeedPendingPortalInvite(t, f.db, f.clientID)

	f.queue(t)

	if n := f.rows(t); n != 0 {
		t.Fatalf("rows = %d, want 0", n)
	}
}

func TestQueue_TwoWhilePendingWriteOne(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.queue(t)
	f.queue(t)

	if n := f.rows(t); n != 1 {
		t.Fatalf("rows = %d, want 1", n)
	}
}

func TestWorker_SkipsWhatIsNoLongerTrue(t *testing.T) {
	cases := map[string]string{
		"the Superbill was voided": `UPDATE superbills SET status = 'voided', voided_at = now(), voided_by = issued_by WHERE id = $1`,
		"her login was unlinked":   `UPDATE client_portal_users SET identity_uid = NULL WHERE client_id = (SELECT client_id FROM engagements WHERE id = (SELECT engagement_id FROM superbills WHERE id = $1))`,
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			f := newFixture(t, clientAddress)
			f.acceptedClient(t)
			f.queue(t)
			if _, err := f.db.Admin.ExecContext(t.Context(), change, f.superbillID); err != nil {
				t.Fatalf("change: %v", err)
			}

			if sent := f.mails(t); len(sent) != 0 {
				t.Fatalf("sent %d messages, want 0", len(sent))
			}
			if got := f.read(t); got.status != "skipped" || got.skip == nil || *got.skip != "already_resolved" {
				t.Fatalf("row = %+v, want skipped as already_resolved", got)
			}
		})
	}
}

func TestWorker_DeadLettersAClientWithNoAddress(t *testing.T) {
	f := newFixture(t, "")
	f.acceptedClient(t)
	f.queue(t)

	if sent := f.mails(t); len(sent) != 0 {
		t.Fatalf("sent %d messages, want 0", len(sent))
	}
	if got := f.read(t); got.status != "dead_lettered" || got.reason == nil || *got.reason != "own_data" {
		t.Fatalf("row = %+v, want dead-lettered as own_data", got)
	}
}

func TestWorker_RetriesAMailThatFailedToSend(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.queue(t)

	f.run(t, &mail.FakeSender{Err: errors.New("mailgun is down")})

	if got := f.read(t); got.status != "pending" {
		t.Fatalf("status = %q, want pending for a retry", got.status)
	}
}

// jscpd:ignore-end
