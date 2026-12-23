package doulapick_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/doulapick"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/testdb"
)

const (
	workerSecret = "worker-secret-test"
	appBaseURL   = "https://app.example.test"
)

// jscpd:ignore-start -- the drain every outbox package's test drives its own worker with
func (e *env) sendDue() []mail.Message {
	e.T.Helper()
	sender := &mail.FakeSender{}
	worker := doulapick.NewWorker(outbox.Mailer{
		Sender: sender, Now: time.Now, AppBaseURL: appBaseURL,
		From: "DoulaCloud <notifications@mg.example.test>", ReplyTo: "noreply@mg.example.test",
	})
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
	return sender.Sent()
}

// jscpd:ignore-end

func (e *env) noticeStatus() string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin, `SELECT status::text FROM doula_pick_notice_outbox`)
}

func TestNotice_TellsTheClientOnceAndNamesNothing(t *testing.T) {
	e := newEnv(t)
	testdb.SeedPortalUser(t, e.DB, "uid-jordan-notice", e.Engagement.Client.ID)
	e.bothShown()

	sent := e.sendDue()

	if len(sent) != 1 || sent[0].To != e.Engagement.Client.Email || sent[0].Subject != "You can pick your doula" {
		t.Fatalf("sent = %+v, want one mail to the Client", sent)
	}
	if !strings.Contains(sent[0].Text, appBaseURL+"/portal/engagements/"+e.Engagement.ID) {
		t.Fatalf("mail has no link to the care: %q", sent[0].Text)
	}
	for _, named := range []string{"Jordan", "Lena", "Imani", e.Practice.Name, "birth", "$"} {
		if strings.Contains(sent[0].Subject+sent[0].Text, named) {
			t.Fatalf("mail names %q: %q", named, sent[0].Text)
		}
	}
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT sent_to_address FROM doula_pick_notice_outbox WHERE status = 'sent'`); got != e.Engagement.Client.Email {
		t.Fatalf("sent_to_address = %q", got)
	}
}

func TestNotice_SaysNothingWhenThereIsNobodyLeftToPick(t *testing.T) {
	for name, stop := range map[string]func(e *env){
		"a loss": func(e *env) {
			e.Exec(`UPDATE engagements SET birth_outcome = 'loss', pregnancy_ended_on = current_date WHERE id = $1`, e.Engagement.ID)
		},
		"a booking": func(e *env) { e.books(e.imaniOffer) },
		"nobody left": func(e *env) {
			e.dropsOut(e.lena, e.lenaOffer)
			e.dropsOut(e.imani, e.imaniOffer)
		},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			testdb.SeedPortalUser(t, e.DB, "uid-jordan-notice", e.Engagement.Client.ID)
			e.bothShown()
			stop(e)
			if sent := e.sendDue(); len(sent) != 0 || e.noticeStatus() != "skipped" {
				t.Fatalf("sent %d, status %s, want none and skipped", len(sent), e.noticeStatus())
			}
		})
	}
}

func TestNotice_ADeadLetterIsKeptForAClientItCannotReach(t *testing.T) {
	for name, remove := range map[string]string{
		"no way into the portal": `DELETE FROM client_portal_users WHERE client_id = $1`,
		"no address on file":     `UPDATE clients SET email = NULL WHERE id = $1`,
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			testdb.SeedPortalUser(t, e.DB, "uid-jordan-notice", e.Engagement.Client.ID)
			e.bothShown()
			e.Exec(remove, e.Engagement.Client.ID)
			if sent := e.sendDue(); len(sent) != 0 || e.noticeStatus() != "dead_lettered" {
				t.Fatalf("sent %d, status %s, want none and dead_lettered", len(sent), e.noticeStatus())
			}
		})
	}
}
