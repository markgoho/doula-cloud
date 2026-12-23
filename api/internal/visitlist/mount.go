package visitlist

import (
	"database/sql"
	"time"

	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/staffauth"
)

const wildcardItem = "itemId"

// addRules limit a Client's adds. Adding tells nobody and an Engagement holds
// MaxOpen, so they bound only what a script could write to the Activity log.
var addRules = []ratelimit.Rule{
	ratelimit.SessionCookieRule(120, time.Hour),
	ratelimit.PathValueRule("engagementId", 120, time.Hour),
	ratelimit.IPRule(600, time.Hour),
}

// Mount registers the Client's list and its writes, and the writes Staff
// have. Staff read the list on the Visits themselves (visit.ListHandler). The
// Staff writes ask what a Visit's notes ask: the Engagement's reach, through
// AttachingWrite, and no role.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router, db *sql.DB) {
	ir.Replayable("POST /api/practices/{practiceId}/engagements/{engagementId}/visit-list", true, AddHandler())
	ir.Replayable("PUT /api/practices/{practiceId}/engagements/{engagementId}/visit-list/{itemId}", true, ChangeHandler())
	ir.Replayable("DELETE /api/practices/{practiceId}/engagements/{engagementId}/visit-list/{itemId}", true, RemoveHandler())
	ir.Exempt("PUT /api/practices/{practiceId}/engagements/{engagementId}/visit-list/{itemId}/done",
		"marks an open item done and leaves one already done as it was, recording nothing, so re-sending it is a no-op",
		true, DoneHandler())

	g.OpenGet("/api/portal/engagements/{engagementId}/visit-list", clientauth.PortalPopulation,
		PortalListHandler().Through(clientauth.Middleware(db)))
	ir.PortalReplayable("POST /api/portal/engagements/{engagementId}/visit-list", PortalAddHandler())
	ir.PortalReplayable("PUT /api/portal/engagements/{engagementId}/visit-list/{itemId}", PortalChangeHandler())
	ir.PortalReplayable("DELETE /api/portal/engagements/{engagementId}/visit-list/{itemId}", PortalRemoveHandler())
}
