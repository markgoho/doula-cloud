package claim

import (
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
)

const engagementBase = "/api/practices/{practiceId}/engagements/{engagementId}/claims"

// Mount registers the Claim endpoints. Who acts is decided in each handler:
// an Owner, an Admin, or a Doula for the Visits she rendered. The writes are
// mounted attaching, so a contractor Doula reaches only an Engagement she
// holds a granted Attachment for (ADR-0008).
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router) {
	g.Get(engagementBase, staffauth.AnyStaff, ListHandler())
	g.Get(engagementBase+"/visits", staffauth.AnyStaff, VisitsHandler())
	g.Get(engagementBase+"/{claimId}", staffauth.AnyStaff, GetHandler())
	ir.Replayable("POST "+engagementBase, true, PostHandler())
	ir.Exempt("PUT "+engagementBase+"/{claimId}/lines/{lineId}/practitioner-attestation",
		"naturally idempotent (docs/api-design.md rule 4): attesting a line already attested writes nothing and answers the same 200",
		true, AttestHandler())
	ir.Exempt("DELETE "+engagementBase+"/{claimId}",
		"deleting a draft that is already gone refuses with a 404 and changes nothing",
		true, DeleteHandler())
}
