package carelength

import (
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
)

// Mount registers a Practice's usual length of care and one Engagement's own.
// Both are an Owner's or an Admin's to say; every Staff reader of an
// Engagement reads its length there (engagement.Detail).
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router) {
	g.Get("/api/practices/{practiceId}/care-length", staffauth.OwnerAndAdmin, GetHandler())
	ir.ExemptGated("PUT /api/practices/{practiceId}/care-length",
		"full-replace UPDATE of the Practice's usual length of care; re-sending the same body is a no-op that records nothing new",
		false, staffauth.OwnerAndAdmin, PutHandler())
	ir.ExemptGated("PUT /api/practices/{practiceId}/engagements/{engagementId}/care-length",
		"naturally idempotent (docs/api-design.md rule 4): a PUT of the length the Engagement already holds writes nothing and returns the same 200",
		false, staffauth.OwnerAndAdmin, PutEngagementHandler())
}
