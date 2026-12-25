// Package tasknudge is ADR-0013's latency nudge on top of ADR-0010's
// outbox: after a write site queues an outbox row, it enqueues a Cloud
// Task that calls the same process-* endpoint Cloud Scheduler already
// polls, normally delivered within seconds instead of on the next
// five-minute tick. Cloud Scheduler's cadence is untouched and stays the
// durability backstop.
package tasknudge

import (
	"context"
	"log"
	"time"
)

// OutboxType names which of ADR-0010's process-* endpoints a nudge task
// should call.
type OutboxType string

// The outbox types a nudge can target (ADR-0010, ADR-0013). Where
// each one is served is not held here: the BFF's own outbox list names
// both the type and the path, and hands this package the map at
// construction (outbox.NudgePaths). A constant here with no registration
// naming it is a nudge that would fail at runtime, which is what
// TestNudgePaths_CoversEveryNudgeTypeTasknudgeDeclares checks.
const (
	PortalInvite      OutboxType = "portal-invite"
	LowCredit         OutboxType = "low-credit"
	Payout            OutboxType = "payout"
	PaymentReceived   OutboxType = "payment-received"
	SessionNotice     OutboxType = "session-notice"
	StaffInvite       OutboxType = "staff-invite"
	EngagementOffer   OutboxType = "engagement-offer"
	EngagementRequest OutboxType = "engagement-request"
	SiteBuild         OutboxType = "site-build"
	MFARecoveryCode   OutboxType = "mfa-recovery-code"
	// ConnectNudge is #917's "your Practice still has to connect Stripe"
	// mail, and the only nudge target a Staff member presses a button to
	// queue rather than a webhook or a background transition queueing it
	// (ADR-0035). Nudged for the reason MFARecoveryCode is: a colleague is
	// standing at the screen having decided this is now urgent, so five
	// minutes of Cloud Scheduler cadence is exactly the latency ADR-0013
	// exists to remove.
	ConnectNudge OutboxType = "connect-nudge"
	// CoverageGap is #1093's "a birth needs on-call cover" mail to every
	// Owner and Admin, queued by a person saving a coverage gap with
	// nobody covering it. Nudged: a hole in tonight's cover is exactly
	// the latency ADR-0013 exists to remove.
	CoverageGap OutboxType = "coverage-gap"
	// FeedbackIssue is #1524's private-GitHub-issue outbox, queued by
	// staffauth.FeedbackHandler and clientauth.FeedbackHandler. Nudged
	// like ClientErasure above: no mail, but a person is standing at the
	// screen, and Cloud Scheduler's five-minute cadence is exactly the
	// latency ADR-0013 exists to remove.
	FeedbackIssue OutboxType = "feedback-issue"
	// StaffNotice is #2267's mail to one Staff member about something
	// another person did that concerns her, first an Offer made to
	// someone already at the Practice. Nudged: an Offer expires.
	StaffNotice OutboxType = "staff-notice"
	// InvoiceNotice is #3427's mail to a Client that she has a new invoice
	// or that her card payment arrived. Nudged: a Staff member has just
	// raised the Invoice, or the Client has just paid and is waiting on
	// her receipt.
	InvoiceNotice OutboxType = "invoice-notice"
	// StaffTokenMail is the password reset and verification links (#613),
	// PortalMagicLink the Client's 15-minute sign-in link (#617), and
	// PortalAddressChange the link that confirms a new sign-in address
	// (#619). Nudged: the person who asked is waiting at the screen.
	StaffTokenMail      OutboxType = "staff-token-mail"
	PortalMagicLink     OutboxType = "portal-magic-link"
	PortalAddressChange OutboxType = "portal-address-change"
)

// delay is how long a nudge waits before it fires, per outbox type.
//
// Zero for every notification outbox, and rightly: two invitations are
// two emails, so there is nothing to gain by making the second one wait.
// #443's site rebuild is the one type where the opposite holds -- two
// Practices publishing a minute apart need one deploy between them, and
// the worker can only collapse rows that have had a moment to
// accumulate. See sitebuild.CoalesceWindow for the number and the
// reasoning behind it; it is repeated here rather than imported because
// tasknudge is imported by every write site and must not pull a worker
// package in behind it.
var delay = map[OutboxType]time.Duration{
	SiteBuild: 90 * time.Second,
}

// Delay reports how long a nudge for outboxType waits before firing.
// Zero means immediately, which is every type but one.
func Delay(outboxType OutboxType) time.Duration {
	return delay[outboxType]
}

// Enqueuer enqueues a Cloud Task that nudges outboxType's process-*
// endpoint to run immediately. An error means the caller should log and
// swallow it (ADR-0013's correctness constraint) -- Cloud Scheduler's own
// cadence for that outbox is still coming regardless.
type Enqueuer interface {
	Enqueue(ctx context.Context, outboxType OutboxType) error
}

// NoOpEnqueuer is the Enqueuer main() wires up wherever no Cloud Tasks
// queue is configured (NOTIFICATION_TASKS_QUEUE unset -- local dev, CI's
// boot smoke test, and the e2e stack, none of which have GCP credentials
// available for a real *cloudtasks.Client). Every call succeeds without
// doing anything: the outbox row a write site just queued still gets
// picked up by Cloud Scheduler's cadence regardless, so there is nothing
// to log either.
type NoOpEnqueuer struct{}

// Enqueue does nothing and always succeeds.
func (NoOpEnqueuer) Enqueue(context.Context, OutboxType) error {
	return nil
}

// Fire returns a closure that enqueues a nudge for outboxType via enq,
// logging and swallowing any error rather than propagating it -- the one
// piece of behavior every write site in ADR-0013 needs identically. A
// write site that commits its own write calls the returned closure
// immediately after that commit succeeds; one that runs inside
// staffauth.Middleware's request-scoped transaction passes it to Register
// instead, so Middleware runs it only after its own commit succeeds.
//
// Deliberately no count of either group: this comment carried one, it was
// wrong by several before #917 added another Register site, and a number
// nothing checks goes stale the next time a write site is added.
func Fire(enq Enqueuer, outboxType OutboxType) func(context.Context) {
	return func(ctx context.Context) {
		if err := enq.Enqueue(ctx, outboxType); err != nil {
			log.Printf("tasknudge: enqueue nudge for %s outbox: %v", outboxType, err)
		}
	}
}
