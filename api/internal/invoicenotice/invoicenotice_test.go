package invoicenotice_test

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/invoicenotice"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/reminder"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

// jscpd:ignore-start -- the fixture, the worker-door drive and the cases are superbillnotice's, over this package's own worker and table

const (
	workerSecret  = "worker-secret-test"
	appBaseURL    = "https://app.example.test"
	clientName    = "Amara"
	practiceNamed = "Sunrise Doula Care"
	clientAddress = "amara@example.com"

	statusDeadLettered = "dead_lettered"

	reminderSubject = "A reminder about your invoice"
)

type fixture struct {
	db           *testdb.DB
	practiceID   string
	staffID      string
	clientID     string
	engagementID string
	invoiceID    string
	paymentID    string
}

func newFixture(t *testing.T, email string) fixture {
	t.Helper()
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, practiceNamed)
	staffID := testdb.SeedStaffAtPractice(t, db, practiceID, "uid-owner", []string{"owner"}, "employee")
	clientID, engagementID := testdb.SeedNamedEngagement(t, db, practiceID, clientName, email)
	contractID := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at) VALUES ($1, 'signed', '', 187500, now(), now()) RETURNING id`,
		engagementID)
	invoiceID := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, reference, due_at, billing_mode)
		 VALUES ($1, $2, 'open', 187500, 'INV-0001', now() + interval '30 days', 'stripe') RETURNING id`, practiceID, contractID)
	paymentID := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO payments (invoice_id, stripe_payment_reference, amount_cents, paid_at, kind)
		 VALUES ($1, 'pi_test_1', 187500, now(), 'stripe') RETURNING id`, invoiceID)
	return fixture{db: db, practiceID: practiceID, staffID: staffID, clientID: clientID, engagementID: engagementID, invoiceID: invoiceID, paymentID: paymentID}
}

func (f fixture) queueRaised(t *testing.T) {
	t.Helper()
	tx := f.db.BeginAdmin(t)
	if err := invoicenotice.QueueRaised(t.Context(), tx, f.practiceID, f.invoiceID, f.staffID); err != nil {
		_ = tx.Rollback()
		t.Fatalf("queue raised: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
}

func (f fixture) queueReceipt(t *testing.T) {
	t.Helper()
	tx := f.db.BeginAdmin(t)
	if err := invoicenotice.QueuePaymentReceived(t.Context(), tx, f.practiceID, f.invoiceID, f.paymentID); err != nil {
		_ = tx.Rollback()
		t.Fatalf("queue receipt: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
}

func (f fixture) run(t *testing.T, sender mail.Sender) {
	t.Helper()
	now := time.Now()
	worker := invoicenotice.NewWorker(outbox.Mailer{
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
	return testdb.Scalar[int](t, f.db.Admin, `SELECT count(*) FROM invoice_notice_outbox WHERE invoice_id = $1`, f.invoiceID)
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
		   FROM invoice_notice_outbox WHERE invoice_id = $1 AND kind = 'raised'`, f.invoiceID,
	).Scan(&r.status, &r.address, &r.reason, &r.skip); err != nil {
		t.Fatalf("read outbox: %v", err)
	}
	return r
}

func (f fixture) sentEntries(t *testing.T) []string {
	t.Helper()
	rows, err := f.db.Admin.QueryContext(t.Context(),
		`SELECT diff::text || ' / ' || actor_kind::text FROM activity
		  WHERE subject_id = $1 AND action = 'invoice_notice_sent' ORDER BY created_at`, f.engagementID)
	if err != nil {
		t.Fatalf("read activity: %v", err)
	}
	defer func() { _ = rows.Close() }()
	var out []string
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			t.Fatalf("scan activity: %v", err)
		}
		out = append(out, s)
	}
	return out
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
		strings.ToLower(clientName), strings.ToLower(practiceNamed), "test practice", "inv-0001", "1875", "1,875", "$", "pi_test", "birth",
	} {
		if strings.Contains(text, named) {
			t.Fatalf("mail names %q: %q / %q", named, msg.Subject, msg.Text)
		}
	}
	if links := strings.Count(msg.Text, appBaseURL); links != 1 {
		t.Fatalf("mail carries %d links, want 1: %q", links, msg.Text)
	}
}

