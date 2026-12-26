package main

import (
	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/billingneeds"
	"doula-cloud/api/internal/cantdo"
	"doula-cloud/api/internal/carelength"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/claimcharge"
	"doula-cloud/api/internal/claimmoney"
	"doula-cloud/api/internal/claimsagreement"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/clientfieldtemplate"
	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/devicecopy"
	"doula-cloud/api/internal/doulapick"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/engagementrequest"
	"doula-cloud/api/internal/export"
	"doula-cloud/api/internal/feepayment"
	"doula-cloud/api/internal/handoff"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/mailsuppress"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/npiregistry"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/payerenrollment"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/plans"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/practicebilling"
	"doula-cloud/api/internal/practicedeletion"
	"doula-cloud/api/internal/practicename"
	"doula-cloud/api/internal/practicerate"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/programenrollment"
	"doula-cloud/api/internal/pushsub"
	"doula-cloud/api/internal/requestlink"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/urgentcall"
	"doula-cloud/api/internal/visit"
	"doula-cloud/api/internal/visithours"
	"doula-cloud/api/internal/visitlist"
	"doula-cloud/api/internal/visitrequest"
	"doula-cloud/api/internal/website"
)

// Everything under /api/practices: the Staff roster, billing, Stripe
// Connect, the website answer, Clients, Engagements and their Visits,
// Messages, Plans, Contracts, Invoices and Offers.
//
// #836 collapsed this file from 41 individual registrations, each
// hand-assembling staffauth.Middleware(d.DB)(...) and, where the route
// mutates, idempotency.Wrap(...) in the right order, into one call per
// feature package. Each package's own Mount now names only
// Replayable-or-Exempt, attaching-or-not, and roles; idempotency.Router
// applies Middleware and Wrap itself (see internal/idempotency/router.go).
//
// staffauth.Mount is not called from here: it registers its own
// Practice-scoped routes alongside the pre-session ones it also owns
// (sign-up, sign-in, invitation acceptance), so it is called once from
// registerSessionRoutes instead -- see that file's own comment.
func registerPracticeRoutes(g *staffauth.GatedRouter, ir *idempotency.Router, d Deps) {
	activityfeed.Mount(g)
	billing.Mount(g, ir, d.StripeClient, termsIn(d.legalHistory()))
	payments.Mount(g, ir, d.PaymentsClient, d.NudgeEnqueuer, d.DB, d.StripePublishableKeys)
	superbill.Mount(g, ir)
	claim.Mount(g, ir, claim.WithEligibility(engagement.NewEligibility(d.Clearinghouse, payerenrollment.Enrollment{})),
		claim.WithClearinghouse(d.Clearinghouse, d.ClearinghouseEvents))
	superbill.MountPortal(g, ir, d.DB)
	website.Mount(g, ir, d.NudgeEnqueuer)
	requestlink.Mount(g, ir, d.NudgeEnqueuer)
	consultationrequest.MountStaff(g, ir)
	client.Mount(g, ir)
	engagementrequest.Mount(g, ir, d.DB, d.AccountManager, d.NudgeEnqueuer)
	engagement.Mount(g, ir, engagement.WithEligibility(engagement.NewEligibility(d.Clearinghouse, payerenrollment.Enrollment{})))
	visit.Mount(g, ir, d.NudgeEnqueuer)
	visithours.Mount(g)
	oncall.Mount(g, ir, d.NudgeEnqueuer)
	handoff.Mount(g, ir)
	devicecopy.Mount(g)
	message.Mount(g, ir, d.DB, d.Store, d.Pusher)
	cantdo.Mount(g, ir)
	visitrequest.Mount(g, ir, d.DB)
	doulapick.Mount(ir, d.DB)
	visitlist.Mount(g, ir, d.DB)
	plans.Mount(g, ir, d.DB)
	clientfieldtemplate.Mount(g, ir)
	contracts.Mount(g, ir, d.DB, d.Store, d.Pusher, payments.VoidWithContract(d.PaymentsClient))
	practicerate.Mount(g, ir)
	practicetimezone.Mount(g, ir)
	practicename.Mount(ir)
	practicebilling.Mount(g, ir)
	urgentcall.Mount(g, ir)
	carelength.Mount(g, ir)
	claimcharge.Mount(g, ir)
	claimsagreement.Mount(g, ir)
	programenrollment.Mount(g, ir)
	claimmoney.Mount(g)
	payerenrollment.Mount(g, ir, d.Clearinghouse, npiregistry.New(d.ClearinghouseMode == clearinghouse.Production), d.ClearinghouseEvents, d.Store)
	billingneeds.Mount(g)
	offer.Mount(g, ir, d.DB, d.NudgeEnqueuer)
	feepayment.Mount(g, ir)
	pushsub.Mount(g, ir, d.DB)
	portalinvite.Mount(g, ir, d.DB, d.NudgeEnqueuer)
	mailsuppress.Mount(g, ir, d.BounceClearer)
	export.Mount(g, d.Store)
	practicedeletion.Mount(g, ir)
}
