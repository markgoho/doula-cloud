package main

import (
	"strings"
	"testing"
)

// exemptEngagementWriteRoutes are mutating {engagementId} routes
// registered without attaching=true (staffauth.AttachingWrite) --
// #350's write-side gate. Each is a route outside ADR-0008's write table
// (Visits, Messages, Plan Instances, Contract actions) or outside the
// Staff population that table governs, named here with a reason so
// TestRoutes_NoEngagementWriteBypassesTheAttachingWriteGate sees a
// deliberate declaration instead of an absence.
//
// reasonPortalWrite is shared by every /api/portal/... exemption below --
// goconst's threshold for one literal repeated across the map.
const reasonPortalWrite = "clientauth.Middleware-scoped portal write, not a Staff population write ADR-0008's write table governs"

var exemptEngagementWriteRoutes = map[string]string{
	"PATCH /api/practices/{practiceId}/engagements/{engagementId}/status":                                    "engagement.TransitionHandler runs its own ADR-0008 cascade on reaching 'completed' (ending every open attachment); it is an Engagement lifecycle transition, not one of #350's four named write surfaces",
	"PUT /api/practices/{practiceId}/engagements/{engagementId}/birth-outcome":                               "engagement.RecordBirthOutcomeHandler gates the same way the status transition beside it does -- ADR-0015's role table, which refuses a contractor Doula outright rather than testing her attachment; it is not one of #350's four named write surfaces",
	"PUT /api/practices/{practiceId}/engagements/{engagementId}/kind":                                        "engagement.ChangeKindHandler gates the same way the birth outcome and status writes beside it do -- ADR-0015's role table, which refuses a contractor Doula outright rather than testing her attachment; it is not one of #350's four named write surfaces",
	"PUT /api/practices/{practiceId}/engagements/{engagementId}/due-date":                                    "engagement.ChangeDueDateHandler gates the same way the kind change beside it does -- ADR-0015's role table, which refuses a contractor Doula outright rather than testing her attachment; it is not one of #350's four named write surfaces",
	"PUT /api/practices/{practiceId}/engagements/{engagementId}/care-length":                                 "carelength.PutEngagementHandler is mounted for an Owner or an Admin alone, and neither role needs an attachment; it is not one of #350's four named write surfaces",
	"POST /api/practices/{practiceId}/engagements/{engagementId}/payer-periods":                              "engagement.RecordPayerHandler and EndPayerHandler gate the same way the due date beside them does -- ADR-0015's role table, which refuses a contractor Doula outright rather than testing her attachment; neither is one of #350's four named write surfaces",
	"POST /api/practices/{practiceId}/engagements/{engagementId}/payer-periods/{periodId}/end":               "engagement.RecordPayerHandler and EndPayerHandler gate the same way the due date beside them does -- ADR-0015's role table, which refuses a contractor Doula outright rather than testing her attachment; neither is one of #350's four named write surfaces",
	"POST /api/practices/{practiceId}/engagements/{engagementId}/payer-periods/{periodId}/eligibility-check": "engagement.CheckPayerHandler gates the same way RecordPayerHandler beside it does -- ADR-0015's role table, which refuses a contractor Doula outright rather than testing her attachment; it is not one of #350's four named write surfaces",
	"PUT /api/practices/{practiceId}/engagements/{engagementId}/contract/amount":                             "contracts.PutContractAmountHandler gates on staffauth.RequireOwnerOrAdmin inside the handler, the same ambient-reach declaration practicerate.PutRateHandler's own mount carries -- an Owner or Admin bypasses Attachment entirely, so there is no contractor write to gate; it is not one of #350's four named write surfaces",
	"PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/me":                              "engagement.AttachSelfHandler is itself a writer of a granted attachment (#1598, ADR-0008's amendment on #1515), which the AttachingWrite seam must never mint; it refuses a contractor Doula outright through attachment.Membership.WhyNotAttachable rather than testing her attachment, and it is not one of #350's four named write surfaces",
	"POST /api/practices/{practiceId}/engagements/{engagementId}/cant-do":                                    "cantdo.AskHandler admits only the caller holding a granted attachment (lockWork), which the AttachingWrite seam would not test and must not mint here: saying \"I can't do this one\" is not work on the Engagement",
	"DELETE /api/practices/{practiceId}/engagements/{engagementId}/cant-do":                                  "cantdo.TakeBackHandler updates only the caller's own open request (WHERE staff_id = caller)",
	"POST /api/practices/{practiceId}/engagements/{engagementId}/cant-do/{requestId}/keep-on":                "Owner and Admin only, declared at the mount (cantdo.Mount): their reach is by role, never by attachment",
	"PUT /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}":                       "engagement.AttachDoulaHandler is itself a writer of a granted attachment (#2230), which the AttachingWrite seam must never mint; its mount admits only an Owner or an Admin, who bypass Attachment entirely, and it is not one of #350's four named write surfaces",
	"DELETE /api/practices/{practiceId}/engagements/{engagementId}/attachments/{staffId}":                    "engagement.TakeOffDoulaHandler ends an attachment (#2596, ADR-0008's second ending trigger) rather than writing under one; its mount admits only an Owner or an Admin, who bypass Attachment entirely, and it is not one of #350's four named write surfaces",
	"POST /api/practices/{practiceId}/engagements/{engagementId}/offers":                                     "offer.CreateHandler is the Practice side of the Offer flow (Owner/Admin, per its own Mount comment); it is not one of #350's four named write surfaces",
	"POST /api/practices/{practiceId}/engagements/{engagementId}/family-pick/new-day":                        "offer.NewDayHandler sends Offers again (#4289), as CreateHandler above does; its mount admits only an Owner or an Admin, who bypass Attachment entirely",
	"PUT /api/portal/engagements/{engagementId}/doula-pick":                                                  reasonPortalWrite,
	"POST /api/practices/{practiceId}/engagements/{engagementId}/portal-invite":                              "portalinvite.InviteHandler invites the Client to the portal; it is not one of #350's four named write surfaces",
	"POST /api/portal/engagements/{engagementId}/birth-plan/acknowledge":                                     reasonPortalWrite,
	"POST /api/portal/engagements/{engagementId}/contract/added-hours/sign":                                  reasonPortalWrite,
	"POST /api/portal/engagements/{engagementId}/contract/open":                                              reasonPortalWrite,
	"POST /api/portal/engagements/{engagementId}/contract/sign":                                              reasonPortalWrite,
	"POST /api/portal/engagements/{engagementId}/messages":                                                   reasonPortalWrite,
	"POST /api/practices/{practiceId}/engagements/{engagementId}/visits/list":                                "visit.PageHandler is a read sent as a POST (#4011): it writes nothing, so it must not attach the reader; staffauth.EngagementReach gates it as it gates the GET beside it",
	"POST /api/practices/{practiceId}/engagements/{engagementId}/contract/invoices/hours":                    "payments.PostInvoiceHoursHandler is a read sent as a POST (#4285): it writes nothing, so it must not attach the reader; staffauth.EngagementReach gates it as it gates the Invoice list beside it",
	"POST /api/portal/engagements/{engagementId}/visits/list":                                                "a read sent as a POST (#4011): it writes nothing",
	"POST /api/portal/engagements/{engagementId}/visit-request":                                              reasonPortalWrite,
	"PUT /api/portal/engagements/{engagementId}/visit-request":                                               reasonPortalWrite,
	"DELETE /api/portal/engagements/{engagementId}/visit-request":                                            reasonPortalWrite,
	"POST /api/portal/engagements/{engagementId}/visit-list":                                                 reasonPortalWrite,
	"PUT /api/portal/engagements/{engagementId}/visit-list/{itemId}":                                         reasonPortalWrite,
	"DELETE /api/portal/engagements/{engagementId}/visit-list/{itemId}":                                      reasonPortalWrite,
	"POST /api/portal/engagements/{engagementId}/push-subscriptions":                                         reasonPortalWrite,
	"POST /api/portal/engagements/{engagementId}/push-subscriptions/unregister":                              reasonPortalWrite,
	"POST /api/portal/engagements/{engagementId}/support-person":                                             reasonPortalWrite,
	"PUT /api/portal/engagements/{engagementId}/support-person":                                              reasonPortalWrite,
	"DELETE /api/portal/engagements/{engagementId}/support-person":                                           reasonPortalWrite,
	"PUT /api/portal/engagements/{engagementId}/notification-preference":                                     reasonPortalWrite,
}

