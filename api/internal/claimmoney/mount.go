package claimmoney

import "doula-cloud/api/internal/staffauth"

// Mount registers the Practice's claim payments read, for Owner and Admin.
func Mount(g *staffauth.GatedRouter) {
	g.Get("/api/practices/{practiceId}/claim-payments", staffauth.OwnerAndAdmin, Handler())
}
