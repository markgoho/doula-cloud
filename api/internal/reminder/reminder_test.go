package reminder_test

import (
	"os"
	"testing"
	"time"

	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reminder"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

func TestDeliveryOf(t *testing.T) {
	for status, want := range map[string]reminder.Delivery{
		"pending": reminder.Queued, "sent": reminder.Sent, "skipped": reminder.NotDelivered, "dead_lettered": reminder.NotDelivered,
	} {
		if got := reminder.DeliveryOf(status); got != want {
			t.Errorf("DeliveryOf(%q) = %q, want %q", status, got, want)
		}
	}
}

func TestTodayReason(t *testing.T) {
	if got := reminder.TodayReason(true); got != reminder.RemindedToday {
		t.Errorf("after a reminder = %q", got)
	}
	if got := reminder.TodayReason(false); got != reminder.EmailedToday {
		t.Errorf("after another mail = %q", got)
	}
}

func setAccess(update string) func(*testing.T, *testdb.DB, string) {
	return func(t *testing.T, db *testdb.DB, clientID string) {
		t.Helper()
		testdb.SeedPendingPortalInvite(t, db, clientID)
		if _, err := db.Admin.ExecContext(t.Context(), update, clientID); err != nil {
			t.Fatalf("set access: %v", err)
		}
	}
}

func TestClientsReach(t *testing.T) {
	db := testdb.New(t)
	practice := fixture.Practice(t, db)
	survivor := fixture.Client(t, db, practice)
	now := time.Now()

	cases := []struct {
		name    string
		prepare func(t *testing.T, db *testdb.DB, clientID string)
		want    reminder.Withheld
	}{
		{"can sign in", func(t *testing.T, db *testdb.DB, id string) { t.Helper(); testdb.SeedPortalUser(t, db, "uid-in", id) }, ""},
		{"never invited", func(*testing.T, *testdb.DB, string) {}, reminder.NotInvited},
		{"signs in through another record", setAccess(`UPDATE client_portal_users SET state = 'refused', access_refused_at = now() WHERE client_id = $1`), reminder.NoAccess},
		{"unlinked", setAccess(`UPDATE client_portal_users SET state = 'unlinked', invite_token = NULL, invite_token_expires_at = NULL, unlinked_at = now() WHERE client_id = $1`), reminder.NoAccess},
		{"expired", setAccess(`UPDATE client_portal_users SET invite_token_expires_at = now() - interval '1 day' WHERE client_id = $1`), reminder.InviteLost},
		{"withdrawn", setAccess(`UPDATE client_portal_users SET state = 'revoked', invite_token = NULL, invite_token_expires_at = NULL, revoked_at = now(), revoke_reason = 'email_changed' WHERE client_id = $1`), reminder.InviteLost},
		{"bounced", func(t *testing.T, db *testdb.DB, id string) {
			t.Helper()
			testdb.SeedPendingPortalInvite(t, db, id)
			if _, err := db.Admin.ExecContext(t.Context(),
				`UPDATE portal_invite_outbox SET status = 'bounced', sent_at = now() WHERE client_portal_user_id IN (SELECT id FROM client_portal_users WHERE client_id = $1)`, id); err != nil {
				t.Fatalf("bounce invite: %v", err)
			}
		}, reminder.InviteLost},
		{"merged", func(t *testing.T, db *testdb.DB, id string) { t.Helper(); fixture.MergeClient(t, db, id, survivor.ID) }, reminder.Merged},
	}
	ids := make([]string, len(cases))
	for i, tc := range cases {
		ids[i] = fixture.Client(t, db, practice).ID
		tc.prepare(t, db, ids[i])
	}
	tx := db.BeginAdmin(t)

	got, err := reminder.ClientsReach(t.Context(), tx, ids, now, clientstanding.ActRemindInvoice.Check)
	if err != nil {
		t.Fatalf("ClientsReach: %v", err)
	}

	said := map[string]string{}
	for i, tc := range cases {
		reach := got[ids[i]]
		if reach.Withheld != tc.want || (reach.Refusal == "") != (tc.want == "") {
			t.Errorf("%s = %+v, want %q", tc.name, reach, tc.want)
		}
		if other, said := said[reach.Refusal]; said {
			t.Errorf("%s and %s are refused in the same words: %q", tc.name, other, reach.Refusal)
		}
		said[reach.Refusal] = tc.name
	}
}

// An invited Client can be reminded by a mail that carries the invitation, and
// by no other.
func TestReach_OnceJoined(t *testing.T) {
	db := testdb.New(t)
	practice := fixture.Practice(t, db)
	joined, invited, never := fixture.Client(t, db, practice).ID, fixture.Client(t, db, practice).ID, fixture.Client(t, db, practice).ID
	testdb.SeedPortalUser(t, db, "uid-joined", joined)
	testdb.SeedPendingPortalInvite(t, db, invited)

	got, err := reminder.ClientsReach(t.Context(), db.BeginAdmin(t), []string{joined, invited, never}, time.Now(), clientstanding.ActRemindInvoice.Check)
	if err != nil {
		t.Fatalf("ClientsReach: %v", err)
	}
	for id, want := range map[string]reminder.Withheld{joined: "", invited: reminder.NotJoined, never: reminder.NotInvited} {
		if reach := got[id].OnceJoined(); reach.Withheld != want || (reach.Refusal == "") != (want == "") {
			t.Errorf("OnceJoined = %+v, want %q", reach, want)
		}
	}
	if got[invited].Withheld != "" {
		t.Errorf("invited = %+v, want it reachable by a mail with the invitation", got[invited])
	}
}
