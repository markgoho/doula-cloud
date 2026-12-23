package supportperson

import (
	"database/sql"
	"time"

	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

// inviteRules bound mail to an address the Client chose: per session, per
// address, and per IP, as a change of sign-in address is.
var inviteRules = []ratelimit.Rule{
	ratelimit.SessionCookieRule(5, time.Hour),
	ratelimit.JSONFieldRule(fieldEmail, 5, time.Hour),
	ratelimit.IPRule(20, time.Hour),
}

// acceptRules are portalinvite's own for a Client's invitation.
var acceptRules = []ratelimit.Rule{
	ratelimit.HashedJSONFieldRule("inviteToken", 10, time.Hour),
	ratelimit.IPRule(50, time.Hour),
}

const pattern = "/api/portal/engagements/{engagementId}/support-person"

// Mount registers the Client's four routes and the acceptance. The four sit
// behind the Client's own door, so a Support Person can neither read, change
// nor pass on the access they were given, and no Staff route grants it.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router, db *sql.DB, nudge tasknudge.Enqueuer) {
	g.OpenGet(pattern, clientauth.PortalPopulation, GetHandler().Through(clientauth.Middleware(db)))
	ir.PortalReplayable("POST "+pattern, InviteHandler(nudge))
	ir.PortalReplayable("PUT "+pattern, ChangeHandler())
	ir.PortalReplayable("DELETE "+pattern, RemoveHandler())
	ir.PortalExempt("POST /api/portal/support-person/accept",
		"pre-session: nobody is signed in to key a retry to, and the invitation's token is single-use",
		AcceptHandler(db, nudge).Through(ratelimit.Wrap(db, "portal_support_person_accept", acceptRules)))
}
