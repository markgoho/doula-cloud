package webhookarrival

import (
	"io"
	"log"
	"net/http"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/stripemode"
)

// MaxBodyBytes bounds how much of a Stripe webhook request body is read.
const MaxBodyBytes = 1 << 20

// OpenStripe is how every Stripe webhook route opens: it reads the body,
// has verify check the Stripe-Signature header against each account's secret
// in turn, and refuses an event whose livemode does not match the mode of the
// account whose secret signed it. origin is that account. Each refusal marks
// its outcome and answers 400, and reports ok=false, the caller's signal
// to return. identify reads the event's id and livemode flag for the log
// line a mode mismatch writes, which carries label.
func OpenStripe[E any](
	w http.ResponseWriter,
	r *http.Request,
	label string,
	hook stripemode.Webhook,
	verify func(body []byte, sigHeader, secret string) (E, error),
	identify func(E) (id string, livemode bool),
) (event E, origin stripemode.Origin, ok bool) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxBodyBytes))
	if err != nil {
		Mark(r.Context(), BodyRefused)
		apierr.WriteError(w, "We couldn't read this request", http.StatusBadRequest)
		return event, origin, false
	}

	origin.Shared = hook.Modes.Main == hook.Modes.Testing
	signature := r.Header.Get("Stripe-Signature")
	event, err = verify(body, signature, hook.Secrets.Main)
	if err != nil && !origin.Shared {
		if event, err = verify(body, signature, hook.Secrets.Testing); err == nil {
			origin.Testing = true
		}
	}
	if err != nil {
		Mark(r.Context(), SignatureRefused)
		apierr.WriteError(w, "The signature doesn't match", http.StatusBadRequest)
		return event, origin, false
	}

	id, livemode := identify(event)
	if mode := hook.Modes.For(origin.Testing); !mode.Matches(livemode) {
		log.Printf("%s: refusing event %s: livemode %v, keys are in %s mode", label, id, livemode, mode)
		Mark(r.Context(), LivemodeRefused)
		apierr.WriteError(w, "Event mode doesn't match the Stripe keys", http.StatusBadRequest)
		return event, origin, false
	}
	return event, origin, true
}
