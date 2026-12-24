package message_test

import (
	"encoding/json/v2"
	"errors"
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// pushNotificationPayload mirrors message.pushPayload's JSON shape (that
// type is unexported, so tests in this external package redeclare the
// wire shape to decode against) -- the AC this proves is "a body-free
// payload: no sender name, no message text", so only these two fields
// should ever appear.
type pushNotificationPayload struct {
	EngagementID string `json:"engagementId"`
	PracticeID   string `json:"practiceId,omitempty"`
}

func postMessage(t *testing.T, session, url, text string) {
	t.Helper()
	body, _ := json.Marshal(message.CreateRequest{Body: text})
	resp := authedPost(t, session, url, body)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusCreated)
}

type staffSender struct {
	db         *testdb.DB
	staff      fixture.StaffRecord
	engagement fixture.EngagementRecord
	pusher     *push.FakePusher
	send       func(text string)
}

func newStaffSender(t *testing.T, clientOpts ...fixture.ClientOption) staffSender {
	t.Helper()
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	clientOpts = append(clientOpts, fixture.ClientName("Client"), fixture.ClientEmail("client@example.com"))
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(clientOpts...))
	pusher := push.NewFakePusher()
	srv, session := newServerWithPusher(t, db, staff, pusher)
	t.Cleanup(srv.Close)
	url := srv.URL + "/api/practices/" + p.ID + "/engagements/" + engagement.ID + "/messages"
	send := func(text string) {
		t.Helper()
		postMessage(t, session, url, text)
	}
	return staffSender{db: db, staff: staff, engagement: engagement, pusher: pusher, send: send}
}

// TestCreateHandler_NotifiesClientPushSubscription proves #61's core AC:
// a Staff-authored Message triggers exactly one Pusher.Send call, to the
// Client's registered subscription, with a body-free payload (just the
// Engagement id -- no sender name, no message text, no practiceId, since
// the Client-portal route needs only the Engagement id).
func TestCreateHandler_NotifiesClientPushSubscription(t *testing.T) {
	s := newStaffSender(t)
	testdb.SeedPushSubscription(t, s.db, "client", s.engagement.Client.ID, "https://push.example.com/client-recipient")

	s.send("Hi, checking in.")

	want := []string{`https://push.example.com/client-recipient {"engagementId":"` + s.engagement.ID + `"}`}
	if got := s.pusher.Log(); !slices.Equal(got, want) {
		t.Fatalf("pushes = %v, want %v (no practiceId, no kind, no content)", got, want)
	}
}

