package client_test

import (
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

func (e *env) supportRow(id string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT name || '/' || state || '/' || COALESCE(removed_by::text, '-') || '/' || COALESCE(email, '-') || '/' || COALESCE(identity_uid, '-') FROM support_people WHERE id = $1`, id)
}

// TestEraseHandler_EndsAndRedactsEverySupportPerson proves an erasure ends the
// access, takes the name, the address and the login, and leaves another
// Client's Support Person alone (ADR-0083).
func TestEraseHandler_EndsAndRedactsEverySupportPerson(t *testing.T) {
	e := newEraseEnv(t)
	engagementID := e.activeEngagement()
	record := fixture.EngagementRecord{ID: engagementID}
	gone := fixture.SupportPerson(t, e.DB, record, "Earlier Person", false)
	e.Exec(`UPDATE support_people SET state = 'removed', email = NULL, identity_uid = NULL, removed_at = now(), removed_by = 'client' WHERE id = $1`, gone.ID)
	person := fixture.SupportPerson(t, e.DB, record, "Alex Rivera", true)
	invitedID, _ := testdb.SeedSupportInvite(t, e.DB, seedEngagementForClient(t, e.DB, e.ClientID, e.Practice.ID, "completed", "birth"), "Robin", "robin@example.com")
	e.Exec(`INSERT INTO portal_invite_outbox (support_person_id) VALUES ($1)`, invitedID)
	kept := fixture.SupportPerson(t, e.DB, e.AnotherEngagement(), "Somebody Else", false)
	e.As(person)

	e.erase()

	for id, want := range map[string]string{
		gone.ID:   "Erased person/removed/client/-/-",
		person.ID: "Erased person/removed/erasure/-/-",
		invitedID: "Erased person/removed/erasure/-/-",
		kept.ID:   "Somebody Else/accepted/-/" + kept.PortalUID + "@example.com/" + kept.PortalUID,
	} {
		if got := e.supportRow(id); got != want {
			t.Errorf("support person = %q, want %q", got, want)
		}
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT (SELECT count(*) FROM portal_accounts WHERE identifier = $1) + (SELECT count(*) FROM sessions WHERE identity_uid = $1)`, person.PortalUID); n != 0 {
		t.Error("the login or its session outlived the erasure")
	}
	if status := testdb.Scalar[string](t, e.DB.Admin, `SELECT status::text FROM portal_invite_outbox WHERE support_person_id = $1`, invitedID); status != "dead_lettered" {
		t.Errorf("the waiting invitation is %s, want it stopped", status)
	}
	var scope struct {
		SupportPeople int `json:"supportPeople"`
	}
	e.readErasureScope(&scope)
	if scope.SupportPeople != 3 {
		t.Errorf("erasureScope.supportPeople = %d, want 3", scope.SupportPeople)
	}
}

// TestMergeHandler_ASupportPersonMovesWithTheCare proves access follows its
// Engagement to the surviving record, and ends where its login turns out to
// be the surviving Client's own (ADR-0083).
func TestMergeHandler_ASupportPersonMovesWithTheCare(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	survivor := e.AnotherEngagement(fixture.NewClient(fixture.ClientName("Maya Torres"), fixture.WithPortalLogin()))
	absorbed := e.AnotherEngagement(fixture.NewClient(fixture.ClientName("Maya T"), fixture.NoEmail()))
	second := e.AnotherEngagement(fixture.ForClient(absorbed.Client))
	e.Exec(`UPDATE clients SET created_at = '2026-01-01' WHERE id = $1`, survivor.Client.ID)
	person := fixture.SupportPerson(t, e.DB, absorbed, "Alex Rivera", true)
	self := testdb.SeedSupportPerson(t, e.DB, second.ID, survivor.Client.PortalUID, "Maya", true)

	out := e.mergeOK(absorbed.Client.ID, client.MergeRequest{GivenName: "Maya T", OtherClientID: survivor.Client.ID})
	if out.ID != survivor.Client.ID {
		t.Fatalf("survivor = %s, want the older record", out.ID)
	}
	if got := e.supportRow(person.ID); got != "Alex Rivera/accepted/-/"+person.PortalUID+"@example.com/"+person.PortalUID {
		t.Errorf("the moved access = %q", got)
	}
	if got := e.supportRow(self); got != "Maya/removed/merge/-/-" {
		t.Errorf("the Client's access to their own care = %q", got)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE subject_id = $1 AND action = $2 AND actor_staff_id = $3 AND diff ->> 'supportPersonId' = $4`,
		second.ID, activity.ActionSupportPersonRemoved, e.Staff.ID, self); n != 1 {
		t.Errorf("%d removals on record, want one by the Staff member who merged", n)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM portal_accounts WHERE identifier = $1`, survivor.Client.PortalUID); n != 1 {
		t.Error("the surviving Client's own login went with it")
	}
}
