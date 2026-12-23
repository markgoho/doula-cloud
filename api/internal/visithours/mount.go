package visithours

import "doula-cloud/api/internal/staffauth"

// Mount registers the Staff read. The Client's is portal's.
func Mount(g *staffauth.GatedRouter) {
	g.Get("/api/practices/{practiceId}/engagements/{engagementId}/hours", staffauth.AnyStaff, Handler())
}
