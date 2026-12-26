package main

import (
	"doula-cloud/api/internal/billingneeds"
	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/invoicereminder"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/question"
	"doula-cloud/api/internal/sealedread"
	"doula-cloud/api/internal/storedobject"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/webhookarrival"
)

// The paths named more than once in this package: #613's two un-nudged
// Staff auth mail outboxes, #617's and #619's un-nudged portal mails,
// and #443's doorless site rebuild. Constants only because each is a
// fact two tests assert about, not because a path is more special than
// the rest -- those stay written out at their registration, where they
// read as the address they are.
const (
	staffTokenMailOutboxPath   = "/api/internal/notifications/process-staff-token-mail-outbox"
	staffEmailChangeOutboxPath = "/api/internal/notifications/process-staff-email-change-outbox"
	portalMagicLinkOutboxPath  = "/api/internal/notifications/process-portal-magic-link-outbox"
	// #619's confirmation mail, a second path rather than a mode of the
	// one above: two outbox tables, two workers, two schedules.
	portalAddressChangeOutboxPath = "/api/internal/notifications/process-portal-address-change-outbox"
	siteBuildOutboxPath           = "/api/internal/site/process-build-outbox"
	// #871's Practice-deletion outbox, not nudged for the same reason as
	// the two above.
	practiceDeletionOutboxPath = "/api/internal/notifications/process-practice-deletion-outbox"
	// #1381's one email fourteen days after signup, not nudged: its fire
	// time is two weeks out.
	welcomeCreditsOutboxPath = "/api/internal/notifications/process-welcome-credits-outbox"
	// #1548's email before a material change to the Terms or the
	// Privacy Policy, not nudged for the same reason: it goes out 30 days
	// or more before the date it is about.
	legalNoticeOutboxPath = "/api/internal/notifications/process-legal-notice-outbox"
	// #2951's Client email at a Contract send and its reminder, not
	// nudged, as the void notices to Staff are not.
	contractNoticeOutboxPath = "/api/internal/notifications/process-contract-notice-outbox"
	// #3395's Client email when a Superbill is issued, not nudged, as the
	// Contract notice is not.
	superbillNoticeOutboxPath = "/api/internal/notifications/process-superbill-notice-outbox"
	// #3685's Client email that a Visit was added for her request, not
	// nudged, as the Contract notice is not.
	visitRequestNoticeOutboxPath = "/api/internal/notifications/process-visit-request-notice-outbox"
	// #4289's Client email that there is a Doula to pick, not nudged, as the
	// Contract notice is not.
	doulaPickNoticeOutboxPath = "/api/internal/notifications/process-doula-pick-notice-outbox"
	// #1524's private-GitHub-issue outbox, under /api/internal/feedback
	// rather than /notifications because it notifies nobody -- it opens
	// an issue in a private GitHub repo.
	feedbackIssueOutboxPath = "/api/internal/feedback/process-issue-outbox"
	// #3474's filing of a sent Claim version with the clearinghouse.
	claimSubmissionOutboxPath = "/api/internal/claims/process-submission-outbox"
	// #1987's sweep of expired idempotency keys, not nudged: a row is
	// due for deletion 48 hours after it was written, and nobody waits
	// on that.
	idempotencySweepPath = "/api/internal/idempotency/sweep-expired-keys"
	// #2473's 90-day sweep of webhook arrivals, not nudged for the same
	// reason.
	webhookArrivalSweepPath = "/api/internal/webhooks/sweep-arrivals"
	// #3176's email to each Owner and Admin when a Consultation Request
	// arrives, not nudged: the public endpoint is no person's own act at
	// a screen, and Cloud Scheduler's cadence is soon enough.
	consultationRequestOutboxPath = "/api/internal/notifications/process-consultation-request-outbox"
	// #3176's 90-day expiry of an unanswered Consultation Request and its
	// sweep of the endpoint's rate-limit rows, neither nudged.
	consultationRequestExpiryPath = "/api/internal/consultation-requests/expire-waiting"
	consultationRequestBucketPath = "/api/internal/consultation-requests/sweep-rate-limits"
	// #4581: opens and closes the issue behind a "Fix this", not nudged.
	questionFixOutboxPath = "/api/internal/questions/process-fix-outbox"
	// #4575 and #4576: the Q&A's sweep of questions past 24 months and of
	// its rate-limit rows, not nudged.
	questionSweepPath = "/api/internal/questions/sweep"
	// #3471: the 60- and 14-day reminders for dates the law sets, not nudged:
	// the dates are weeks out and nobody waits on the scan.
	billingDateReminderPath = "/api/internal/billing/queue-date-reminders"
	// #3299: the reminders set with an Invoice, not nudged: each is days out.
	invoiceReminderPath = "/api/internal/billing/queue-invoice-reminders"
	// #4292 and #4335: the sweeps of stored objects no row names, one for
	// each kind of object, not nudged.
	signedPDFSweepPath         = "/api/internal/contracts/sweep-signed-pdfs"
	messageAttachmentSweepPath = "/api/internal/messages/sweep-attachments"
	enrollmentTaskPDFSweepPath = "/api/internal/enrollment-tasks/sweep-pdfs"
	staffPictureSweepPath      = "/api/internal/staff/sweep-pictures"
	// #4320: the email that a Credit purchase is disputed.
	disputeAlertOutboxPath = "/api/internal/notifications/process-dispute-alert-outbox"
	// #3995: the six-year sweep of the record of sealed reads, not nudged.
	sealedReadSweepPath = "/api/internal/sealed-reads/sweep"
)

