package requestlink

import (
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

// Mount registers the Practice's request link setting (#3174). An Owner
// or an Admin reads it and turns it on or off (#4435), declared here so the
// roles are visible at the route table.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router, nudge tasknudge.Enqueuer) {
	g.Get("/api/practices/{practiceId}/request-link", staffauth.OwnerAndAdmin, GetHandler())
	ir.ExemptGated("PUT /api/practices/{practiceId}/request-link",
		"one switch per Practice, replaced whole (PUT semantics): sending the same body again changes nothing, writes no second activity row and queues no second rebuild",
		false, staffauth.OwnerAndAdmin, PutHandler(nudge))
}
