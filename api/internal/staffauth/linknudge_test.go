package staffauth_test

import (
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

// TestLinkRequests_NudgeTheMail proves each request that mails a link a
// person is waiting for nudges its outbox once. A reset for an address with
// no account nudges too, so its time tells a caller nothing.
func TestLinkRequests_NudgeTheMail(t *testing.T) {
	const uid = "link-nudge-uid"
	cases := []struct {
		name, method, path, body string
		want                     int
	}{
		{"a reset", http.MethodPost, "/api/staff/password-reset/request", `{"email":"old@example.com"}`, http.StatusAccepted},
		{"a reset for an unknown address", http.MethodPost, "/api/staff/password-reset/request", `{"email":"nobody@example.com"}`, http.StatusAccepted},
		{"a verification link", http.MethodPost, "/api/staff/verify-email/request", `{}`, http.StatusAccepted},
		{"an email change", http.MethodPut, "/api/staff/email", newAddress, http.StatusNoContent},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			db := testdb.New(t)
			testdb.SeedStaff(t, db, uid)
			accounts := authntest.NewFakeAccountManager()
			accounts.Seed(uid, "old@example.com", true)
			enq := &tasknudge.FakeEnqueuer{}
			srv := httptest.NewServer(nudgingMux(db, authntest.Verifier{UID: uid, AuthTime: time.Now()}, accounts, enq))
			defer srv.Close()

			reqtest.ExpectStatus(t, tc.method, srv.URL+tc.path, tc.want,
				reqtest.Session(authntest.SeedSession(t, db.App, uid)), bearerFresh, reqtest.RawJSON([]byte(tc.body)))

			if got := enq.Calls(); !slices.Equal(got, []tasknudge.OutboxType{tasknudge.StaffTokenMail}) {
				t.Errorf("nudges = %v, want one for the link", got)
			}
		})
	}
}

// TestSignup_NudgesTheVerificationLink covers the link signup itself mails.
func TestSignup_NudgesTheVerificationLink(t *testing.T) {
	db := testdb.New(t)
	enq := &tasknudge.FakeEnqueuer{}
	srv := httptest.NewServer(nudgingMux(db, authntest.Verifier{UID: "nudged-owner", Email: jamieEmail}, authntest.NewFakeAccountManager(), enq))
	defer srv.Close()

	resp := postSignup(t, srv, "tok", founder("Solo Doula Co"))
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusCreated)

	if got := enq.Calls(); !slices.Contains(got, tasknudge.StaffTokenMail) {
		t.Errorf("nudges = %v, want one for the verification link", got)
	}
}
