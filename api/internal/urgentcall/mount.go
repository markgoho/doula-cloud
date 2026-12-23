package urgentcall

import (
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
)

// Mount registers a Practice's number for urgent calls (#3933). Both the
// read and the write are Owner-or-Admin; a Client reads it on her own
// Engagement (portal.Detail).
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router) {
	g.Get("/api/practices/{practiceId}/urgent-calls", staffauth.OwnerAndAdmin, GetHandler())
	ir.ExemptGated("PUT /api/practices/{practiceId}/urgent-calls",
		"full-replace UPDATE of the Practice's number for urgent calls; re-sending the same body is a no-op that records nothing new",
		false, staffauth.OwnerAndAdmin, PutHandler())
}
