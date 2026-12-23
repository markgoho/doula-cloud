package main

import (
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/notificationpref"
	"doula-cloud/api/internal/portal"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/supportperson"
)

// The Client's own surface, behind clientauth rather than staffauth.
//
// A different population with a different session, which is why none of
// these reads go through GatedRouter.Get. #836 moved most of this
// file's registrations into the feature package that already owns the
// Staff-side sibling of the same record -- plans.Mount, contracts.Mount,
// message.Mount and pushsub.Mount each register their own portal route
// alongside their Practice one (called from registerPracticeRoutes),
// since it is the same package either way. What remains here is what has
// no Staff-side sibling: the Client's own session lifecycle
// (clientauth.Mount), her Engagement detail/activity read (portal.Mount),
// her push-notification preference (notificationpref.Mount), and the one
// other person she gives access to (supportperson.Mount).
//
// plans.Mount, contracts.Mount, message.Mount and pushsub.Mount already
// registered their own portal routes from registerPracticeRoutes -- a
// reader looking for /api/portal/engagements/{engagementId}/birth-plan,
// /contract(/sign|/pdf), /messages(/{messageId}/attachment), or
// /push-subscriptions finds them there, beside the Practice-side sibling
// of the same record.
//
// Every portal write goes through ir (#1924): PortalReplayable for one a
// retry could repeat, PortalExempt with its reason for one that cannot --
// idempotency_guardrail_test.go walks the registry to hold that.
func registerPortalRoutes(g *staffauth.GatedRouter, ir *idempotency.Router, d Deps) {
	clientauth.Mount(g, ir, d.DB, d.NudgeEnqueuer)
	portal.Mount(g, ir, d.DB, d.Store)
	notificationpref.Mount(g, ir, d.DB)
	supportperson.Mount(g, ir, d.DB, d.NudgeEnqueuer)
}
