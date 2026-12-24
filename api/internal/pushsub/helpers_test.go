package pushsub_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/pushsub"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	staffOwner  = "staff"
	clientOwner = "client"
)

// env is what a test in this package starts from: a Practice, an employee
// Doula at the screen, and this package's whole surface mounted through
// pushsub.Mount, the same call main.go makes. A test that is about a Client
// builds it with fixture.WithClient(fixture.WithPortalLogin()).
type env struct {
	*fixture.Scene
}

func newEnv(t *testing.T, opts ...fixture.SceneOption) *env {
	t.Helper()
	return &env{Scene: fixture.NewScene(t, pushsub.Mount, opts...)}
}

func newClientEnv(t *testing.T) *env {
	t.Helper()
	return newEnv(t, fixture.WithClient(fixture.WithPortalLogin()), fixture.Attached())
}

// subscriptions is one of the two places a device registers: the Staff
// route under a Practice, or the Client route under an Engagement.
type subscriptions struct {
	name    string
	url     string
	as      reqtest.Option
	ownerID string
}

func (e *env) staffSubscriptions() subscriptions {
	return subscriptions{name: staffOwner, url: e.PracticeURL("/push-subscriptions"), as: e.SignedIn, ownerID: e.Staff.ID}
}

func (e *env) clientSubscriptions() subscriptions {
	return subscriptions{
		name:    clientOwner,
		url:     e.URL("/api/portal/engagements/" + e.Engagement.ID + "/push-subscriptions"),
		as:      e.AsClient,
		ownerID: e.Engagement.Client.ID,
	}
}

// anotherStaffSubscriptions is a second Staff member at the Practice.
func (e *env) anotherStaffSubscriptions() subscriptions {
	other := e.Colleague(fixture.Doula())
	return subscriptions{name: staffOwner, url: e.PracticeURL("/push-subscriptions"), as: e.As(other), ownerID: other.ID}
}

// anotherClientSubscriptions is a second Client with a portal login.
func (e *env) anotherClientSubscriptions() subscriptions {
	other := e.AnotherEngagement(fixture.NewClient(fixture.WithPortalLogin()))
	return subscriptions{
		name:    clientOwner,
		url:     e.URL("/api/portal/engagements/" + other.ID + "/push-subscriptions"),
		as:      e.As(other.Client),
		ownerID: other.Client.ID,
	}
}

// browsers is every pairing of who had the browser and who has it now: the
// table the takeover tests range over, so each of Staff after Client,
// Client after Staff, Staff after Staff and Client after Client is named.
func (e *env) browsers() []struct {
	name        string
	before, now subscriptions
} {
	staff, client := e.staffSubscriptions(), e.clientSubscriptions()
	return []struct {
		name        string
		before, now subscriptions
	}{
		{"staff after client", client, staff},
		{"client after staff", staff, client},
		{"staff after staff", staff, e.anotherStaffSubscriptions()},
		{"client after client", client, e.anotherClientSubscriptions()},
	}
}

// bothSubscriptions is the table every test that holds for both populations
// ranges over.
func (e *env) bothSubscriptions() []subscriptions {
	return []subscriptions{e.staffSubscriptions(), e.clientSubscriptions()}
}

func (s subscriptions) register(t *testing.T, endpoint string) {
	t.Helper()
	reqtest.ExpectStatus(t, http.MethodPost, s.url, http.StatusNoContent, s.as, reqtest.JSON(subscribeRequest(endpoint)))
}

func (s subscriptions) registerKeyed(t *testing.T, endpoint, p256dh, auth string, want int) {
	t.Helper()
	req := subscribeRequest(endpoint)
	req.Keys.P256dh, req.Keys.Auth = p256dh, auth
	reqtest.ExpectStatus(t, http.MethodPost, s.url, want, s.as, reqtest.JSON(req))
}

func (s subscriptions) unregister(t *testing.T, endpoint string, want int) {
	t.Helper()
	reqtest.ExpectStatus(t, http.MethodPost, s.url+"/unregister", want, s.as, reqtest.JSON(pushsub.UnsubscribeRequest{Endpoint: endpoint}))
}

func subscribeRequest(endpoint string) pushsub.SubscribeRequest {
	req := pushsub.SubscribeRequest{Endpoint: endpoint}
	req.Keys.P256dh = "p256dh-key"
	req.Keys.Auth = "auth-key"
	return req
}

// ownerOf is who endpoint's row names, and the keys it holds, read on the
// Admin connection.
func ownerOf(t *testing.T, db *testdb.DB, endpoint string) (ownerType, ownerID, p256dh, auth string) {
	t.Helper()
	err := db.Admin.QueryRowContext(t.Context(),
		`SELECT owner_type::text, owner_id::text, p256dh_key, auth_key FROM push_subscriptions WHERE endpoint = $1`, endpoint,
	).Scan(&ownerType, &ownerID, &p256dh, &auth)
	if err != nil {
		t.Fatalf("read push_subscriptions for %q: %v", endpoint, err)
	}
	return ownerType, ownerID, p256dh, auth
}

// notifiedAt reports whether a message notification to recipientType on the
// Scene's Engagement is addressed to endpoint, through the function the
// notifier calls.
func notifiedAt(t *testing.T, e *env, recipientType, endpoint string) bool {
	t.Helper()
	endpoints := testdb.Column[string](t, e.DB.Admin,
		`SELECT endpoint FROM push_subscriptions_for_message_recipient($1, $2::actor_type)`, e.Engagement.ID, recipientType)
	return slices.Contains(endpoints, endpoint)
}

// countSubscriptions counts push_subscriptions rows for endpoint, via the
// superuser Admin connection (bypassing RLS -- used only to assert on
// ground truth, not to observe RLS in effect).
func countSubscriptions(t *testing.T, db *testdb.DB, endpoint string) int {
	t.Helper()
	var count int
	if err := db.Admin.QueryRowContext(t.Context(), `SELECT count(*) FROM push_subscriptions WHERE endpoint = $1`, endpoint).Scan(&count); err != nil {
		t.Fatalf("count push_subscriptions for %q: %v", endpoint, err)
	}
	return count
}