func TestWorker_TellsAClientShesGotANewInvoiceAndRecordsIt(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.queueRaised(t)

	sent := f.mails(t)

	if len(sent) != 1 {
		t.Fatalf("sent %d messages, want 1", len(sent))
	}
	msg := sent[0]
	if msg.To != clientAddress || msg.Subject != "You have a new invoice" {
		t.Fatalf("to = %q subject = %q", msg.To, msg.Subject)
	}
	link := appBaseURL + "/portal/engagements/" + f.engagementID + "/invoices/" + f.invoiceID
	if !strings.Contains(msg.Text, "\n"+link+"\n") {
		t.Fatalf("text = %q, want the link %q on its own line", msg.Text, link)
	}
	requireContentFree(t, msg)
	if got := f.read(t); got.status != "sent" || got.address == nil || *got.address != clientAddress {
		t.Fatalf("row = %+v, want sent to %s", got, clientAddress)
	}
	entries := f.sentEntries(t)
	if len(entries) != 1 || !strings.Contains(entries[0], `"notice": "raised"`) || !strings.HasSuffix(entries[0], "system") {
		t.Fatalf("activity = %v, want one system entry naming the raised notice", entries)
	}
}

// queueSchedule raises n more Invoices on f's Contract and queues one notice
// for them, as PostPaymentScheduleHandler does.
func (f fixture) queueSchedule(t *testing.T, n int) []string {
	t.Helper()
	ids := make([]string, 0, n)
	for i := range n {
		ids = append(ids, testdb.Scalar[string](t, f.db.Admin,
			`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, reference, due_at, billing_mode)
			 SELECT practice_id, contract_id, 'open', 100, 'INV-1' || $2::text, due_at, billing_mode FROM invoices WHERE id = $1 RETURNING id`,
			f.invoiceID, strconv.Itoa(i)))
	}
	tx := f.db.BeginAdmin(t)
	if err := invoicenotice.QueueScheduleRaised(t.Context(), tx, f.practiceID, ids, f.staffID); err != nil {
		_ = tx.Rollback()
		t.Fatalf("queue schedule: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
	return ids
}

func (f fixture) void(t *testing.T, invoiceIDs ...string) {
	t.Helper()
	for _, id := range invoiceIDs {
		if _, err := f.db.Admin.ExecContext(t.Context(), `UPDATE invoices SET status = 'void' WHERE id = $1`, id); err != nil {
			t.Fatalf("void: %v", err)
		}
	}
}

func (f fixture) toldAbout(t *testing.T, invoiceID string) int {
	t.Helper()
	return testdb.Scalar[int](t, f.db.Admin,
		`SELECT count(*) FROM activity WHERE action = 'invoice_notice_sent' AND diff->>'notice' = 'raised' AND diff->>'invoiceId' = $1`, invoiceID)
}

func TestWorker_SendsOneMailForAPaymentScheduleAboutTheInvoicesStillOpen(t *testing.T) {
	cases := []struct {
		name    string
		voided  []int
		subject string
	}{
		{"none voided", nil, "You have new invoices"},
		{"the first voided", []int{0}, "You have new invoices"},
		{"all but one voided", []int{0, 2}, "You have a new invoice"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := newFixture(t, clientAddress)
			f.acceptedClient(t)
			ids := f.queueSchedule(t, 3)
			for _, i := range tc.voided {
				f.void(t, ids[i])
			}

			sent := f.mails(t)

			if len(sent) != 1 || sent[0].To != clientAddress || sent[0].Subject != tc.subject {
				t.Fatalf("sent = %+v, want one %q", sent, tc.subject)
			}
			if link := appBaseURL + "/portal/engagements/" + f.engagementID + "/invoices"; !strings.Contains(sent[0].Text, "\n"+link+"\n") {
				t.Fatalf("text = %q, want the link %q on its own line", sent[0].Text, link)
			}
			requireContentFree(t, sent[0])
			for i, id := range ids {
				want := 1
				if slices.Contains(tc.voided, i) {
					want = 0
				}
				if got := f.toldAbout(t, id); got != want {
					t.Fatalf("entries for Invoice %d = %d, want %d", i+1, got, want)
				}
			}
			if again := f.mails(t); len(again) != 0 {
				t.Fatalf("a second run sent %d messages, want 0", len(again))
			}
		})
	}
}

func TestWorker_DropsAScheduleMailWithNoInvoiceLeftOpen(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.void(t, f.queueSchedule(t, 2)...)

	if sent := f.mails(t); len(sent) != 0 {
		t.Fatalf("sent %d messages, want 0", len(sent))
	}
	if got := testdb.Scalar[string](t, f.db.Admin, `SELECT status::text || ' ' || skip_reason::text FROM invoice_notice_outbox`); got != "skipped already_resolved" {
		t.Fatalf("row = %q, want skipped as already_resolved", got)
	}
	if entries := f.sentEntries(t); len(entries) != 0 {
		t.Fatalf("activity = %v, want none for a mail never sent", entries)
	}
}

func TestWorker_TellsAClientHerPaymentWasReceived(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.queueReceipt(t)

	sent := f.mails(t)

	if len(sent) != 1 {
		t.Fatalf("sent %d messages, want 1", len(sent))
	}
	msg := sent[0]
	if msg.To != clientAddress || msg.Subject != "Your payment was received" {
		t.Fatalf("to = %q subject = %q", msg.To, msg.Subject)
	}
	if !strings.Contains(msg.Text, "\n"+appBaseURL+"/portal/engagements/"+f.engagementID+"/invoices/"+f.invoiceID+"\n") {
		t.Fatalf("text = %q, want the Invoice link on its own line", msg.Text)
	}
	requireContentFree(t, msg)
	if entries := f.sentEntries(t); len(entries) != 1 || !strings.Contains(entries[0], `"notice": "payment_received"`) {
		t.Fatalf("activity = %v, want one entry naming the payment_received notice", entries)
	}
}

func TestWorker_AReceiptGoesWhateverBecameOfTheInvoice(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.queueReceipt(t)
	if _, err := f.db.Admin.ExecContext(t.Context(), `UPDATE invoices SET status = 'void' WHERE id = $1`, f.invoiceID); err != nil {
		t.Fatalf("void: %v", err)
	}

	if sent := f.mails(t); len(sent) != 1 {
		t.Fatalf("sent %d messages, want the receipt", len(sent))
	}
}

func TestWorker_DeadLettersAClientWithNoWayIntoThePortal(t *testing.T) {
	cases := map[string]func(t *testing.T, f fixture){
		"an invitation not yet accepted": func(t *testing.T, f fixture) { testdb.SeedPendingPortalInvite(t, f.db, f.clientID) },
		"no invitation at all":           func(*testing.T, fixture) {},
	}
	for name, setup := range cases {
		t.Run(name, func(t *testing.T) {
			f := newFixture(t, clientAddress)
			setup(t, f)
			f.queueRaised(t)

			if n := f.rows(t); n != 1 {
				t.Fatalf("rows = %d, want the notice queued for every Client", n)
			}
			if sent := f.mails(t); len(sent) != 0 {
				t.Fatalf("sent %d messages, want 0", len(sent))
			}
			if got := f.read(t); got.status != statusDeadLettered || got.reason == nil || *got.reason != "own_data" {
				t.Fatalf("row = %+v, want dead-lettered as own_data", got)
			}
			if entries := f.sentEntries(t); len(entries) != 0 {
				t.Fatalf("activity = %v, want none for a mail never sent", entries)
			}
		})
	}
}

func TestQueue_TwoWhilePendingWriteOnePerKind(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.queueRaised(t)
	f.queueRaised(t)
	f.queueReceipt(t)
	f.queueReceipt(t)

	if n := f.rows(t); n != 2 {
		t.Fatalf("rows = %d, want 2 (one of each kind)", n)
	}
}

func TestQueue_ARaiseNamesTheStaffMemberWhoCausedIt(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.queueRaised(t)

	if got := testdb.Scalar[string](t, f.db.Admin,
		`SELECT triggered_by_staff_id::text FROM invoice_notice_outbox WHERE invoice_id = $1`, f.invoiceID); got != f.staffID {
		t.Fatalf("triggered_by_staff_id = %q, want %q", got, f.staffID)
	}
}

func TestWorker_SkipsWhatIsNoLongerTrue(t *testing.T) {
	cases := map[string]string{
		"the Invoice was paid by hand": `UPDATE invoices SET status = 'paid', paid_at = now() WHERE id = $1`,
		"the Invoice was voided":       `UPDATE invoices SET status = 'void' WHERE id = $1`,
	}
	for name, change := range cases {
		t.Run(name, func(t *testing.T) {
			f := newFixture(t, clientAddress)
			f.acceptedClient(t)
			f.queueRaised(t)
			if _, err := f.db.Admin.ExecContext(t.Context(), change, f.invoiceID); err != nil {
				t.Fatalf("change: %v", err)
			}

			if sent := f.mails(t); len(sent) != 0 {
				t.Fatalf("sent %d messages, want 0", len(sent))
			}
			if got := f.read(t); got.status != "skipped" || got.skip == nil || *got.skip != "already_resolved" {
				t.Fatalf("row = %+v, want skipped as already_resolved", got)
			}
			if entries := f.sentEntries(t); len(entries) != 0 {
				t.Fatalf("activity = %v, want none for a mail never sent", entries)
			}
		})
	}
}

func TestWorker_DeadLettersAClientWithNoAddress(t *testing.T) {
	f := newFixture(t, "")
	f.acceptedClient(t)
	f.queueRaised(t)

	if sent := f.mails(t); len(sent) != 0 {
		t.Fatalf("sent %d messages, want 0", len(sent))
	}
	if got := f.read(t); got.status != statusDeadLettered || got.reason == nil || *got.reason != "own_data" {
		t.Fatalf("row = %+v, want dead-lettered as own_data", got)
	}
}

func TestWorker_RetriesAMailThatFailedToSendAndRecordsNothing(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.queueRaised(t)

	f.run(t, &mail.FakeSender{Err: errors.New("mailgun is down")})

	if got := f.read(t); got.status != "pending" {
		t.Fatalf("status = %q, want pending for a retry", got.status)
	}
	if entries := f.sentEntries(t); len(entries) != 0 {
		t.Fatalf("activity = %v, want none before the mail goes out", entries)
	}
}

func TestWorker_ASuppressedAddressIsNotMailedAndNotRetried(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.queueRaised(t)

	f.run(t, &mail.FakeSender{Err: mail.ErrSuppressed})

	if got := f.read(t); got.status != statusDeadLettered {
		t.Fatalf("row = %+v, want dead-lettered on the spot", got)
	}
	if entries := f.sentEntries(t); len(entries) != 0 {
		t.Fatalf("activity = %v, want none for a mail never sent", entries)
	}
}

// TestInvoicesNotificationWorkerDoor_OpensOnlyForTheWorker holds the policy
// 00209 added: the Invoice is visible to the worker's door and to its own
// Practice, and to nobody else.
func TestInvoicesNotificationWorkerDoor_OpensOnlyForTheWorker(t *testing.T) {
	f := newFixture(t, clientAddress)
	otherPractice := testdb.SeedPractice(t, f.db, "Another Practice")
	cases := []struct {
		name    string
		session testdb.SessionVar
		want    int
	}{
		{"no session variable", testdb.SessionVar{Name: "app.unrelated", Value: "x"}, 0},
		{"the worker door", testdb.SessionVar{Name: "app.notification_worker_trusted", Value: "true"}, 1},
		{"the door closed", testdb.SessionVar{Name: "app.notification_worker_trusted", Value: "false"}, 0},
		{"another Practice", testdb.SessionVar{Name: "app.current_practice_id", Value: otherPractice}, 0},
		{"its own Practice", testdb.SessionVar{Name: "app.current_practice_id", Value: f.practiceID}, 1},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			tx := f.db.BeginAs(t, tc.session)
			defer func() { _ = tx.Rollback() }()
			if got := testdb.Scalar[int](t, tx, `SELECT count(*) FROM invoices WHERE id = $1`, f.invoiceID); got != tc.want {
				t.Fatalf("invoices visible = %d, want %d", got, tc.want)
			}
		})
	}
}