// TestClientCreateHandler_NotifiesStaffPushSubscriptions proves the
// mirror direction: a Client-authored Message notifies every Staff
// member on the Engagement, with the Practice id included (the
// Staff-side thread route is Practice-scoped, unlike
// the Client-portal one).
func TestClientCreateHandler_NotifiesStaffPushSubscriptions(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staffA := fixture.Staff(t, db, p, fixture.StaffName("Staff A"))
	staffB := fixture.Staff(t, db, p, fixture.StaffName("Staff B"))
	testdb.SeedPushSubscription(t, db, "staff", staffA.ID, "https://push.example.com/staff-a")
	testdb.SeedPushSubscription(t, db, "staff", staffB.ID, "https://push.example.com/staff-b")
	engagement := fixture.Engagement(t, db, p, fixture.WithDoula(staffA), fixture.WithDoula(staffB), fixture.NewClient(fixture.WithPortalLogin(), fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	pusher := push.NewFakePusher()
	srv, session := newPortalServerWithPusher(t, db, engagement.Client, pusher)
	defer srv.Close()

	postMessage(t, session, srv.URL+"/api/portal/engagements/"+engagement.ID+"/messages", "Question about my visit.")

	calls := pusher.Calls()
	if len(calls) != 2 {
		t.Fatalf("Pusher.Send call count = %d, want 2: %+v", len(calls), calls)
	}
	notified := map[string]bool{}
	for _, c := range calls {
		notified[c.Subscription.Endpoint] = true
		var payload pushNotificationPayload
		if err := json.Unmarshal(c.Payload, &payload); err != nil {
			t.Fatalf("decode push payload: %v", err)
		}
		if payload.EngagementID != engagement.ID || payload.PracticeID != p.ID {
			t.Fatalf("push payload = %+v, want engagement %q at practice %q", payload, engagement.ID, p.ID)
		}
	}
	if !notified["https://push.example.com/staff-a"] || !notified["https://push.example.com/staff-b"] {
		t.Fatalf("notified endpoints = %v, want both Staff A and Staff B", notified)
	}
}

// TestCreateHandler_NoSubscriptionsMeansNoPushCalls proves a Message can
// still be created when the recipient has never registered a push
// subscription -- push delivery is best-effort, not a precondition.
func TestCreateHandler_NoSubscriptionsMeansNoPushCalls(t *testing.T) {
	s := newStaffSender(t)

	s.send("no subscribers yet")
	if calls := s.pusher.Calls(); len(calls) != 0 {
		t.Fatalf("Pusher.Send call count = %d, want 0: %+v", len(calls), calls)
	}
}

// TestCreateHandler_PushFailureDoesNotBlockMessageCreation proves push
// delivery failure (e.g. the recipient's subscription expired at the push
// service) is non-fatal: the Message row is already written to tx by the
// time Pusher.Send runs, so a push failure is logged, not surfaced as a
// 500.
func TestCreateHandler_PushFailureDoesNotBlockMessageCreation(t *testing.T) {
	s := newStaffSender(t)
	testdb.SeedPushSubscription(t, s.db, "client", s.engagement.Client.ID, "https://push.example.com/gone")

	s.pusher.Err = errors.New("simulated push service failure")
	s.send("still gets created")
	if calls := s.pusher.Calls(); len(calls) != 1 {
		t.Fatalf("Pusher.Send call count = %d, want 1 (still attempted): %+v", len(calls), calls)
	}
}

// TestCreateHandler_MutedEngagementReceivesNoClientPush proves #303's own
// AC: once a Client has durably muted push for this Engagement, a new
// Staff-authored Message produces no push delivery attempt against her
// registered subscription -- checked at the send path itself, not only as
// UI state.
func TestCreateHandler_MutedEngagementReceivesNoClientPush(t *testing.T) {
	s := newStaffSender(t, fixture.WithPortalLogin())
	testdb.SeedPushSubscription(t, s.db, "client", s.engagement.Client.ID, "https://push.example.com/muted-client")
	seedMutedPushPreference(t, s.db, s.engagement.Client.PortalUID, s.engagement.ID)

	s.send("should not push")
	if calls := s.pusher.Calls(); len(calls) != 0 {
		t.Fatalf("Pusher.Send call count = %d, want 0 (muted): %+v", len(calls), calls)
	}
}

// TestCreateHandler_DoesNotNotifyStaffSubscriptionsForClientRecipient
// proves push_subscriptions_for_message_recipient's population filter: a
// Staff-authored Message must notify only the Client's subscription, even
// though a Staff member at the same Practice also has one registered.
func TestCreateHandler_DoesNotNotifyStaffSubscriptionsForClientRecipient(t *testing.T) {
	s := newStaffSender(t)
	testdb.SeedPushSubscription(t, s.db, "staff", s.staff.ID, "https://push.example.com/staff-own")
	testdb.SeedPushSubscription(t, s.db, "client", s.engagement.Client.ID, "https://push.example.com/client-only")

	s.send("checking population filter")

	calls := s.pusher.Calls()
	if len(calls) != 1 || calls[0].Subscription.Endpoint != "https://push.example.com/client-only" {
		t.Fatalf("Pusher.Send calls = %+v, want exactly one call to the Client's subscription", calls)
	}
}
