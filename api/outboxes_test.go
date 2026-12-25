package main

import (
	"reflect"
	"sort"
	"testing"

	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/tasknudge"
)

// wantOutboxPaths is every process-* endpoint the BFF serves, written out
// rather than derived, because these are not free to change: they are the
// addresses ADR-0013's Cloud Tasks nudges are aimed at, and the ones the
// runbooks tell a person to POST by hand.
//
// Cloud Scheduler is no longer among the callers that would notice a
// rename -- it calls outbox.DrainPath, and #481 replaced the hand
// provisioning that made every one of these a console entry.
var wantOutboxPaths = []string{
	billingDateReminderPath,
	claimSubmissionOutboxPath,
	consultationRequestExpiryPath,
	consultationRequestBucketPath,
	signedPDFSweepPath,
	enrollmentTaskPDFSweepPath,
	feedbackIssueOutboxPath,
	idempotencySweepPath,
	messageAttachmentSweepPath,
	"/api/internal/notifications/process-connect-nudge-outbox",
	consultationRequestOutboxPath,
	contractNoticeOutboxPath,
	"/api/internal/notifications/process-coverage-gap-outbox",
	disputeAlertOutboxPath,
	doulaPickNoticeOutboxPath,
	"/api/internal/notifications/process-engagement-request-outbox",
	"/api/internal/notifications/process-invoice-notice-outbox",
	legalNoticeOutboxPath,
	"/api/internal/notifications/process-low-credit-outbox",
	"/api/internal/notifications/process-mfa-recovery-outbox",
	"/api/internal/notifications/process-offer-outbox",
	"/api/internal/notifications/process-outbox",
	"/api/internal/notifications/process-payment-outbox",
	"/api/internal/notifications/process-payout-outbox",
	portalAddressChangeOutboxPath,
	portalMagicLinkOutboxPath,
	practiceDeletionOutboxPath,
	"/api/internal/notifications/process-session-notice-outbox",
	staffEmailChangeOutboxPath,
	"/api/internal/notifications/process-staff-invite-outbox",
	"/api/internal/notifications/process-staff-notice-outbox",
	staffTokenMailOutboxPath,
	superbillNoticeOutboxPath,
	visitRequestNoticeOutboxPath,
	welcomeCreditsOutboxPath,
	questionFixOutboxPath,
	questionSweepPath,
	sealedReadSweepPath,
	siteBuildOutboxPath,
	staffPictureSweepPath,
	webhookArrivalSweepPath,
}

func TestOutboxRegistrations_ServeTheProvisionedPaths(t *testing.T) {
	got := make([]string, 0, len(wantOutboxPaths))
	for _, reg := range outboxRegistrations(testDeps()) {
		got = append(got, reg.Path)
	}
	sort.Strings(got)

	if !reflect.DeepEqual(got, wantOutboxPaths) {
		t.Errorf("outbox paths = %v, want %v", got, wantOutboxPaths)
	}
}

// TestOutboxRegistrations_EveryOneCarriesAWorker guards the failure a
// list of near-identical entries invites: a new outbox added with its
// path and nudge filled in and its Worker left at nil, which would mount
// an endpoint that panics on the first Scheduler tick.
func TestOutboxRegistrations_EveryOneCarriesAWorker(t *testing.T) {
	for _, reg := range outboxRegistrations(testDeps()) {
		if reg.Worker == nil {
			t.Errorf("%s has no Worker", reg.Path)
		}
	}
}

// TestOutboxRegistrations_MailingOutboxesOpenTheNotificationDoor pins the
// one deliberate exception: every outbox that mails somebody needs the
// door that licenses its recipient SELECT policies, and #443's site
// rebuild is the only one whose table is not under RLS at all.
func TestOutboxRegistrations_MailingOutboxesOpenTheNotificationDoor(t *testing.T) {
	for _, reg := range outboxRegistrations(testDeps()) {
		switch {
		case reg.Path == siteBuildOutboxPath && reg.Door != "":
			t.Errorf("%s opens door %q, want none -- its table is not under RLS", reg.Path, reg.Door)
		case reg.Path != siteBuildOutboxPath && reg.Door != outbox.NotificationDoor:
			t.Errorf("%s opens door %q, want %q", reg.Path, reg.Door, outbox.NotificationDoor)
		}
	}
}

