// Package devicetime carries when a write made with no signal was made, as the
// device that held it says (ADR-0059, position 3). A write sent as it was made
// carries none.
package devicetime

import (
	"context"
	"net/http"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
)

// Header is what the app's queue sends beside each write it held.
const Header = "Written-At"

type contextKey struct{}

// Into returns a copy of ctx carrying at.
func Into(ctx context.Context, at time.Time) context.Context {
	return context.WithValue(ctx, contextKey{}, at)
}

// From is when the write was made on the device, nil for one that was not held
// there.
func From(ctx context.Context) *time.Time {
	at, ok := ctx.Value(contextKey{}).(time.Time)
	if !ok {
		return nil
	}
	return &at
}

// Received is the instant to record beside From, the server's own clock's. It is
// nil where From is, and the column's default stands.
func Received(ctx context.Context) *time.Time {
	if From(ctx) == nil {
		return nil
	}
	now := clock.Now(ctx)
	return &now
}

// Middleware reads Header into each request's context, and refuses one that is
// not a time: a record would otherwise leave it out without a word.
func Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw := r.Header.Get(Header)
		if raw == "" {
			next.ServeHTTP(w, r)
			return
		}
		at, err := time.Parse(time.RFC3339, raw)
		if err != nil {
			apierr.WriteError(w, Header+" must be an RFC3339 timestamp", http.StatusBadRequest)
			return
		}
		next.ServeHTTP(w, r.WithContext(Into(r.Context(), at)))
	})
}
