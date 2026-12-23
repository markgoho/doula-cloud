package client_test

import (
	"database/sql"
	"net/http"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/portal"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

const (
	firstName   = "Maya"
	firstEmail  = "maya@example.com"
	secondName  = "Nadia"
	secondEmail = "nadia@example.com"
)

// newLockEnv is an Owner and one active birth whose Client signs in to the
// portal, with the routes the whole attack crosses.
const testLiveBirth = "live_birth"

func newLockEnv(t *testing.T) *env {
	t.Helper()
	mount := fixture.Routes(func(g *staffauth.GatedRouter, ir *idempotency.Router) {
		client.Mount(g, ir)
		engagement.Mount(g, ir)
	})
	return &env{fixture.NewScene(t, mount, signedInAs(fixture.Owner()),
		fixture.AlsoMounting(func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
			portal.Mount(g, ir, app, objectstore.NewMemoryStore())
			portalinvite.Mount(g, ir, app, &tasknudge.FakeEnqueuer{})
		}),
		fixture.WithEngagement(fixture.Status("active"), fixture.DueDate("2027-03-01"),
			fixture.NewClient(fixture.ClientName(firstName), fixture.ClientEmail(firstEmail), fixture.WithPortalLogin())),
	)}
}

func (e *env) engagementRoute(tail string) string {
	return e.PracticeURL("/engagements/" + e.Engagement.ID + tail)
}

// portalReads is what the Client's session gets when it reads the Engagement.
func (e *env) portalReads(session reqtest.Option, want int) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodGet, e.URL("/api/portal/engagements/"+e.Engagement.ID), want, session)
}

func (e *env) edit(req client.EditRequest) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.clientURL(e.Engagement.Client.ID, ""), http.StatusOK, e.SignedIn, reqtest.JSON(req))
}

func (e *env) editRefusedForPortalAccess(req client.EditRequest) {
	e.T.Helper()
	got := reqtest.Expect[apierr.APIError](e.T, http.MethodPut, e.clientURL(e.Engagement.Client.ID, ""), http.StatusConflict, e.SignedIn, reqtest.JSON(req))
	if got.Code != apierr.CodePortalAccessWouldEnd {
		e.T.Fatalf("code = %q, want %s", got.Code, apierr.CodePortalAccessWouldEnd)
	}
}

func renamed(given, email string) client.EditRequest {
	return client.EditRequest{GivenName: given, Email: email}
}

func confirmed(req client.EditRequest) client.EditRequest {
	req.EndPortalAccess = true
	return req
}

func (e *env) accessEndedEntries() int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE subject_id = $1 AND action = $2 AND actor_staff_id = $3 AND diff ->> 'reason' = 'name_and_email_changed'`,
		e.Engagement.ID, activity.ActionPortalAccessEnded, e.Staff.ID)
}

// TestOneCreditCannotServeASecondBirth drives #4318's sequence through the
// handlers: complete, reopen, clear, move the due date, rename.
func TestOneCreditCannotServeASecondBirth(t *testing.T) {
	e := newLockEnv(t)
	first := e.AsClient
	e.portalReads(first, http.StatusOK)

	put := func(tail string, body map[string]any, want int) {
		t.Helper()
		reqtest.ExpectStatus(t, http.MethodPut, e.engagementRoute(tail), want, e.SignedIn, reqtest.JSON(body))
	}
	move := func(body map[string]any, want int) {
		t.Helper()
		reqtest.ExpectStatus(t, http.MethodPatch, e.engagementRoute("/status"), want, e.SignedIn, reqtest.JSON(body))
	}
	put("/birth-outcome", map[string]any{"birthOutcome": testLiveBirth, "pregnancyEndedOn": "2027-03-02"}, http.StatusOK)
	move(map[string]any{"status": "completed", "endingReason": "care_complete"}, http.StatusOK)
	move(map[string]any{"status": stateActive}, http.StatusOK)
	put("/birth-outcome", map[string]any{"birthOutcome": nil, "correction": true}, http.StatusConflict)
	put("/due-date", map[string]any{"dueDate": "2028-01-01"}, http.StatusConflict)

	e.edit(renamed(secondName, firstEmail))
	e.editRefusedForPortalAccess(renamed(secondName, secondEmail))
	e.portalReads(first, http.StatusOK)

	e.edit(confirmed(renamed(secondName, secondEmail)))
	e.portalReads(first, http.StatusUnauthorized)
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT (SELECT count(*) FROM sessions WHERE identity_uid = $1) + (SELECT count(*) FROM portal_accounts WHERE identifier = $1)`, e.Engagement.Client.PortalUID); n != 0 {
		t.Error("the first Client's session or login outlived the change")
	}
	if n := e.accessEndedEntries(); n != 1 {
		t.Errorf("%d entries say who ended the access, want 1", n)
	}

	invited := reqtest.Expect[portalinvite.InviteResponse](t, http.MethodPost, e.engagementRoute("/portal-invite"), http.StatusCreated, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPost, e.URL("/api/portal/accept-invite"), http.StatusOK,
		reqtest.JSON(portalinvite.AcceptInviteRequest{InviteToken: invited.InviteToken}))
	e.portalReads(first, http.StatusUnauthorized)
}

