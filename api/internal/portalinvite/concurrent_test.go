package portalinvite_test

import (
	"encoding/json/v2"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// TestInviteHandler_TwoFirstInvitesAtOnce proves the second of two first
// invitations is the re-invitation it would have been a moment later. It
// holds the Client's row, which an invitation needs only after its own row
// is written, so the second meets the first one uncommitted.
func TestInviteHandler_TwoFirstInvitesAtOnce(t *testing.T) {
	s := newInviteScene(t, invitedClient("Two Invites", "two-invites@example.com"))
	colleague := reqtest.Session(fixture.Session(t, s.DB, s.Colleague()))
	s.DB.OptOutOfOneConnectionPool("the two invitations overlap on purpose, each on its own connection")
	// jscpd:ignore-start -- the holding transaction each concurrency test opens over the row its own acts meet on
	held, err := s.DB.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatalf("begin the holding transaction: %v", err)
	}
	defer func() { _ = held.Rollback() }()
	// jscpd:ignore-end
	if _, err := held.ExecContext(t.Context(), `SELECT 1 FROM clients WHERE id = $1 FOR UPDATE`, s.Engagement.Client.ID); err != nil {
		t.Fatalf("hold the Client: %v", err)
	}

	type answer struct {
		status int
		body   []byte
	}
	answers := []chan answer{make(chan answer, 1), make(chan answer, 1)}
	for i, as := range []reqtest.Option{s.SignedIn, colleague} {
		go func() {
			defer close(answers[i])
			resp := reqtest.Do(t, http.MethodPost, s.PracticeURL(invitePath(s.Engagement.ID)), as)
			defer func() { _ = resp.Body.Close() }()
			answers[i] <- answer{resp.StatusCode, reqtest.ReadBody(t, resp)}
		}()
		awaitLockWaiters(t, s.DB, i+1)
	}
	if err := held.Rollback(); err != nil {
		t.Fatalf("let the Client go: %v", err)
	}

	var out [2]portalinvite.InviteResponse
	for i, want := range []int{http.StatusCreated, http.StatusOK} {
		got := <-answers[i]
		if got.status != want {
			t.Fatalf("invitation %d = %d %s, want %d", i+1, got.status, got.body, want)
		}
		if err := json.Unmarshal(got.body, &out[i]); err != nil {
			t.Fatalf("decode invitation %d: %v", i+1, err)
		}
	}
	if out[0].ClientPortalUserID != out[1].ClientPortalUserID {
		t.Fatalf("invitations = %+v, want one row", out)
	}
	if token := testdb.Scalar[string](t, s.DB.Admin, `SELECT invite_token::text FROM client_portal_users WHERE client_id = $1`, s.Engagement.Client.ID); token != out[1].InviteToken {
		t.Fatalf("stored token = %q, want the second invitation's %q", token, out[1].InviteToken)
	}
	if n := testdb.Scalar[int](t, s.DB.Admin, `SELECT count(*) FROM portal_invite_outbox WHERE client_portal_user_id = $1`, out[0].ClientPortalUserID); n != 1 {
		t.Fatalf("queued mails = %d, want 1", n)
	}
}

// jscpd:ignore-start -- the same lock probe the Offer race test makes; a _test.go helper cannot be imported across packages
func awaitLockWaiters(t *testing.T, db *testdb.DB, want int) {
	t.Helper()
	waiting := 0
	for deadline := time.Now().Add(time.Minute); time.Now().Before(deadline); time.Sleep(5 * time.Millisecond) {
		if waiting = testdb.Scalar[int](t, db.Admin,
			`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`); waiting == want {
			return
		}
	}
	t.Fatalf("requests waiting on a lock = %d, want %d", waiting, want)
}

// jscpd:ignore-end
