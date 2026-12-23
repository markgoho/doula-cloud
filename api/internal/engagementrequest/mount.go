package engagementrequest

import (
	"database/sql"

	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

// Mount registers ADR-0017's Engagement Request (#398): the ask for paid
// work with a Client, and the act that creates an Engagement. Request is
// any Staff member but a contractor Doula (enforced here and,
// independently, by engagement_requests_insert's RLS policy);
// approve/refuse are Owner/Admin, and so is the approval screen's own
// read (#502) -- the seat that decides is the seat that reads, and the
// balance the read carries is Owner/Admin-only on its own; withdraw is
// the requester alone, so it carries no role declaration.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router, db *sql.DB, accounts authn.AccountManager, nudge tasknudge.Enqueuer) {
	ir.Replayable("POST /api/practices/{practiceId}/clients/{clientId}/engagement-requests", false, RequestHandler(db, accounts, nudge))
	// Who the Start work form may name as the Doula (#1596). AnyStaff,
	// because any Staff member but a contractor may ask, and the handler
	// answers each caller with her own list: the roster for an Owner or
	// an Admin, herself for anybody else (ADR-0008). It hangs off the
	// Practice and not off the Client, because the answer is the same
	// for every Client.
	g.Get("/api/practices/{practiceId}/engagement-request-doulas", staffauth.AnyStaff, DoulasHandler())
	// The asker's own Requests, waiting and lately decided (#3157), for
	// the Overview. AnyStaff because the handler serves only the caller's
	// own rows and refuses a contractor, like the list above.
	g.Get("/api/practices/{practiceId}/my-engagement-requests", staffauth.AnyStaff, MineHandler())
	ir.ExemptGated("PUT /api/practices/{practiceId}/my-engagement-requests/seen",
		"sets a per-member marker with GREATEST(marker, through); a retry writes the same value",
		false, staffauth.AnyStaff, SeenHandler())
	// Where pending Requests gather (#503) -- the same Owner/Admin seat,
	// registered before the {requestId} read so the two paths read in the
	// order a person meets them.
	g.Get("/api/practices/{practiceId}/engagement-requests", staffauth.OwnerAndAdmin, ListHandler())
	g.Get("/api/practices/{practiceId}/engagement-requests/{requestId}", staffauth.OwnerAndAdmin, DetailHandler())
	// approve and refuse declare their Owner-or-Admin rule here rather
	// than in the handler (#1016, following #970 and #990) -- the same
	// seat the two reads above already declare.
	ir.ExemptGated("POST /api/practices/{practiceId}/engagement-requests/{requestId}/approve",
		"approve() locks the Request FOR UPDATE and checks state = pending inside the same transaction; a retry after the first commit finds it already decided and 409s instead of creating a second Engagement or spending a second Credit",
		false, staffauth.OwnerAndAdmin, ApproveHandler(db, accounts, nudge))
	ir.ExemptGated("POST /api/practices/{practiceId}/engagement-requests/{requestId}/refuse",
		"state-guarded UPDATE ... WHERE state = 'pending'; a retry after the first commit affects zero rows and 409s instead of refusing twice",
		false, staffauth.OwnerAndAdmin, RefuseHandler())
	ir.Exempt("POST /api/practices/{practiceId}/engagement-requests/{requestId}/withdraw",
		"state-guarded UPDATE ... WHERE requested_by = $1 AND state = 'pending'; a retry after the first commit affects zero rows and 409s instead of withdrawing twice",
		false, WithdrawHandler())
}
