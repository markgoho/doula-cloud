package clearinghouse

import (
	"context"
	"database/sql"
	"errors"
	"io"
	"log"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/webhookarrival"
)

// Apply is the database half of handling an event. The webhook runs it in the
// same transaction that records the delivery as processed, so the event and
// what it changed commit together or not at all. It sets
// app.current_practice_id itself for the Practice the event concerns, and
// writes its Activity entries with DoulaCloud as actor.
type Apply func(ctx context.Context, tx *sql.Tx) error

// NoChange is the Apply of an event that changes nothing. The delivery is
// still recorded as processed.
func NoChange(context.Context, *sql.Tx) error { return nil }

// Handler is the network half. It calls the Client to fetch what a thin event
// points at, before any transaction is open, and returns what to apply
// (NoChange for nothing; a nil Apply is read as the same). An error is a
// failure to reach the clearinghouse: the endpoint answers 500, records nothing as processed, and
// the clearinghouse delivers the event again.
type Handler func(ctx context.Context, ev Event) (Apply, error)

// Registry holds the Handler for each Kind. Later tickets register theirs
// without touching the endpoint: enrollment (#3469), documents (#3470),
// claim responses (#3475).
type Registry struct {
	handlers map[Kind]Handler
}

// NewRegistry returns a Registry with a handler for no Kind. Pings are
// acknowledged without one.
func NewRegistry() *Registry {
	return &Registry{handlers: map[Kind]Handler{}}
}

// Register sets the handler for kind, replacing any earlier one.
func (r *Registry) Register(kind Kind, h Handler) {
	r.handlers[kind] = h
}

// Handled lists the kinds a handler is registered for.
func (r *Registry) Handled() []Kind {
	kinds := make([]Kind, 0, len(r.handlers))
	for k := range r.handlers {
		kinds = append(kinds, k)
	}
	return kinds
}

// WebhookHandler is the one endpoint the clearinghouse delivers to. It
// refuses a delivery it cannot verify, one stamped for the other account, and
// one it cannot read; acknowledges and ignores an event kind nothing is
// registered for; and applies a delivery once, however many times it arrives.
// It sits behind webhookarrival.Record on the Stedi route and in front of no
// session: the signature is the credential.
func WebhookHandler(db *sql.DB, client Client, secret string, mode Mode, registry *Registry) apierr.Endpoint[apierr.NoBody] {
	return apierr.Respond(func(w apierr.Reply[apierr.NoBody], r *http.Request) {
		ctx := r.Context()
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, webhookarrival.MaxBodyBytes))
		if err != nil {
			webhookarrival.Mark(ctx, webhookarrival.BodyRefused)
			apierr.WriteError(w, "The request body could not be read", http.StatusBadRequest)
			return
		}

		ev, err := client.VerifyWebhook(r.Header, body, secret, clock.Now(ctx))
		switch {
		case errors.Is(err, ErrMalformedEvent):
			webhookarrival.Mark(ctx, webhookarrival.PayloadRefused)
			apierr.WriteError(w, "The event could not be read", http.StatusBadRequest)
			return
		case err != nil:
			webhookarrival.Mark(ctx, webhookarrival.SignatureRefused)
			apierr.WriteError(w, "The signature could not be verified", http.StatusBadRequest)
			return
		}
		if !mode.Matches(ev.Environment) {
			log.Printf("clearinghouse: refusing event %s: environment %q, the key is in %q mode", ev.ID, ev.Environment, mode)
			webhookarrival.Mark(ctx, webhookarrival.LivemodeRefused)
			apierr.WriteError(w, "Event environment does not match the clearinghouse key", http.StatusBadRequest)
			return
		}

		handle, ok := registry.handlers[ev.Kind]
		if !ok {
			webhookarrival.Mark(ctx, webhookarrival.Dropped)
			log.Printf("clearinghouse: dropping unhandled event %q (id %s)", ev.Name, ev.ID)
			w.WriteHeader(http.StatusOK)
			return
		}

		apply, err := handle(ctx, ev)
		if err != nil {
			log.Printf("clearinghouse: handling event %q (id %s): %v", ev.Name, ev.ID, pgerr.Loggable(err))
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		applyOnce(w, r, db, ev, apply)
	})
}

// applyOnce records the delivery and runs apply in one transaction. A
// delivery already recorded is acknowledged and applies nothing.
func applyOnce(w http.ResponseWriter, r *http.Request, db *sql.DB, ev Event, apply Apply) {
	ctx := r.Context()
	tx, ok := dbtx.Begin(w, r, db)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure
		return
	}
	defer dbtx.Rollback(tx)

	rows, ok := dbtx.ExecRows(ctx, w, tx,
		`INSERT INTO clearinghouse_webhook_events (event_id, event_kind, processed_at) VALUES ($1, $2, $3) ON CONFLICT (event_id) DO NOTHING`,
		ev.ID, string(ev.Kind), clock.Now(ctx))
	if !ok {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return
	}
	if rows == 0 {
		w.WriteHeader(http.StatusOK)
		return
	}
	if apply != nil {
		if err := apply(ctx, tx); err != nil {
			log.Printf("clearinghouse: applying event %q (id %s): %v", ev.Name, ev.ID, pgerr.Loggable(err))
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
	}
	dbtx.CommitWith(w, tx, http.StatusOK)
}
