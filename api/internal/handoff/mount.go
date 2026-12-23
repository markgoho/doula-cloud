// Package handoff is the Staff-only handoff note a Doula leaves on an
// Engagement for whoever takes over (#3931).
package handoff

import (
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
)

// Mount registers the handoff notes' read and their one write.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router) {
	g.Get("/api/practices/{practiceId}/engagements/{engagementId}/handoff-notes", staffauth.AnyStaff, ListHandler())
	ir.Replayable("POST /api/practices/{practiceId}/engagements/{engagementId}/handoff-notes", true, CreateHandler())
}
