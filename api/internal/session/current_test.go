package session_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/portalaccount"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/session"
	"doula-cloud/api/internal/testdb"
)

const currentPath = "/api/session"

func TestCurrentHandler_NobodyIsA200(t *testing.T) {
	cases := []struct {
		name  string
		token func(t *testing.T, db *testdb.DB) string
	}{
		{"no cookie", func(*testing.T, *testdb.DB) string { return "" }},
		{"a session that was never issued", func(*testing.T, *testdb.DB) string { return "never-issued" }},
		{"an expired session", func(t *testing.T, db *testdb.DB) string {
			return authntest.SeedSessionAt(t, db.App, "uid-expired", time.Now().Add(-authn.SessionLifetime-time.Minute))
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			srv, db := newServer(t, authntest.Verifier{})
			defer srv.Close()

			resp := reqtest.Get(t, srv.URL+currentPath, reqtest.Session(tc.token(t, db)))
			defer resp.Body.Close()

			reqtest.RequireStatus(t, resp, http.StatusOK)
			body := reqtest.Decode[map[string]any](t, resp)
			if len(body) != 1 || body["signedInAs"] != string(session.SignedInAsNobody) {
				t.Fatalf("body = %v, want signedInAs nobody and nothing else", body)
			}
			if c := sessionCookie(resp); c != nil {
				t.Fatalf("Set-Cookie = %v, want none", c)
			}
		})
	}
}

// currentAs signs uid in and reads who is signed in.
func currentAs(t *testing.T, url string, db *testdb.DB, uid string) session.CurrentResponse {
	t.Helper()
	token := authntest.SeedSession(t, db.App, uid)
	return reqtest.Expect[session.CurrentResponse](t, http.MethodGet, url+currentPath, http.StatusOK, reqtest.Session(token))
}

func TestCurrentHandler_StaffSession(t *testing.T) {
	const uid = "uid-current-staff"
	srv, db := newServer(t, authntest.Verifier{})
	defer srv.Close()
	practiceID, staffID := testdb.SeedStaffAtNewPractice(t, db, uid, []string{"owner"}, "employee")
	token := authntest.SeedSessionWithSecondFactor(t, db.App, uid, true)

	body := reqtest.Expect[session.CurrentResponse](t, http.MethodGet, srv.URL+currentPath, http.StatusOK, reqtest.Session(token))

	if body.SignedInAs != session.SignedInAsStaff || body.Client != nil {
		t.Fatalf("body = %+v, want a Staff session and no Client", body)
	}
	if body.Staff == nil || body.Staff.StaffID != staffID || !body.Staff.SecondFactor {
		t.Fatalf("staff = %+v, want %s with this session's second factor", body.Staff, staffID)
	}
	if len(body.Staff.Memberships) != 1 || body.Staff.Memberships[0].PracticeID != practiceID {
		t.Fatalf("memberships = %+v, want one at %s", body.Staff.Memberships, practiceID)
	}
}

func TestCurrentHandler_ClientSession(t *testing.T) {
	const uid = portalaccount.Prefix + "current-client"
	srv, db := newServer(t, authntest.Verifier{})
	defer srv.Close()
	practiceID := testdb.SeedPractice(t, db, "Practice A")
	clientID, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Her Own", "own@example.com", "active")
	testdb.SeedPortalUser(t, db, uid, clientID)
	testdb.SeedEngagementInStatus(t, db, practiceID, "Someone Else", "else@example.com", "active")

	body := currentAs(t, srv.URL, db, uid)

	if body.SignedInAs != session.SignedInAsClient || body.Staff != nil {
		t.Fatalf("body = %+v, want a Client session and no Staff", body)
	}
	if body.Client == nil || len(body.Client.Engagements) != 1 || body.Client.Engagements[0].EngagementID != engagementID {
		t.Fatalf("client = %+v, want only her own Engagement %s", body.Client, engagementID)
	}
}

// A live session that matches no record still says whose kind it is: the
// app sends such a Staff identity to /no-practice, not to sign in again.
func TestCurrentHandler_LiveSessionWithNoRecord(t *testing.T) {
	cases := map[string]session.SignedInAs{
		"uid-with-no-staff-row":                session.SignedInAsStaff,
		portalaccount.Prefix + "no-client-row": session.SignedInAsClient,
	}
	for uid, want := range cases {
		t.Run(string(want), func(t *testing.T) {
			srv, db := newServer(t, authntest.Verifier{})
			defer srv.Close()

			body := currentAs(t, srv.URL, db, uid)

			if body.SignedInAs != want || body.Staff != nil || body.Client != nil {
				t.Fatalf("body = %+v, want signedInAs %s alone", body, want)
			}
		})
	}
}

func TestCurrentHandler_RenewsPastHalfLife(t *testing.T) {
	const uid = "uid-current-renew"
	srv, db := newServer(t, authntest.Verifier{})
	defer srv.Close()
	token := authntest.SeedSessionAt(t, db.App, uid, time.Now().Add(-7*time.Hour))

	resp := reqtest.Get(t, srv.URL+currentPath, reqtest.Session(token))
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusOK)
	c := sessionCookie(resp)
	if c == nil || c.Value != token || c.MaxAge != int(session.Lifetime.Seconds()) {
		t.Fatalf("cookie = %+v, want the same session renewed for %v", c, session.Lifetime)
	}
}

// A database that cannot be asked must not read as "nobody".
func TestCurrentHandler_LookupFailureIs500(t *testing.T) {
	srv, db := newServer(t, authntest.Verifier{})
	defer srv.Close()
	token := authntest.SeedSession(t, db.App, "uid-lookup-failure")
	if _, err := db.Admin.ExecContext(t.Context(), `DROP TABLE sessions`); err != nil {
		t.Fatalf("drop sessions: %v", err)
	}

	reqtest.ExpectStatus(t, http.MethodGet, srv.URL+currentPath, http.StatusInternalServerError, reqtest.Session(token))
}
