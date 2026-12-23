package portalinvite_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/testdb"
)

func seedSupportInvite(t *testing.T, db *testdb.DB) (outboxID, token string) {
	t.Helper()
	_, engagementID := testdb.SeedEngagement(t, db, testdb.SeedPractice(t, db, "Support Invite Practice"))
	id, token := testdb.SeedSupportInvite(t, db, engagementID, "Alex", "alex@example.com")
	return testdb.Scalar[string](t, db.Admin, `INSERT INTO portal_invite_outbox (support_person_id) VALUES ($1) RETURNING id`, id), token
}

func TestWorker_SendsASupportPersonsInvitation(t *testing.T) {
	db := testdb.New(t)
	outboxID, token := seedSupportInvite(t, db)
	sender := &mail.FakeSender{}
	runWorker(t, db, newTestWorker(sender))
	sent := sender.Sent()
	if len(sent) != 1 || sent[0].To != "alex@example.com" || !strings.Contains(sent[0].Text, testAppBaseURL+"/portal/accept-support-invite#token="+token) {
		t.Fatalf("sent %+v", sent)
	}
	if status := outboxRowState(t, db, outboxID); status != testOutboxStatusSent {
		t.Errorf("status = %q", status)
	}
}

func TestWorker_SendsNothingOnceTheSupportPersonIsIn(t *testing.T) {
	db := testdb.New(t)
	seedSupportInvite(t, db)
	testdb.SeedPortalAccount(t, db, "pa_support", "alex@example.com")
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE support_people SET state = 'accepted', identity_uid = 'pa_support', invite_token = NULL, invite_token_expires_at = NULL, accepted_at = now()`); err != nil {
		t.Fatalf("accept: %v", err)
	}
	sender := &mail.FakeSender{}
	runWorker(t, db, newTestWorker(sender))
	if sent := sender.Sent(); len(sent) != 0 {
		t.Errorf("sent %+v, want nothing", sent)
	}
}

func TestPostBounceWebhookHandler_MarksASupportPersonsInvitation(t *testing.T) {
	const key = "support-bounce"
	e := newBounceEnv(t, key)
	outboxID, _ := seedSupportInvite(t, e.DB)
	if _, err := e.DB.Admin.ExecContext(t.Context(), `UPDATE portal_invite_outbox SET status = 'sent', sent_at = now()`); err != nil {
		t.Fatalf("mark sent: %v", err)
	}
	e.deliver(signedMailgunPayload(t, key, "failed", "permanent", "alex@example.com", "evt-support"), http.StatusOK)
	if status := outboxRowState(t, e.DB, outboxID); status != "bounced" {
		t.Errorf("status = %q, want bounced", status)
	}
}

func TestStopSupportInvite_StopsOnlyTheOneNamed(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Support Stop Practice")
	clientID, engagementID := testdb.SeedEngagement(t, db, practiceID)
	id, _ := testdb.SeedSupportInvite(t, db, engagementID, "Alex", "alex@example.com")
	other, _ := seedSupportInvite(t, db)

	tx := db.BeginAs(t, testdb.Client(clientID))
	for range 2 {
		if err := portalinvite.QueueSupportInvite(t.Context(), tx, id); err != nil {
			t.Fatalf("queue: %v", err)
		}
	}
	if n := testdb.Scalar[int](t, tx, `SELECT count(*) FROM portal_invite_outbox WHERE support_person_id = $1`, id); n != 1 {
		t.Errorf("%d mails queued, want one", n)
	}
	if err := portalinvite.StopSupportInvite(t.Context(), tx, engagementID, portalinvite.RevokedByClient); err != nil {
		t.Fatalf("stop: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit: %v", err)
	}
	if got := testdb.Scalar[string](t, db.Admin, `SELECT status || '/' || last_error FROM portal_invite_outbox WHERE support_person_id = $1`, id); got != "dead_lettered/"+string(portalinvite.RevokedByClient) {
		t.Errorf("stopped = %q", got)
	}

	tx = db.BeginAs(t, testdb.Practice(practiceID))
	defer func() { _ = tx.Rollback() }()
	if err := portalinvite.QueueSupportInvite(t.Context(), tx, id); err != nil {
		t.Fatalf("queue: %v", err)
	}
	if err := portalinvite.StopSupportInvites(t.Context(), tx, clientID, portalinvite.RevokedClientErased); err != nil {
		t.Fatalf("stop all: %v", err)
	}
	if n := testdb.Scalar[int](t, tx, `SELECT count(*) FROM portal_invite_outbox WHERE status = 'pending' AND id <> $1`, other); n != 0 {
		t.Errorf("%d mails still waiting for this Client", n)
	}
	if status := outboxRowState(t, db, other); status != testOutboxStatusPending {
		t.Errorf("another Client's mail is %s", status)
	}
}
