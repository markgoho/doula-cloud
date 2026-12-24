package pushsub_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/pushsub"
	"doula-cloud/api/internal/reqtest"
)

func TestRegister_StoresTheDevice(t *testing.T) {
	e := newClientEnv(t)
	for _, s := range e.bothSubscriptions() {
		t.Run(s.name, func(t *testing.T) {
			endpoint := "https://push.example.com/" + s.name + "-device"
			s.register(t, endpoint)
			if got := countSubscriptions(t, e.DB, endpoint); got != 1 {
				t.Fatalf("push_subscriptions rows for endpoint = %d, want 1", got)
			}
		})
	}
}

// TestRegisterHandler_ReregisterSameEndpointUpserts proves re-registering
// the same device (same endpoint, e.g. after the browser rotated its
// keys) updates the existing row in place rather than erroring on the
// endpoint UNIQUE constraint.
func TestRegisterHandler_ReregisterSameEndpointUpserts(t *testing.T) {
	e := newEnv(t)
	s := e.staffSubscriptions()

	const endpoint = "https://push.example.com/staff-rotating-keys"
	s.register(t, endpoint)
	s.register(t, endpoint)
	if got := countSubscriptions(t, e.DB, endpoint); got != 1 {
		t.Fatalf("push_subscriptions rows for endpoint = %d, want 1 (upserted, not duplicated)", got)
	}
}

// A browser belongs to whoever registered it last (#3600): the same
// endpoint and keys, presented by a different person, move the row to her
// instead of failing on row security, and the person who had it stops
// getting notifications on it.
func TestRegister_ABrowserBelongsToWhoeverRegisteredItLast(t *testing.T) {
	e := newClientEnv(t)
	for _, b := range e.browsers() {
		t.Run(b.name, func(t *testing.T) {
			endpoint := "https://push.example.com/shared-" + b.name
			b.before.register(t, endpoint)
			b.now.register(t, endpoint)

			ownerType, ownerID, _, _ := ownerOf(t, e.DB, endpoint)
			if ownerType != b.now.name || ownerID != b.now.ownerID {
				t.Fatalf("browser belongs to %s %s, want %s %s", ownerType, ownerID, b.now.name, b.now.ownerID)
			}
			if got := countSubscriptions(t, e.DB, endpoint); got != 1 {
				t.Fatalf("push_subscriptions rows for endpoint = %d, want 1", got)
			}
			if b.before.name == clientOwner || b.now.name == clientOwner {
				if notifiedAt(t, e, b.before.name, endpoint) {
					t.Fatalf("a message notification for the %s who had the browser still reaches it", b.before.name)
				}
			}
		})
	}
}

// Presenting an endpoint without the browser's own keys takes nothing: the
// row stays with its owner, whoever asks.
func TestRegister_AnEndpointWithoutItsKeysTakesNothing(t *testing.T) {
	e := newClientEnv(t)
	for _, b := range e.browsers() {
		t.Run(b.name, func(t *testing.T) {
			endpoint := "https://push.example.com/not-yours-" + b.name
			b.before.registerKeyed(t, endpoint, "owner-p256dh", "owner-auth", http.StatusNoContent)

			b.now.registerKeyed(t, endpoint, "other-p256dh", "other-auth", http.StatusConflict)
			b.now.registerKeyed(t, endpoint, "owner-p256dh", "other-auth", http.StatusConflict)
			b.now.registerKeyed(t, endpoint, "other-p256dh", "owner-auth", http.StatusConflict)

			ownerType, ownerID, p256dh, auth := ownerOf(t, e.DB, endpoint)
			if ownerType != b.before.name || ownerID != b.before.ownerID || p256dh != "owner-p256dh" || auth != "owner-auth" {
				t.Fatalf("row = %s %s %s %s, want it untouched for %s %s", ownerType, ownerID, p256dh, auth, b.before.name, b.before.ownerID)
			}
		})
	}
}

// The same person registering again keeps the row and takes the new keys,
// as a browser that rotated its keys does.
func TestRegister_TheSamePersonAgainTakesTheNewKeys(t *testing.T) {
	e := newClientEnv(t)
	for _, s := range e.bothSubscriptions() {
		t.Run(s.name, func(t *testing.T) {
			endpoint := "https://push.example.com/rotated-" + s.name
			s.registerKeyed(t, endpoint, "old-p256dh", "old-auth", http.StatusNoContent)
			s.registerKeyed(t, endpoint, "new-p256dh", "new-auth", http.StatusNoContent)

			ownerType, ownerID, p256dh, auth := ownerOf(t, e.DB, endpoint)
			if ownerType != s.name || ownerID != s.ownerID || p256dh != "new-p256dh" || auth != "new-auth" {
				t.Fatalf("row = %s %s %s %s, want %s %s with the new keys", ownerType, ownerID, p256dh, auth, s.name, s.ownerID)
			}
		})
	}
}

