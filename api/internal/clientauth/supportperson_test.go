package clientauth_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// TestHandler_RefusesASupportPersonItWasNotWrittenFor is the second half of
// the default: opening a route's door is not enough, its handler has to say
// it answers a Support Person too (ADR-0083).
func TestHandler_RefusesASupportPersonItWasNotWrittenFor(t *testing.T) {
	db := testdb.New(t)
	client, support := testdb.PortalUID("client"), testdb.PortalUID("support")
	_, engagementID := seedClientWithEngagement(t, db, client)
	testdb.SeedPortalAccount(t, db, support, "support@example.com")
	testdb.SeedSupportPerson(t, db, engagementID, support, "Alex", true)

	shared := newSharedServer(t, db)
	path := "/portal/engagements/" + engagementID + "/ping"
	as := func(uid string) reqtest.Option { return reqtest.Session(authntest.SeedSession(t, db.App, uid)) }
	reqtest.ExpectStatus(t, http.MethodGet, shared.URL+path, http.StatusOK, as(client))
	reqtest.ExpectStatus(t, http.MethodGet, shared.URL+path, http.StatusForbidden, as(support))

	stranger := testdb.PortalUID("stranger")
	testdb.SeedPortalAccount(t, db, stranger, "stranger@example.com")
	if got := reqtest.Expect[apierr.APIError](t, http.MethodGet, shared.URL+path, http.StatusForbidden, as(stranger)); got.Message != "Engagement not linked to this client" {
		t.Errorf("a stranger is told %q", got.Message)
	}

	closed, session := newServer(t, db, support)
	defer closed.Close()
	reqtest.ExpectStatus(t, http.MethodGet, closed.URL+path, http.StatusForbidden, reqtest.Session(session))
}

// TestHandler_RefusesASupportPersonAtAClosedPractice proves the lock on a
// Practice being deleted holds for them as it does for the Client.
func TestHandler_RefusesASupportPersonAtAClosedPractice(t *testing.T) {
	db := testdb.New(t)
	engagementID, support, _ := seedSharedCare(t, db, true)
	staffID := testdb.SeedStaff(t, db, "support-closer")
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE practices SET deletion_requested_at = now(), deletion_requested_by = $1, deletion_finalize_at = now() + interval '30 days'`, staffID); err != nil {
		t.Fatalf("close the Practice: %v", err)
	}
	reqtest.ExpectStatus(t, http.MethodGet, newSharedServer(t, db).URL+"/portal/engagements/"+engagementID+"/ping", http.StatusForbidden,
		reqtest.Session(authntest.SeedSession(t, db.App, support)))
}

// TestOpenToSupportPerson_MessagesAsksTheClientsYesEveryTime holds the second
// Reach to what is stored now, not to what it was at sign-in.
func TestOpenToSupportPerson_MessagesAsksTheClientsYesEveryTime(t *testing.T) {
	db := testdb.New(t)
	engagementID, support, id := seedSharedCare(t, db, true)

	mux := http.NewServeMux()
	mux.Handle("/portal/engagements/{engagementId}/thread", clientauth.SharedHandlerOf(
		func(w apierr.Reply[clientauth.SupportPerson], _ *http.Request, c clientauth.Call) {
			w.JSON(http.StatusOK, *c.Support)
		},
	).Through(clientauth.OpenToSupportPerson(db.App, clientauth.ReachMessages)))
	srv := httptest.NewServer(mux)
	defer srv.Close()
	url := srv.URL + "/portal/engagements/" + engagementID + "/thread"
	session := reqtest.Session(authntest.SeedSession(t, db.App, support))

	if got := reqtest.Expect[clientauth.SupportPerson](t, http.MethodGet, url, http.StatusOK, session); got != (clientauth.SupportPerson{ID: id, Name: "Alex", SeesMessages: true}) {
		t.Errorf("Call.Support = %+v", got)
	}
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE support_people SET sees_messages = false`); err != nil {
		t.Fatalf("take Messages back: %v", err)
	}
	if got := reqtest.Expect[apierr.APIError](t, http.MethodGet, url, http.StatusForbidden, session); got.Message != clientauth.MsgMessagesNotShown {
		t.Errorf("message = %q", got.Message)
	}
}

// TestSessionHandler_NamesWhoseCareASupportPersonReaches proves a login that
// is nobody's Client signs in, and is told whose care each piece is.
func TestSessionHandler_NamesWhoseCareASupportPersonReaches(t *testing.T) {
	db := testdb.New(t)
	engagementID, support, _ := seedSharedCare(t, db, false)
	srv, session := newSessionServer(t, db, support)
	defer srv.Close()

	resp := getSession(t, srv, session)
	defer resp.Body.Close()
	got := reqtest.DecodeStatus[clientauth.SessionResponse](t, resp, http.StatusOK)
	if len(got.Engagements) != 1 || got.Engagements[0].EngagementID != engagementID || got.Engagements[0].CareOf != "Test Client" || got.SignInAddress != "support@example.com" {
		t.Fatalf("session = %+v", got)
	}
}