// TestOutboxRegistrations_NudgeTargetsAreDistinct proves no two outboxes
// claim the same ADR-0013 task type -- which NudgePaths would resolve by
// silently dropping one, sending that outbox's nudges to the other's
// endpoint.
func TestOutboxRegistrations_NudgeTargetsAreDistinct(t *testing.T) {
	seen := map[tasknudge.OutboxType]string{}
	for _, reg := range outboxRegistrations(testDeps()) {
		if reg.Nudge == "" {
			continue
		}
		if other, dup := seen[reg.Nudge]; dup {
			t.Errorf("%s and %s both claim nudge type %q", other, reg.Path, reg.Nudge)
		}
		seen[reg.Nudge] = reg.Path
	}
}

// TestOutboxRegistrations_OnlyTheAuthMailOutboxesAreUnnudged pins #613's
// decision that its two outboxes ride ADR-0010's plain delay, #617's
// magic-link and #619's address-confirmation outboxes joining them for
// the same reason, and #871's Practice-deletion outbox joining them
// because both its acts are inherently weeks out, and #1987's
// idempotency sweep because a row is due for deletion 48 hours after
// it was written and nobody waits on that, and #1381's welcome-credits
// email because its fire time is fourteen days out, and #2951's Contract notices
// like the void notices to Staff, and #4320's dispute alert because the
// bank's deadline is days away, rather than letting some
// other later outbox quietly join by leaving Nudge blank.
func TestOutboxRegistrations_OnlyTheAuthMailOutboxesAreUnnudged(t *testing.T) {
	var unnudged []string
	for _, reg := range outboxRegistrations(testDeps()) {
		if reg.Nudge == "" {
			unnudged = append(unnudged, reg.Path)
		}
	}
	sort.Strings(unnudged)

	want := []string{
		staffEmailChangeOutboxPath, staffTokenMailOutboxPath,
		portalMagicLinkOutboxPath, portalAddressChangeOutboxPath,
		practiceDeletionOutboxPath, legalNoticeOutboxPath,
		idempotencySweepPath, welcomeCreditsOutboxPath, contractNoticeOutboxPath,
		superbillNoticeOutboxPath, visitRequestNoticeOutboxPath, doulaPickNoticeOutboxPath, claimSubmissionOutboxPath,
		webhookArrivalSweepPath, consultationRequestOutboxPath, consultationRequestExpiryPath, consultationRequestBucketPath, questionFixOutboxPath, questionSweepPath,
		billingDateReminderPath, signedPDFSweepPath,
		messageAttachmentSweepPath, enrollmentTaskPDFSweepPath, staffPictureSweepPath, disputeAlertOutboxPath, sealedReadSweepPath,
	}
	sort.Strings(want)
	if !reflect.DeepEqual(unnudged, want) {
		t.Errorf("un-nudged outboxes = %v, want %v", unnudged, want)
	}
}

// TestNudgePaths_CoversEveryNudgeTypeTasknudgeDeclares is the guarantee
// tasknudge's own endpointPath map used to carry: a tasknudge.OutboxType
// constant with nowhere to point is a nudge that fails at runtime, and
// the map is now built from the registrations rather than maintained
// beside them.
func TestNudgePaths_CoversEveryNudgeTypeTasknudgeDeclares(t *testing.T) {
	paths := outbox.NudgePaths(outboxRegistrations(testDeps()))

	for _, outboxType := range []tasknudge.OutboxType{
		tasknudge.PortalInvite,
		tasknudge.LowCredit,
		tasknudge.Payout,
		tasknudge.PaymentReceived,
		tasknudge.SessionNotice,
		tasknudge.StaffInvite,
		tasknudge.EngagementOffer,
		tasknudge.EngagementRequest,
		tasknudge.SiteBuild,
		tasknudge.MFARecoveryCode,
		tasknudge.FeedbackIssue,
		tasknudge.StaffNotice,
		tasknudge.InvoiceNotice,
	} {
		if paths[outboxType] == "" {
			t.Errorf("nudge type %q has no endpoint", outboxType)
		}
	}
}