// The function reads who is registering from the session, so a call with
// no one signed in, or with a caller of the other kind, cannot name an owner.
func TestUpsertPushSubscription_NeedsACallerOfItsOwnKind(t *testing.T) {
	e := newClientEnv(t)
	for _, ownerType := range []string{staffOwner, clientOwner} {
		_, err := e.DB.App.ExecContext(t.Context(),
			`SELECT upsert_push_subscription($1::actor_type, 'https://push.example.com/nobody', 'k', 'a')`, ownerType)
		if err == nil {
			t.Fatalf("a %s registration with no session succeeded, want an error", ownerType)
		}
	}
	if got := countSubscriptions(t, e.DB, "https://push.example.com/nobody"); got != 0 {
		t.Fatalf("push_subscriptions rows = %d, want 0", got)
	}
}

func TestRegister_RefusesWhatItCannotRead(t *testing.T) {
	e := newClientEnv(t)
	for _, s := range e.bothSubscriptions() {
		t.Run(s.name+" body that is not JSON", func(t *testing.T) {
			reqtest.ExpectStatus(t, http.MethodPost, s.url, http.StatusBadRequest, s.as, reqtest.RawJSON([]byte("not json")))
		})
	}
	t.Run("staff body with no fields", func(t *testing.T) {
		reqtest.ExpectStatus(t, http.MethodPost, e.staffSubscriptions().url, http.StatusBadRequest, e.SignedIn, reqtest.JSON(pushsub.SubscribeRequest{}))
	})
}

func TestUnregister_RemovesTheDevice(t *testing.T) {
	e := newClientEnv(t)
	for _, s := range e.bothSubscriptions() {
		t.Run(s.name, func(t *testing.T) {
			endpoint := "https://push.example.com/" + s.name + "-leaving"
			s.register(t, endpoint)
			s.unregister(t, endpoint, http.StatusNoContent)
			if got := countSubscriptions(t, e.DB, endpoint); got != 0 {
				t.Fatalf("push_subscriptions rows for endpoint = %d, want 0 after unregister", got)
			}
		})
	}
}

// TestUnregister_LeavesTheSamePersonsOtherDevice proves turning one device off
// (#4347) leaves the person's others registered.
func TestUnregister_LeavesTheSamePersonsOtherDevice(t *testing.T) {
	e := newEnv(t)
	s := e.staffSubscriptions()
	const leaving, staying = "https://push.example.com/phone", "https://push.example.com/laptop"
	s.register(t, leaving)
	s.register(t, staying)
	s.unregister(t, leaving, http.StatusNoContent)
	if got := countSubscriptions(t, e.DB, staying); got != 1 {
		t.Fatalf("push_subscriptions rows for the other device = %d, want 1", got)
	}
}

func TestUnregister_MissingEndpointRejected(t *testing.T) {
	e := newClientEnv(t)
	for _, s := range e.bothSubscriptions() {
		t.Run(s.name, func(t *testing.T) {
			s.unregister(t, "", http.StatusBadRequest)
			reqtest.ExpectStatus(t, http.MethodPost, s.url+"/unregister", http.StatusBadRequest, s.as, reqtest.RawJSON([]byte("not json")))
		})
	}
}

// TestUnregisterHandler_CannotDeleteAnotherStaffMembersSubscription proves
// push_subscriptions' self-identity-only RLS (00008_messaging.sql)
// protects the unregister path too: Staff B's unregister request naming
// Staff A's endpoint deletes nothing.
func TestUnregisterHandler_CannotDeleteAnotherStaffMembersSubscription(t *testing.T) {
	e := newEnv(t)
	owner := e.staffSubscriptions()
	attacker := owner
	attacker.as = e.As(e.Colleague(fixture.Doula()))

	const endpoint = "https://push.example.com/staff-a-device"
	owner.register(t, endpoint)

	attacker.unregister(t, endpoint, http.StatusNoContent) // a no-op delete is still a success response
	if got := countSubscriptions(t, e.DB, endpoint); got != 1 {
		t.Fatalf("push_subscriptions rows for endpoint = %d, want 1 (Staff A's row must survive)", got)
	}
}
