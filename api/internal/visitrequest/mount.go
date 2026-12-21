package visitrequest

import (
	"database/sql"
	"time"

	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/staffauth"
)

// askRules limit the Client's ask: it queues mail to the Doulas, and ask,
// cancel, ask again would queue it each time. The session rule bounds one
// Client, the Engagement rule bounds one Engagement from any session, and the
// IP rule bounds volume across many. Sized for a Client who asks, thinks
// better of it and asks again, well below a script's rate.
var askRules = []ratelimit.Rule{
	ratelimit.SessionCookieRule(10, time.Hour),
	ratelimit.PathValueRule("engagementId", 10, time.Hour),
	ratelimit.IPRule(50, time.Hour),
}

// Mount registers the Staff list of waiting requests and the Client's four
// routes. Answering and closing are not routes of their own: a Visit is added
// with `visitRequestId` and a Message sent with `closesVisitRequestId`, in
// the transaction of the Visit or the Message.
//
// The Staff read is AnyStaff, as the Schedule's is: what a contractor Doula
// may read is the row filter in the query. The portal routes reach only the
// Client's own Engagement, through clientauth.Middleware.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router, db *sql.DB) {
	g.Get("/api/practices/{practiceId}/visit-requests", staffauth.AnyStaff, ListHandler())

	g.OpenGet("/api/portal/engagements/{engagementId}/visit-request", clientauth.PortalPopulation,
		GetHandler().Through(clientauth.Middleware(db)))
	ir.PortalReplayable("POST /api/portal/engagements/{engagementId}/visit-request", AskHandler())
	ir.PortalReplayable("PUT /api/portal/engagements/{engagementId}/visit-request", ChangeHandler())
	ir.PortalReplayable("DELETE /api/portal/engagements/{engagementId}/visit-request", CancelHandler())
}
