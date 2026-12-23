package clientauth

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/apierr"
)

// Reach is what a route opened to a Support Person asks of their access
// (ADR-0083). Middleware opens nothing to one, so a route that names no
// Reach refuses them.
type Reach string

const (
	// ReachCare is every accepted Support Person's.
	ReachCare Reach = "care"
	// ReachMessages also needs the Client's yes to Messages, asked again on
	// every request.
	ReachMessages Reach = "messages"

	reachNobodyElse Reach = ""
)

const msgNotLinked = "Engagement not linked to this client"

// MsgMessagesNotShown refuses a Support Person the Client keeps Messages from.
const MsgMessagesNotShown = "The messages on this care are not shared with you"

// SupportPerson is the caller of a request made by a Client's Support
// Person rather than by the Client.
type SupportPerson struct {
	ID           string
	Name         string
	SeesMessages bool
}

// OpenToSupportPerson is Middleware for a route a Client's Support Person may
// use too. The handler behind it must be built with SharedHandler or
// SharedHandlerOf: any other refuses them.
func OpenToSupportPerson(db *sql.DB, reach Reach) func(http.Handler) http.Handler {
	return middleware(db, reach)
}

// SharedHandlerOf is HandlerOf for a handler that answers a Support Person as
// well as the Client, and tells them apart by Call.Support.
func SharedHandlerOf[T any](fn func(w apierr.Reply[T], r *http.Request, c Call), opts ...Option) apierr.Endpoint[T] {
	return apierr.Bind[T](SharedHandler(apierr.Typed(fn), opts...))
}

// SharedHandler is Handler for a handler that answers a Support Person too.
func SharedHandler(fn func(w http.ResponseWriter, r *http.Request, c Call), opts ...Option) http.Handler {
	return handler(true, fn, opts...)
}

// resolveSupportPerson finds identityUID's accepted access to engagementID
// and scopes the transaction to it: the Client whose care it is, and the
// Support Person, whom the restrictive policies in
// 20261223142223_support_people.sql refuse everything not opened to them.
func resolveSupportPerson(ctx context.Context, tx *sql.Tx, identityUID, engagementID string) (clientID string, sp *SupportPerson, err error) {
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_client_id', '', true)`); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", nil, fmt.Errorf("clientauth: clear current client id: %w", err)
	}
	var found SupportPerson
	err = tx.QueryRowContext(ctx,
		`SELECT sp.id, sp.name, sp.sees_messages, e.client_id
		   FROM support_people sp
		   JOIN engagements e ON e.id = sp.engagement_id
		  WHERE sp.identity_uid = $1 AND sp.engagement_id = $2 AND sp.state = 'accepted'`,
		identityUID, engagementID,
	).Scan(&found.ID, &found.Name, &found.SeesMessages, &clientID)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", nil, fmt.Errorf("clientauth: find support person: %w", err)
	}

	open, err := setClientAndCheckEngagement(ctx, tx, clientID, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", nil, err
	}
	if !open {
		return "", nil, nil
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_support_person_id', $1, true)`, found.ID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", nil, fmt.Errorf("clientauth: set current support person id: %w", err)
	}
	return clientID, &found, nil
}