// TestPortalAccessStandsWhenOnlyOneOfNameAndEmailChanges covers each half on
// its own, a change undone before the other is made, and a capital fixed.
func TestPortalAccessStandsWhenOnlyOneOfNameAndEmailChanges(t *testing.T) {
	e := newLockEnv(t)
	e.edit(renamed(secondName, firstEmail))
	e.edit(renamed("maya", secondEmail))
	e.portalReads(e.AsClient, http.StatusOK)
	if n := e.accessEndedEntries(); n != 0 {
		t.Errorf("%d access-ended entries, want none", n)
	}
	e.editRefusedForPortalAccess(renamed(secondName, secondEmail))
}

// TestPortalAccessEndingLeavesAnotherPracticesAccessAndEndsTheSharingPersons
// proves the login survives while it reaches another Practice, and that the
// person the Client let in goes with the Client.
func TestPortalAccessEndingLeavesAnotherPracticesAccessAndEndsTheSharingPersons(t *testing.T) {
	e := newLockEnv(t)
	record := e.Engagement
	elsewhere := testdb.SeedPractice(t, e.DB, "Another Practice")
	otherClient := testdb.SeedNamedClient(t, e.DB, elsewhere, firstName, firstEmail)
	e.Exec(`INSERT INTO client_portal_users (client_id, state, identity_uid) VALUES ($1, 'accepted', $2)`, otherClient, record.Client.PortalUID)
	person := fixture.SupportPerson(t, e.DB, record, "Alex Rivera", true)
	invitedID, _ := testdb.SeedSupportInvite(t, e.DB, seedEngagementForClient(t, e.DB, record.Client.ID, e.Practice.ID, "active", "postpartum"), "Robin", "robin@example.com")
	e.Exec(`INSERT INTO portal_invite_outbox (support_person_id) VALUES ($1)`, invitedID)
	theirs := e.As(person)

	e.edit(confirmed(renamed(secondName, "")))

	e.portalReads(theirs, http.StatusUnauthorized)
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM support_people WHERE state = 'removed' AND removed_by = 'substitution'`); n != 2 {
		t.Errorf("%d sharing people removed, want both", n)
	}
	if status := testdb.Scalar[string](t, e.DB.Admin, `SELECT status::text FROM portal_invite_outbox WHERE support_person_id = $1`, invitedID); status != "dead_lettered" {
		t.Errorf("the waiting invitation is %s, want it stopped", status)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM portal_accounts WHERE identifier = $1`, record.Client.PortalUID); n != 1 {
		t.Error("the login another Practice still uses was deleted")
	}
}

// TestMergeAsksBeforeEndingPortalAccess is the same rule reached by combining
// two records: a login whose name and email are not the kept record's ends.
func TestMergeAsksBeforeEndingPortalAccess(t *testing.T) {
	e := newLockEnv(t)
	survivor := e.AnotherEngagement(fixture.NewClient(fixture.ClientName(secondName), fixture.ClientEmail(secondEmail), fixture.WithPortalLogin()))
	e.Exec(`UPDATE clients SET created_at = '2026-01-01' WHERE id = $1`, survivor.Client.ID)
	absorbed := e.Engagement.Client
	req := client.MergeRequest{GivenName: firstName, Email: firstEmail, OtherClientID: survivor.Client.ID}

	refused := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.clientURL(absorbed.ID, "/merge"), http.StatusConflict, e.SignedIn, reqtest.JSON(req))
	if refused.Code != apierr.CodePortalAccessWouldEnd {
		t.Fatalf("code = %q, want %s", refused.Code, apierr.CodePortalAccessWouldEnd)
	}
	e.portalReads(e.AsClient, http.StatusOK)

	req.EndPortalAccess = true
	e.mergeOK(absorbed.ID, req)

	e.portalReads(e.AsClient, http.StatusUnauthorized)
	if n := e.accessEndedEntries(); n != 1 {
		t.Errorf("%d access-ended entries on the absorbed record's work, want 1", n)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM client_portal_users WHERE identity_uid = $1`, absorbed.PortalUID); n != 0 {
		t.Error("the absorbed record's login is still linked")
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM client_portal_users WHERE identity_uid = $1`, survivor.Client.PortalUID); n != 1 {
		t.Error("the kept Client's own access ended too")
	}
}
