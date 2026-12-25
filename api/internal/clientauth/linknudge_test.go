package clientauth_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

// TestLinkRequests_NudgeTheMail proves a Client's sign-in link and the link
// that confirms a new address each nudge their outbox once. A sign-in link
// for an address with no account nudges too, so its time tells a caller
// nothing.
func TestLinkRequests_NudgeTheMail(t *testing.T) {
	cases := []struct {
		name, path, body string
		want             tasknudge.OutboxType
	}{
		{"a sign-in link", "/api/portal/magic-link/request", `{"email":"` + oldSignInAddress + `"}`, tasknudge.PortalMagicLink},
		{"a sign-in link for an unknown address", "/api/portal/magic-link/request", `{"email":"nobody@example.com"}`, tasknudge.PortalMagicLink},
		{"a new sign-in address", "/api/portal/sign-in-address/request", `{"email":"` + newSignInAddress + `"}`, tasknudge.PortalAddressChange},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			db := testdb.New(t)
			_, _, session := seedSignedInClient(t, db, oldSignInAddress)
			enq := &tasknudge.FakeEnqueuer{}
			srv := newNudgingServer(db, enq)
			defer srv.Close()

			reqtest.ExpectStatus(t, http.MethodPost, srv.URL+tc.path, http.StatusAccepted, reqtest.Session(session), reqtest.RawJSON([]byte(tc.body)))

			if got := enq.Calls(); !slices.Equal(got, []tasknudge.OutboxType{tc.want}) {
				t.Errorf("nudges = %v, want one %s", got, tc.want)
			}
		})
	}
}
