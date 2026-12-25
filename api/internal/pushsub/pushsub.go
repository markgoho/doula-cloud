// Package pushsub owns the register/unregister endpoints for
// push_subscriptions (00008_messaging.sql), for both the Staff-side
// (staff.go) and Client-portal-side (client.go) populations -- the
// generic subscription-management layer #61 (Push notifications on new
// message) builds so a later notification type (Invoice-due,
// Contract-ready) can reuse it without rework. The Staff handlers rely on
// staffauth.Middleware having already resolved the caller's Staff id and
// opened a request-scoped *sql.Tx, the same way message's Staff handlers
// do; the Client-portal handlers rely on clientauth.Middleware the same
// way. Resolving a Message recipient's subscription(s) to actually send a
// push is a separate concern, handled by internal/message and
// internal/push, not this package.
package pushsub

import (
	"database/sql"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
)

// SubscribeRequest is the body of a register-push-subscription request,
// matching the shape a browser's PushSubscription.toJSON() produces.
type SubscribeRequest struct {
	Endpoint string `json:"endpoint"`
	Keys     struct {
		P256dh string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
}

// decodeSubscribeRequest decodes and validates a SubscribeRequest body,
// shared by the Staff and Client-portal register handlers. Writes its own
// error response and returns ok=false on failure.
func decodeSubscribeRequest(w http.ResponseWriter, r *http.Request) (SubscribeRequest, bool) {
	var req SubscribeRequest
	if !apierr.DecodeJSON(w, r, &req) {
		return SubscribeRequest{}, false
	}
	if req.Endpoint == "" || req.Keys.P256dh == "" || req.Keys.Auth == "" {
		apierr.WriteError(w, "This browser didn't send what notifications need. Turn them on again.", http.StatusBadRequest)
		return SubscribeRequest{}, false
	}
	return req, true
}

// upsertSubscription registers the calling ownerType's subscription, or
// moves it to her if endpoint was already registered by someone else on
// the same browser, which only the browser's own keys allow
// (00267_push_subscription_moves_to_whoever_registers_it.sql). Reports
// false when the endpoint is held by another owner and the keys differ.
func upsertSubscription(r *http.Request, tx *sql.Tx, ownerType string, req SubscribeRequest) (bool, error) {
	var registered bool
	err := tx.QueryRowContext(r.Context(),
		`SELECT upsert_push_subscription($1::actor_type, $2, $3, $4)`,
		ownerType, req.Endpoint, req.Keys.P256dh, req.Keys.Auth,
	).Scan(&registered)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return false, fmt.Errorf("pushsub: upsert subscription: %w", err)
	}
	return registered, nil
}

// writeRegistration answers a register request: 204 when the browser now
// belongs to the caller, 409 when it is held by someone else and the keys
// presented are not its own.
func writeRegistration(w http.ResponseWriter, registered bool, err error) {
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	if !registered {
		apierr.WriteError(w, "This browser is registered to someone else", http.StatusConflict)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// deleteSubscription unregisters ownerType/ownerID's subscription at
// endpoint. A no-op (no error) if no such row exists -- unregistering an
// already-unregistered device isn't a failure.
func deleteSubscription(r *http.Request, tx *sql.Tx, ownerType, ownerID, endpoint string) error {
	_, err := tx.ExecContext(r.Context(),
		`DELETE FROM push_subscriptions WHERE owner_type = $1 AND owner_id = $2 AND endpoint = $3`,
		ownerType, ownerID, endpoint,
	)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return fmt.Errorf("pushsub: delete subscription: %w", err)
	}
	return nil
}

// UnsubscribeRequest is the body of an unregister request. The endpoint is
// not in the URL, which is written to the request log: it is the address a
// push to this device is sent to (#4012).
type UnsubscribeRequest struct {
	Endpoint string `json:"endpoint"`
}

// decodeUnsubscribeRequest reads the endpoint an unregister request names,
// shared by the Staff and Client-portal handlers. Writes its own error
// response and returns ok=false if there is none.
func decodeUnsubscribeRequest(w http.ResponseWriter, r *http.Request) (string, bool) {
	var req UnsubscribeRequest
	if !apierr.DecodeJSON(w, r, &req) {
		return "", false
	}
	if req.Endpoint == "" {
		apierr.WriteError(w, "Endpoint is required", http.StatusBadRequest)
		return "", false
	}
	return req.Endpoint, true
}
