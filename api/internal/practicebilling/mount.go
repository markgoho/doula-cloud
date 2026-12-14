package practicebilling

import (
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
)

// Mount registers a Practice's billing details (#3390). Both the read and
// the write are Owner-or-Admin: the EIN is a tax identifier no Doula needs.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router) {
	g.Get("/api/practices/{practiceId}/billing-details", staffauth.OwnerAndAdmin, GetHandler())
	ir.ExemptGated("PUT /api/practices/{practiceId}/billing-details",
		"full-replace UPDATE of the Practice's billing details; re-sending the same body is a no-op that records nothing new",
		false, staffauth.OwnerAndAdmin, PutHandler())
}