// jscpd:ignore-end

func (f fixture) queueReminder(t *testing.T) {
	t.Helper()
	tx := f.db.BeginAdmin(t)
	if err := invoicenotice.QueueReminder(t.Context(), tx, f.practiceID, f.invoiceID, f.staffID); err != nil {
		_ = tx.Rollback()
		t.Fatalf("queue reminder: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
}

// #3299: the same words before and after the due day, never that it is late.
// The Staff member who asked for it is already on Activity, so the send adds
// nothing there.
func TestWorker_RemindsAClientOfAnInvoiceToPay(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.queueReminder(t)

	sent := f.mails(t)

	if len(sent) != 1 || sent[0].To != clientAddress || sent[0].Subject != reminderSubject {
		t.Fatalf("sent = %+v, want one reminder", sent)
	}
	link := appBaseURL + "/portal/engagements/" + f.engagementID + "/invoices/" + f.invoiceID
	if want := "Hello,\n\nThis is a reminder that you have an invoice to pay.\n\n" + link + "\n\nIf you've already paid, you can ignore this email.\n"; sent[0].Text != want {
		t.Fatalf("text = %q, want %q", sent[0].Text, want)
	}
	requireContentFree(t, sent[0])
	if entries := f.sentEntries(t); len(entries) != 0 {
		t.Fatalf("activity = %v, want none beside the reminder's own", entries)
	}
}

func TestWorker_DropsAReminderWithNothingLeftToPay(t *testing.T) {
	for name, change := range map[string]string{
		"voided":                    `UPDATE invoices SET status = 'void' WHERE id = $1`,
		"a bank payment on its way": `UPDATE invoices SET payment_processing_since = now() WHERE id = $1`,
	} {
		t.Run(name, func(t *testing.T) {
			f := newFixture(t, clientAddress)
			f.acceptedClient(t)
			f.queueReminder(t)
			if _, err := f.db.Admin.ExecContext(t.Context(), change, f.invoiceID); err != nil {
				t.Fatalf("change the Invoice: %v", err)
			}

			if sent := f.mails(t); len(sent) != 0 {
				t.Fatalf("sent %d messages, want 0", len(sent))
			}
		})
	}
}

// setReminder turns on a reminder for each of invoiceIDs and queues their one
// mail, as package invoicereminder does on its day.
func (f fixture) setReminder(t *testing.T, invoiceIDs ...string) (outboxID string) {
	t.Helper()
	tx := f.db.BeginAdmin(t)
	outboxID, err := invoicenotice.QueueSetReminder(t.Context(), tx, f.practiceID, invoiceIDs)
	if err != nil {
		t.Fatalf("queue set reminder: %v", err)
	}
	for _, id := range invoiceIDs {
		if _, err := tx.ExecContext(t.Context(),
			`INSERT INTO invoice_reminders (invoice_id, timing, practice_id, is_on, set_by_staff_id, set_at, handled_at, outbox_id)
			 VALUES ($1, 'before', $2, true, $3, now(), now(), NULLIF($4, '')::uuid)`, id, f.practiceID, f.staffID, outboxID); err != nil {
			t.Fatalf("set reminder: %v", err)
		}
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
	return outboxID
}

func (f fixture) anotherInvoice(t *testing.T) string {
	t.Helper()
	return testdb.Scalar[string](t, f.db.Admin,
		`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, reference, due_at, billing_mode)
		 SELECT practice_id, contract_id, 'open', 100, 'INV-0002', due_at, billing_mode FROM invoices WHERE id = $1 RETURNING id::text`, f.invoiceID)
}

// #3299: nobody pressed anything for a reminder set with an Invoice, so the
// send is its Activity entry.
func TestWorker_SendsASetReminderAndRecordsIt(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.setReminder(t, f.invoiceID)

	sent := f.mails(t)

	if len(sent) != 1 || sent[0].Subject != reminderSubject || !strings.Contains(sent[0].Text, "/invoices/"+f.invoiceID+"\n") {
		t.Fatalf("sent = %+v, want one reminder linking to the Invoice", sent)
	}
	entries := f.sentEntries(t)
	if len(entries) != 1 || !strings.Contains(entries[0], `"notice": "reminder"`) || !strings.HasSuffix(entries[0], "/ system") {
		t.Fatalf("activity = %v, want one reminder by the system", entries)
	}
}

func TestWorker_RemindsOfSeveralInvoicesInOneMail(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	f.setReminder(t, f.invoiceID, f.anotherInvoice(t))

	sent := f.mails(t)

	if len(sent) != 1 || sent[0].Subject != "A reminder about your invoices" ||
		!strings.Contains(sent[0].Text, "This is a reminder that you have invoices to pay.\n\n"+appBaseURL+"/portal/engagements/"+f.engagementID+"/invoices\n") {
		t.Fatalf("sent = %+v, want one reminder about both, linking to the list", sent)
	}
	requireContentFree(t, sent[0])
	if entries := f.sentEntries(t); len(entries) != 2 {
		t.Fatalf("activity = %v, want one entry for each Invoice", entries)
	}
}

func TestWorker_ASetReminderTurnedOffWhileItWaited(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.acceptedClient(t)
	second := f.anotherInvoice(t)
	f.setReminder(t, f.invoiceID, second)
	turnOff := func(invoiceID string) {
		if _, err := f.db.Admin.ExecContext(t.Context(), `UPDATE invoice_reminders SET is_on = false WHERE invoice_id = $1`, invoiceID); err != nil {
			t.Fatal(err)
		}
	}
	turnOff(second)

	if sent := f.mails(t); len(sent) != 1 || sent[0].Subject != reminderSubject {
		t.Fatalf("sent = %+v, want one about the Invoice still on", sent)
	}

	g := newFixture(t, clientAddress)
	g.acceptedClient(t)
	g.setReminder(t, g.invoiceID)
	f = g
	turnOff(g.invoiceID)
	if sent := g.mails(t); len(sent) != 0 {
		t.Fatalf("sent %d messages, want none once it is off", len(sent))
	}
}

func TestQueueSetReminder_WritesNothingWhileOneIsWaiting(t *testing.T) {
	f := newFixture(t, clientAddress)
	f.queueReminder(t)

	if id := f.setReminder(t, f.invoiceID); id != "" || f.rows(t) != 1 {
		t.Fatalf("id = %q with %d rows, want no second mail", id, f.rows(t))
	}
}

func TestAskedToPaySince(t *testing.T) {
	f := newFixture(t, clientAddress)
	asked := func(since time.Time) reminder.Withheld {
		tx := f.db.BeginAs(t, testdb.NotificationWorker())
		defer func() { _ = tx.Rollback() }()
		if err := invoicenotice.LockClient(t.Context(), tx, f.clientID); err != nil {
			t.Fatal(err)
		}
		out, err := invoicenotice.AskedToPaySince(t.Context(), tx, []string{f.clientID}, since)
		if err != nil {
			t.Fatal(err)
		}
		return out[f.clientID]
	}
	hourAgo := time.Now().Add(-time.Hour)
	f.queueReceipt(t)
	if got := asked(hourAgo); got != "" {
		t.Fatalf("after a receipt = %q, want nothing", got)
	}
	f.queueRaised(t)
	if got := asked(hourAgo); got != reminder.EmailedToday {
		t.Fatalf("after a new Invoice = %q, want emailed", got)
	}
	f.queueReminder(t)
	if got := asked(hourAgo); got != reminder.RemindedToday {
		t.Fatalf("after a reminder = %q, want reminded", got)
	}
	if got := asked(time.Now().Add(time.Hour)); got != "" {
		t.Fatalf("since later = %q, want nothing", got)
	}
}
