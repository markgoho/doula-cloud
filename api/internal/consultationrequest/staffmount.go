package consultationrequest

import (
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
)

// MountStaff registers what an Owner or an Admin does with a request
// (#3177): read the waiting ones and any one, mark it replied or take that
// back (#3608), dismiss it, or add it to a Client already on file. Adding it as a new Client is client.CreateHandler,
// which calls LockWaiting and MarkAdded in its own transaction. Every route
// is staffauth.OwnerAndAdmin (ADR-0070): a request is the contact detail of
// a person who is not a Client.
func MountStaff(g *staffauth.GatedRouter, ir *idempotency.Router) {
	g.Get("/api/practices/{practiceId}/consultation-requests", staffauth.OwnerAndAdmin, ListHandler())
	g.Get("/api/practices/{practiceId}/consultation-requests/{requestId}", staffauth.OwnerAndAdmin, DetailHandler())
	ir.ReplayableGated("POST /api/practices/{practiceId}/consultation-requests/{requestId}/reply", false, staffauth.OwnerAndAdmin, ReplyHandler())
	ir.ReplayableGated("POST /api/practices/{practiceId}/consultation-requests/{requestId}/unreply", false, staffauth.OwnerAndAdmin, UnreplyHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/consultation-requests/{requestId}/dismiss",
		"locks the request FOR UPDATE and checks state = waiting inside the same transaction; a retry after the first commit finds it decided and 409s instead of dismissing twice",
		false, staffauth.OwnerAndAdmin, DismissHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/consultation-requests/{requestId}/link",
		"locks the request FOR UPDATE and checks state = waiting inside the same transaction; a retry after the first commit finds it decided and 409s instead of linking twice",
		false, staffauth.OwnerAndAdmin, LinkHandler())
}
