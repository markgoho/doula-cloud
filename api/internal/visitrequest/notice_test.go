package visitrequest_test

import (
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visitrequest"
)

const (
	workerSecret = "worker-secret-test"
	appBaseURL   = "https://app.example.test"
)

func mailer(sender mail.Sender) outbox.Mailer {
	return outbox.Mailer{
		Sender: sender, Now: time.Now, AppBaseURL: appBaseURL,
		From: "DoulaCloud <notifications@mg.example.test>", ReplyTo: "noreply@mg.example.test",
	}
}

func (e *env) drain(worker outbox.Processor) {
	e.T.Helper()
	srv := httptest.NewServer(outbox.ProcessHandler(e.DB.App, worker, internalauth.FromSecret(workerSecret), outbox.NotificationDoor))
	e.T.Cleanup(srv.Close)
	req, err := http.NewRequestWithContext(e.T.Context(), http.MethodPost, srv.URL, nil)
	if err != nil {
		e.T.Fatalf("build request: %v", err)
	}
	req.Header.Set("X-Internal-Secret", workerSecret)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		e.T.Fatalf("drain: %v", err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		e.T.Fatalf("drain status = %d", resp.StatusCode)
	}
}

var mailLink = regexp.MustCompile(regexp.QuoteMeta(appBaseURL) + `\S*`)

func requireContentFree(t *testing.T, msg mail.Message) {
	t.Helper()
	text := strings.ToLower(msg.Subject + strings.ReplaceAll(msg.Text, appBaseURL, ""))
	for _, named := range []string{"jordan", string(morning), string(evening), "birth", "baby", "december", "mornings"} {
		if strings.Contains(text, named) {
			t.Fatalf("mail names %q: %q / %q", named, msg.Subject, msg.Text)
		}
	}
	// The link's id can hold any digits.
	if said := msg.Subject + mailLink.ReplaceAllString(msg.Text, ""); strings.Contains(said, "2026") {
		t.Fatalf("mail carries the day: %q / %q", msg.Subject, msg.Text)
	}
	if links := strings.Count(msg.Text, appBaseURL); links != 1 {
		t.Fatalf("mail carries %d links, want 1: %q", links, msg.Text)
	}
}

func TestStaffNotice_TellsTheDoulaARequestIsWaitingAndNamesNothingOfIt(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	e.ask(visitrequest.Input{Days: []string{today}, TimesOfDay: []visitrequest.TimeOfDay{morning}, Note: "After the baby"})
	sender := &mail.FakeSender{}

	e.drain(staffnotice.NewWorker(mailer(sender)))

	sent := sender.Sent()
	if len(sent) != 1 || sent[0].Subject != "A client asked for a visit on DoulaCloud" {
		t.Fatalf("sent = %+v", sent)
	}
	requireContentFree(t, sent[0])
	if !strings.Contains(sent[0].Text, appBaseURL+"/") {
		t.Fatalf("mail carries no link: %q", sent[0].Text)
	}
}

func TestStaffNotice_SaysNothingOnceTheRequestIsNoLongerWaiting(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	asked := e.ask(oneDay())
	reqtestAnswer(e, asked.ID)
	sender := &mail.FakeSender{}

	e.drain(staffnotice.NewWorker(mailer(sender)))

	if sent := sender.Sent(); len(sent) != 0 {
		t.Fatalf("sent %d mails about a request already answered", len(sent))
	}
}

func reqtestAnswer(e *env, requestID string) {
	e.T.Helper()
	e.addVisit(requestID)
}

func TestClientNotice_TellsHerAVisitWasAddedAndNamesNothingOfIt(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	testdb.SeedPortalUser(t, e.DB, "uid-jordan-notice", e.Engagement.Client.ID)
	asked := e.ask(visitrequest.Input{Days: []string{today}, Note: mornings})
	reqtestAnswer(e, asked.ID)
	sender := &mail.FakeSender{}

	e.drain(visitrequest.NewWorker(mailer(sender)))

	sent := sender.Sent()
	if len(sent) != 1 || sent[0].To != e.Engagement.Client.Email || sent[0].Subject != oneAdded {
		t.Fatalf("sent = %+v", sent)
	}
	requireContentFree(t, sent[0])
	if !strings.Contains(sent[0].Text, appBaseURL+"/portal/engagements/"+e.Engagement.ID) {
		t.Fatalf("mail does not link to her care: %q", sent[0].Text)
	}
	var address string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT sent_to_address FROM visit_request_notice_outbox WHERE request_id = $1 AND status = 'sent'`, asked.ID).Scan(&address); err != nil || address != e.Engagement.Client.Email {
		t.Fatalf("outbox row says %q (%v), want the address it reached", address, err)
	}
}

func TestClientNotice_ADeadLetterIsKeptWhenSheHasNoWayInOrNoAddress(t *testing.T) {
	cases := []struct {
		name   string
		remove string
	}{
		{"no way into the portal", `DELETE FROM client_portal_users WHERE client_id = $1`},
		{"no address on file", `UPDATE clients SET email = NULL WHERE id = $1`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, fixture.Attached())
			asked := e.ask(oneDay())
			e.Exec(tc.remove, e.Engagement.Client.ID)
			reqtestAnswer(e, asked.ID)
			sender := &mail.FakeSender{}

			e.drain(visitrequest.NewWorker(mailer(sender)))

			if len(sender.Sent()) != 0 {
				t.Fatal("sent mail to a Client it could not reach")
			}
			var reason string
			if err := e.DB.Admin.QueryRowContext(t.Context(),
				`SELECT dead_letter_reason::text FROM visit_request_notice_outbox WHERE request_id = $1 AND status = 'dead_lettered'`, asked.ID).Scan(&reason); err != nil {
				t.Fatalf("read dead letter: %v", err)
			}
		})
	}
}
