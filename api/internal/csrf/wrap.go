// Package csrf rejects cross-site state-changing requests via an Origin
// check. SameSite=Lax on the session cookie (see #138) already withholds
// the cookie from a cross-site POST, which covers the classic
// form-submission attack; Lax was chosen over Strict deliberately, so an
// emailed portal-invitation link still works for an already-signed-in
// Client. This check closes the gap that choice leaves relative to
// Strict. No token-based CSRF scheme is introduced.
package csrf

import (
	"net/http"
	"path"
	"strings"

	"doula-cloud/api/internal/apierr"
)

// PublicPrefix is the part of the route table that answers a person on a
// Practice's own website and not the app: /api/public/ (ADR-0070).
// Nothing under it reads a cookie, so what keeps another site from posting
// to it is the origin list WrapWithPublic holds for it.
const PublicPrefix = "/api/public/"

// stateChanging is the set of HTTP methods this check applies to. GET,
// HEAD, and OPTIONS never change state, so a cross-site GET (e.g. an
// image tag or a top-level navigation) is never rejected here.
var stateChanging = map[string]bool{
	http.MethodPost:   true,
	http.MethodPut:    true,
	http.MethodPatch:  true,
	http.MethodDelete: true,
}

// Wrap rejects a state-changing request whose Origin header is present
// and not one of allowedOrigins. A request with no Origin header is
// allowed through unconditionally -- server-to-server callers (the two
// Stripe webhook routes) send none, and this check exists to stop a
// browser acting cross-site, not to authenticate the caller.
//
// Mounted around the whole mux, not just the authenticated routes: the
// bootstrap endpoints (staff signup, invitation acceptance) are
// state-changing too, and a caller with no Origin header -- webhook or
// bootstrap alike -- passes through this check the same way.
//
// Wrap holds no list for PublicPrefix: a cross-origin post under it is
// refused. WrapWithPublic is the one that admits the marketing origin.
func Wrap(allowedOrigins []string, next http.Handler) http.Handler {
	return WrapWithPublic(allowedOrigins, nil, next)
}

// WrapWithPublic is Wrap with a second allowlist for PublicPrefix alone. A
// request under the prefix is checked against publicOrigins and never
// against allowedOrigins, and any other request is checked against
// allowedOrigins and never against publicOrigins: the marketing origin may
// post to the public endpoint and to nothing else, so a Lax __session
// cookie riding a post from it still reaches no app route.
func WrapWithPublic(allowedOrigins, publicOrigins []string, next http.Handler) http.Handler {
	allowed := originSet(allowedOrigins)
	public := originSet(publicOrigins)

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if stateChanging[r.Method] {
			list := allowed
			if strings.HasPrefix(path.Clean("/"+r.URL.Path)+"/", PublicPrefix) {
				list = public
			}
			if origin := r.Header.Get("Origin"); origin != "" && !list[origin] {
				apierr.WriteError(w, "This request came from another site, so it was refused", http.StatusForbidden)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func originSet(origins []string) map[string]bool {
	set := make(map[string]bool, len(origins))
	for _, origin := range origins {
		set[origin] = true
	}
	return set
}