// outboxRegistrations is every outbox the BFF serves (ADR-0010), in one
// list.
//
// This is the whole of what used to be spread across a pass-through
// handler in each worker's own package, a field per worker on Deps, a
// mux.Handle call in registerInternalRoutes, and a second copy of every
// path in tasknudge. A new outbox is now one entry here plus its Worker;
// nothing else in the route table has to learn its name.
//
// Order is not significant -- Register sorts the paths it returns -- but
// the list is kept in the order the outboxes were built, so a reader can
// follow it against the tickets.
func outboxRegistrations(d Deps) []outbox.Registration {
	return []outbox.Registration{
		{
			Path:   "/api/internal/notifications/process-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.PortalInvite,
			Worker: d.PortalInviteWorker,
		},
		{
			// #342. Its own endpoint rather than a shared one because it
			// processes an unrelated outbox table, which is ADR-0010's
			// accepted per-Notification-type cost.
			Path:   "/api/internal/notifications/process-low-credit-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.LowCredit,
			Worker: d.LowCreditWorker,
		},
		{
			// #4320's email to the Platform operator when a Practice disputes
			// a Credit purchase, queued by the platform Stripe webhook. No
			// Nudge: the bank gives days to answer, so Cloud Scheduler's
			// cadence is soon enough.
			Path:   disputeAlertOutboxPath,
			Door:   outbox.NotificationDoor,
			Worker: d.DisputeAlertWorker,
		},
		{
			// #343's payout-incomplete outbox.
			Path:   "/api/internal/notifications/process-payout-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.Payout,
			Worker: d.PayoutWorker,
		},
		{
			// #917's connect-nudge outbox (ADR-0035), whose write site is
			// payments.PostConnectNudgeHandler -- the one outbox in this
			// list a Staff member queues by pressing a control. Nudged:
			// she is standing at the screen having decided the wait has
			// gone on long enough.
			Path:   "/api/internal/notifications/process-connect-nudge-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.ConnectNudge,
			Worker: d.ConnectNudgeWorker,
		},
		{
			// #1093's coverage-gap outbox, whose write sites are
			// oncall.CreateGapHandler and UpdateGapHandler: a person saving
			// a gap nobody is covering. Nudged, because the hole may be
			// tonight.
			Path:   "/api/internal/notifications/process-coverage-gap-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.CoverageGap,
			Worker: d.GapNoticeWorker,
		},
		{
			// #344's payment-received outbox.
			Path:   "/api/internal/notifications/process-payment-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.PaymentReceived,
			Worker: d.PaymentReceivedWorker,
		},
		{
			// #345's session-notice outbox (new sign-in, session revoked).
			Path:   "/api/internal/notifications/process-session-notice-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.SessionNotice,
			Worker: d.SessionNoticeWorker,
		},
		{
			// #339's Staff invitation outbox (RA-G1), whose write site is
			// staffauth.InviteHandler (#316).
			Path:   "/api/internal/notifications/process-staff-invite-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.StaffInvite,
			Worker: d.StaffInviteWorker,
		},
		{
			// #317's Offer outbox, whose write site is offer.CreateHandler's
			// email-target path.
			Path:   "/api/internal/notifications/process-offer-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.EngagementOffer,
			Worker: d.OfferWorker,
		},
		{
			// #2951's Contract-notice outbox: the Client's email when a
			// Contract is sent and a Staff member's reminder, written by
			// contracts' send and remind. No Nudge on purpose, as the Staff
			// notices of a void: Cloud Scheduler's cadence carries it.
			Path:   contractNoticeOutboxPath,
			Door:   outbox.NotificationDoor,
			Worker: d.ContractNoticeWorker,
		},
		{
			// #3395's Superbill-notice outbox: the Client's email that
			// something new is in her portal, written by superbill's issue.
			// No Nudge on purpose, as the Contract notice's.
			Path:   superbillNoticeOutboxPath,
			Door:   outbox.NotificationDoor,
			Worker: d.SuperbillNoticeWorker,
		},
		{
			// #3427's Invoice-notice outbox: the Client's email that she has
			// a new invoice and, on a card Payment, that it arrived. Written
			// by payments' raise and by its PaymentIntent webhook. Nudged: a
			// Staff member has just raised the Invoice, or the Client has
			// just paid and is waiting on her receipt.
			Path:   "/api/internal/notifications/process-invoice-notice-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.InvoiceNotice,
			Worker: d.InvoiceNoticeWorker,
		},
		{
			// #3685's Visit Request notice outbox: the Client's email that a
			// Visit was added for her, written by visit's create when it
			// answers her request. No Nudge on purpose, as the Contract
			// notice's: Cloud Scheduler's cadence carries it.
			Path:   visitRequestNoticeOutboxPath,
			Door:   outbox.NotificationDoor,
			Worker: d.VisitRequestNoticeWorker,
		},
		{
			// #4289's notice to the Client that there is a Doula to pick,
			// written by offer when Staff first show one. No Nudge, as the
			// Contract notice's.
			Path:   doulaPickNoticeOutboxPath,
			Door:   outbox.NotificationDoor,
			Worker: d.DoulaPickNoticeWorker,
		},
		{
			// #2267's Staff-notice outbox, one table for every notice to
			// one Staff member about another person's act; first written
			// by offer.CreateHandler's staffId-target path.
			Path:   "/api/internal/notifications/process-staff-notice-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.StaffNotice,
			Worker: d.StaffNoticeWorker,
		},
		{
			// #398's Engagement Request outbox, whose write site is
			// engagementrequest.RequestHandler.
			Path:   "/api/internal/notifications/process-engagement-request-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.EngagementRequest,
			Worker: d.EngagementRequestWorker,
		},
		{
			// #613's Staff auth mail outbox (verification and reset links),
			// whose write sites are staffauth's signup/verify/reset
			// handlers. Nudged: whoever asked is waiting for the link.
			Path:   staffTokenMailOutboxPath,
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.StaffTokenMail,
			Worker: d.StaffTokenMailWorker,
		},
		{
			// #613's second outbox, the email-change notice. Not nudged:
			// it goes to the old address, and nobody waits on it.
			Path:   staffEmailChangeOutboxPath,
			Door:   outbox.NotificationDoor,
			Worker: d.StaffEmailChangeWorker,
		},
		{
			// #615's vouched recovery code outbox. Nudged:
			// a person is waiting on the phone for it.
			Path:   "/api/internal/notifications/process-mfa-recovery-outbox",
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.MFARecoveryCode,
			Worker: d.MFARecoveryMailWorker,
		},
		{
			// #617's Client sign-in-link outbox, whose write site is
			// clientauth.RequestMagicLinkHandler. Nudged: the link
			// lasts 15 minutes and she is waiting for it.
			Path:   portalMagicLinkOutboxPath,
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.PortalMagicLink,
			Worker: d.PortalMagicLinkWorker,
		},
		{
			// #619's sign-in-address confirmation outbox. Nudged, for
			// the same reason as #617's above.
			Path:   portalAddressChangeOutboxPath,
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.PortalAddressChange,
			Worker: d.PortalAddressChangeWorker,
		},
		{
			// #871's Practice-deletion outbox: a day-23 reminder to every
			// current Owner and the day-30 finalization itself. No Nudge:
			// both acts are inherently weeks out, so there is nothing
			// for an ADR-0013 nudge to move earlier.
			Path:   practiceDeletionOutboxPath,
			Door:   outbox.NotificationDoor,
			Worker: d.PracticeDeletionWorker,
		},
		{
			// #1381's one email to a Practice that started no Engagement,
			// enqueued at signup fourteen days out (ADR-0043). No Nudge:
			// Cloud Scheduler's drain fires it.
			Path:   welcomeCreditsOutboxPath,
			Door:   outbox.NotificationDoor,
			Worker: d.WelcomeCreditsWorker,
		},
		{
			// #1548's email to each Owner before a material change to the
			// Terms or the Privacy Policy, whose write site is
			// ops_publish_legal_version (#2486). No Nudge, for the same reason as
			// #871's above: the email is due 30 days or more before the
			// date it is about, so Cloud Scheduler's cadence is soon
			// enough.
			Path:   legalNoticeOutboxPath,
			Door:   outbox.NotificationDoor,
			Worker: d.LegalNoticeWorker,
		},
		{
			// #1524's private-GitHub-issue outbox, whose write sites are
			// staffauth.FeedbackHandler and clientauth.FeedbackHandler.
			// Nudged: a person just sent Feedback and the founder's own
			// triage picks it up off GitHub, not off this database.
			Path:   feedbackIssueOutboxPath,
			Door:   outbox.NotificationDoor,
			Nudge:  tasknudge.FeedbackIssue,
			Worker: d.FeedbackIssueWorker,
		},
		{
			// #3474's Claim submission, whose write site is claim.SendHandler.
			// No Door: the worker scopes each row's transaction to its own
			// Practice, and the table is platform-level like every outbox. No
			// Nudge: the Claim says Sending until the next tick, and a retry
			// waits minutes anyway.
			Path:   claimSubmissionOutboxPath,
			Door:   outbox.NotificationDoor,
			Worker: d.ClaimSubmissionWorker,
		},
		{
			// #1987's sweep: deletes every idempotency_keys row past
			// idempotency.ttl, at every Practice. Not an outbox -- it has
			// no queue -- but the drain is the one scheduled tick, so a
			// retention delete rides it, as feedback's 24-month delete
			// (#1525) rides its worker. The door is what
			// sweep_expired_idempotency_keys (00130) checks before it
			// deletes anything.
			Path:   idempotencySweepPath,
			Door:   outbox.NotificationDoor,
			Worker: idempotency.Sweeper{},
		},
		{
			// #2473's sweep, in #1987's shape: deletes every
			// webhook_arrivals row older than 90 days behind the door
			// sweep_webhook_arrivals checks. The five-minute tick is more
			// often than the daily the ticket asks for; the delete is
			// idempotent and indexed on arrived_at.
			Path:   webhookArrivalSweepPath,
			Door:   outbox.NotificationDoor,
			Worker: webhookarrival.Sweeper{},
		},
		{
			// #3176's Platform Notification to each Owner and Admin, whose
			// write site is consultation_request_receive (00187). No Nudge
			// on purpose: a family's post is no Staff member's act at a
			// screen, and the hourly cap makes a faster send pointless.
			Path:   consultationRequestOutboxPath,
			Door:   outbox.NotificationDoor,
			Worker: d.ConsultationRequestWorker,
		},
		{
			// #3176's 90-day expiry of a request nobody answered, in
			// #1987's sweep shape: no queue, the drain is the tick.
			Path:   consultationRequestExpiryPath,
			Door:   outbox.NotificationDoor,
			Worker: consultationrequest.Expirer{},
		},
		{
			// #3176's sweep of this endpoint's rate-limit counters and
			// refusals, which hold a raw IP address, after a day.
			Path:   consultationRequestBucketPath,
			Door:   outbox.NotificationDoor,
			Worker: consultationrequest.BucketSweeper{},
		},
		{
			// The issue behind a "Fix this" in ops (#4581). ops queues it, and
			// it is read once a day, so the drain is soon enough.
			Path:   questionFixOutboxPath,
			Door:   outbox.NotificationDoor,
			Worker: d.QuestionFixWorker,
		},
		{
			// #4576's and #4575's sweeps: questions after 24 months, and
			// the endpoint's rate-limit rows, which hold a raw IP address,
			// after a day.
			Path:   questionSweepPath,
			Door:   outbox.NotificationDoor,
			Worker: question.Sweeper{},
		},
		{
			// #3471: queues the 60- and 14-day reminders (ADR-0043) for each
			// Certification Statement and revalidation date inside them; the
			// staff notice outbox sends them.
			Path:   billingDateReminderPath,
			Door:   outbox.NotificationDoor,
			Worker: billingneeds.Reminders{},
		},
		{
			// #3299: queues the reminders set with an Invoice on the day each
			// is for; the Invoice notice outbox sends them.
			Path:   invoiceReminderPath,
			Door:   outbox.NotificationDoor,
			Worker: invoicereminder.Sender{},
		},
		// #4292's sweep and #4335's three, in #1987's shape: each deletes the
		// stored objects of one kind that a failed request left and no row
		// names.
		unnamedObjectSweep(d, signedPDFSweepPath, storedobject.SignedPDFs),
		unnamedObjectSweep(d, messageAttachmentSweepPath, storedobject.MessageAttachments),
		unnamedObjectSweep(d, enrollmentTaskPDFSweepPath, storedobject.EnrollmentTaskPDFs),
		unnamedObjectSweep(d, staffPictureSweepPath, storedobject.StaffPictures),
		{
			// #3995's sweep, in #1987's shape.
			Path:   sealedReadSweepPath,
			Door:   outbox.NotificationDoor,
			Worker: sealedread.Sweeper{},
		},
		{
			// #443's site rebuild, under /api/internal/site for the same
			// reason: it notifies nobody, it turns queued rebuilds into one
			// repository_dispatch.
			//
			// The one outbox with no Door. Its table is not under RLS at
			// all, so the notification door would license nothing -- and a
			// worker should not be handed a door it has no use for. This is
			// the second door shape, and the reason Door is a field rather
			// than a constant inside ProcessHandler.
			Path:   siteBuildOutboxPath,
			Nudge:  tasknudge.SiteBuild,
			Worker: d.SiteBuildWorker,
		},
	}
}

func unnamedObjectSweep(d Deps, path, prefix string) outbox.Registration {
	return outbox.Registration{Path: path, Door: outbox.NotificationDoor, Worker: storedobject.Sweeper{Store: d.Store, Prefix: prefix}}
}