// TestRoutes_NoEngagementWriteBypassesTheAttachingWriteGate is #350's
// write-side gate: every mutating {engagementId} route this binary
// registers must carry attaching=true (staffauth.AttachingWrite, ADR-0008's
// write-side seam that refuses an unattached contractor's write before
// the wrapped handler ever runs) or be declared exempt above, by name,
// with a reason.
//
// #836 moved every feature's registration into that feature's own Mount,
// so a source scan across this package's files can no longer see them
// all. This walks the real registries routes() builds instead: g.Routes()
// carries every mutating {engagementId} route regardless of which door
// mounted it (idempotency.Router's Replayable/Exempt, which mount
// through GatedRouter.Write, or a direct g.Write for a portal route),
// and idempotency.Router's own registry carries the Attaching bit for
// the ones that went through it.
func TestRoutes_NoEngagementWriteBypassesTheAttachingWriteGate(t *testing.T) {
	_, gRoutes, irRoutes := routes(testDeps())

	attaching := make(map[string]bool, len(irRoutes))
	for _, route := range irRoutes {
		attaching[route.Pattern] = route.Attaching
	}

	found := 0
	for _, route := range gRoutes {
		if !route.Write || !strings.Contains(route.Pattern, "{engagementId}") {
			continue
		}
		found++
		pattern := route.Method + " " + route.Pattern
		if attaching[pattern] {
			continue
		}
		if reason, exempted := exemptEngagementWriteRoutes[pattern]; exempted {
			if reason == "" {
				t.Errorf("exempt route %q carries no reason", pattern)
			}
			continue
		}
		t.Errorf("route %q mutates an Engagement without staffauth.AttachingWrite -- ADR-0008's write table gets no attachment enforcement for it. Register it with attaching=true, or add it to exemptEngagementWriteRoutes with a reason.", pattern)
	}
	if found == 0 {
		t.Fatal("found zero mutating {engagementId} routes in g.Routes() -- did the registries stop reporting them?")
	}
}
