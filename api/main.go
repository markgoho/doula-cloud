// Command doula-cloud-api runs the Go BFF.
package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	// Registers the "pgx" driver with database/sql; never referenced by name.
	_ "github.com/jackc/pgx/v5/stdlib"

	cloudtasks "cloud.google.com/go/cloudtasks/apiv2"
	"cloud.google.com/go/storage"

	"doula-cloud/api/internal/authmail"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clientip"
	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/contractnotice"
	"doula-cloud/api/internal/dbpool"
	"doula-cloud/api/internal/doulapick"
	"doula-cloud/api/internal/engagementrequest"
	"doula-cloud/api/internal/feedback"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/invoicenotice"
	"doula-cloud/api/internal/legalnotice"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/mailsuppress"
	"doula-cloud/api/internal/mfarecoverymail"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/practicedeletion"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/question"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/sessionnotice"
	"doula-cloud/api/internal/sitebuild"
	"doula-cloud/api/internal/stackswitch"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/staffinvite"
	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/staticweb"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/superbillnotice"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/visitrequest"
	"doula-cloud/api/internal/website"
	"doula-cloud/api/internal/welcomecredits"
)

func resolvePort() string {
	if port := os.Getenv("PORT"); port != "" {
		return port
	}
	return "8080"
}

// resolveExpectedOrigins reads the comma-separated EXPECTED_ORIGINS env
// var into the origins csrf.Wrap treats as same-site. A list, not a
// single value, because the local stack (app/e2e/stack.ts) runs one BFF
// process behind two different front-end origins depending on which
// caller started it -- `vite dev` (local development) and `vite
// preview` (the Playwright stack) -- and both need to pass. Production
// sets exactly one, the Firebase Hosting site's own origin (see #139).
// Unset resolves to an empty list, which rejects every state-changing
// request that carries an Origin header -- fail closed rather than
// silently accepting any origin if this is ever left unconfigured.
func resolveExpectedOrigins() []string {
	raw := os.Getenv("EXPECTED_ORIGINS")
	if raw == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	origins := make([]string, 0, len(parts))
	for _, part := range parts {
		if origin := strings.TrimSpace(part); origin != "" {
			origins = append(origins, origin)
		}
	}
	return origins
}

// resolvePublicOrigins reads the comma-separated PUBLIC_ORIGINS env var
// into the origins csrf.WrapWithPublic accepts for /api/public/ and for
// nothing else (ADR-0070). Unset is the marketing site itself,
// https://doula.cloud, which is what every deployed environment wants, so
// nothing sets it there; a local run of the site sets it to the site's own
// dev origin. It is never added to EXPECTED_ORIGINS.
func resolvePublicOrigins() []string {
	raw := os.Getenv("PUBLIC_ORIGINS")
	if raw == "" {
		return []string{website.SiteBaseURL}
	}
	var origins []string
	for part := range strings.SplitSeq(raw, ",") {
		if origin := strings.TrimSpace(part); origin != "" {
			origins = append(origins, origin)
		}
	}
	return origins
}

// internalGuard builds the boundary on /api/internal/** (ADR-0037) from
// the environment. getenv is a parameter rather than os.Getenv directly
// so the wiring itself is testable -- what a service is willing to
// accept as an internal caller is worth an assertion, not a read-through.
//
// INTERNAL_OIDC_AUDIENCE is the Cloud Run service's own base URL and
// INTERNAL_OIDC_CALLERS the comma-separated service accounts whose
// tokens are accepted. NOTIFICATION_WORKER_SECRET is the end-to-end
// stack's and a local run's mechanism, and is deliberately unset on
// Cloud Run: unset means the header is refused outright.
func internalGuard(getenv func(string) string) *internalauth.Guard {
	return internalauth.New(internalauth.Config{
		Audience: getenv("INTERNAL_OIDC_AUDIENCE"),
		Callers:  strings.Split(getenv("INTERNAL_OIDC_CALLERS"), ","),
		Validate: internalauth.GoogleValidator,
		Secret:   getenv("NOTIFICATION_WORKER_SECRET"),
	})
}

// internalCallerAuth is the other side of the same boundary: how this
// service's own Cloud Tasks nudges identify themselves when they call
// back in. INTERNAL_OIDC_SERVICE_ACCOUNT names the identity Cloud Tasks
// mints a token for, and it is the same account INTERNAL_OIDC_CALLERS
// allowlists -- doula-api nudging itself.
func internalCallerAuth(getenv func(string) string) tasknudge.CallerAuth {
	return tasknudge.CallerAuth{
		ServiceAccount: getenv("INTERNAL_OIDC_SERVICE_ACCOUNT"),
		Audience:       getenv("INTERNAL_OIDC_AUDIENCE"),
		Secret:         getenv("NOTIFICATION_WORKER_SECRET"),
	}
}

func main() {
	port := resolvePort()

	// coverage:ignore reason: main's wiring; clientip's own tests cover the address parsing
	clientip.SetLoadBalancerAddress(os.Getenv("LOAD_BALANCER_IP"))

	// coverage:ignore reason: main's wiring; stripemode's own tests cover every refusal
	stripeAccounts, err := stripemode.LoadAccounts(os.Getenv)
	if err != nil {
		// coverage:ignore reason: main's wiring; stripemode's own tests cover every refusal
		log.Fatalf("stripe: %v", err)
	}

	// coverage:ignore reason: main's wiring; clearinghouse's own tests cover every refusal
	clearinghouseConfig, err := clearinghouse.Load(os.Getenv)
	if err != nil {
		// coverage:ignore reason: main's wiring; clearinghouse's own tests cover every refusal
		log.Fatalf("clearinghouse: %v", err)
	}
	// coverage:ignore reason: constructs the real clearinghouse client, not exercised by unit tests
	clearinghouseClient := clearinghouse.NewClient(clearinghouseConfig, nil)

	// coverage:ignore reason: requires a real DATABASE_URL and network access, not exercised by unit tests
	db, err := dbpool.Open(os.Getenv("DATABASE_URL"))
	if err != nil {
		// coverage:ignore reason: requires a real DATABASE_URL and network access, not exercised by unit tests
		log.Fatalf("open db: %v", err)
	}
	dbpool.Apply(db)

	// now is #773's Clock seam, wired once here and threaded to every
	// worker that already carried its own Now field, plus Deps.Now,
	// which routes() seeds into every request's context (clock.Middleware).
	// It is clock.Real everywhere but the end-to-end stack, where it
	// follows sim.offset_row (#1833); stackswitch refuses to start the
	// process when that switch is set anywhere else.
	//
	// coverage:ignore reason: main's wiring; stackswitch's own tests cover both switches and the gate
	now, _, err := stackswitch.Clock(context.Background(), os.Getenv, db)
	if err != nil {
		// coverage:ignore reason: main's wiring; stackswitch's own tests cover the refusal
		log.Fatalf("clock: %v", err)
	}
	// legalHistory is the shipped Terms and Privacy Policy, or on the
	// end-to-end stack a copy with a version appended (#1833), so a spec
	// can publish a material version. Every reader of the history reads
	// this one: publish, the email before a change, the agreement gate,
	// signup's record and the price of a Credit.
	//
	// coverage:ignore reason: main's wiring; stackswitch's own tests cover both switches and the gate
	legalHistory, err := stackswitch.Legal(context.Background(), os.Getenv, db, legalDocuments)
	if err != nil {
		// coverage:ignore reason: main's wiring; stackswitch's own tests cover the refusal
		log.Fatalf("legal history: %v", err)
	}
	staffauth.AgreementDocuments = legalHistory
	// addressScale is 1 everywhere but the end-to-end stack, where every
	// request arrives from one loopback address and a single pass of the
	// suite spends a per-address rate-limit cap many times over (#1858).
	//
	// coverage:ignore reason: main's wiring; stackswitch's own tests cover the switch and the gate
	addressScale, err := stackswitch.AddressScale(context.Background(), os.Getenv, db)
	if err != nil {
		// coverage:ignore reason: main's wiring; stackswitch's own tests cover the refusal
		log.Fatalf("address rate-limit scale: %v", err)
	}
	ratelimit.SetAddressScale(addressScale)
	// coverage:ignore reason: main's wiring; stackswitch's own tests cover the switch and the gate
	if _, err := stackswitch.IDs(context.Background(), os.Getenv, db); err != nil {
		// coverage:ignore reason: main's wiring; stackswitch's own tests cover the refusal
		log.Fatalf("repeatable ids: %v", err)
	}

	// coverage:ignore reason: requires real GCP credentials and network access, not exercised by unit tests
	verifier, err := authn.NewFirebaseVerifier(context.Background(), os.Getenv("GCP_PROJECT_ID"))
	if err != nil {
		// coverage:ignore reason: requires real GCP credentials and network access, not exercised by unit tests
		log.Fatalf("init verifier: %v", err)
	}

	// WithJSONReads: the client's default Reader downloads via the XML API
	// (a bare GET at the bucket/object path), which fake-gcs-server's e2e
	// stack never serves -- confirmed by #318's Contract-lifecycle spec,
	// the suite's first exercise of this read path at all: Put succeeded
	// and the object was genuinely there (Attrs and List both found it),
	// but NewReader still 404'd until reads went through the JSON media
	// endpoint instead. Real GCS serves both, so this only ever mattered
	// for the emulator.
	// coverage:ignore reason: requires real GCP credentials and network access, not exercised by unit tests
	gcsClient, err := storage.NewClient(context.Background(), storage.WithJSONReads())
	if err != nil {
		// coverage:ignore reason: requires real GCP credentials and network access, not exercised by unit tests
		log.Fatalf("init GCS client: %v", err)
	}
	// coverage:ignore reason: requires real GCP credentials and network access, not exercised by unit tests
	store := objectstore.NewGCSStore(gcsClient, os.Getenv("GCS_ATTACHMENTS_BUCKET"))

	// coverage:ignore reason: constructs the real Web Push client, not exercised by unit tests
	pusher := push.NewVAPIDPusher(os.Getenv("VAPID_PUBLIC_KEY"), os.Getenv("VAPID_PRIVATE_KEY"), os.Getenv("VAPID_SUBSCRIBER"))

	// coverage:ignore reason: constructs the real Stripe clients, not exercised by unit tests
	stripeClient := stripemode.Pair[billing.StripeClient]{
		Main:    billing.NewStripeAPIClient(stripeAccounts.APIKeys.Main, stripeAccounts.CreditPriceIDs.Main, os.Getenv("APP_BASE_URL")),
		Testing: billing.NewStripeAPIClient(stripeAccounts.APIKeys.Testing, stripeAccounts.CreditPriceIDs.Testing, os.Getenv("APP_BASE_URL")),
	}

	// coverage:ignore reason: constructs the real Stripe clients, not exercised by unit tests
	paymentsClient, err := stackswitch.ConnectedAccounts(context.Background(), os.Getenv, db, stripemode.Pair[payments.Client]{
		Main:    payments.NewStripeAPIClient(stripeAccounts.APIKeys.Main, os.Getenv("APP_BASE_URL")),
		Testing: payments.NewStripeAPIClient(stripeAccounts.APIKeys.Testing, os.Getenv("APP_BASE_URL")),
	})
	if err != nil {
		// coverage:ignore reason: main's wiring; stackswitch's own tests cover the refusal
		log.Fatalf("connected accounts: %v", err)
	}

	// All eleven mail kinds (#733 counted them; this comment said eight)
	// share one Mailgun domain/credential and one APP_BASE_URL, so they
	// share one Sender construction and the two From/ReplyTo identities
	// ADR-0011 defines -- minting eleven otherwise identical Mailgun
	// senders bought nothing.
	//
	// coverage:ignore reason: constructs the real Mailgun-backed sender, not exercised by unit tests
	mailgunDomain := os.Getenv("MAILGUN_DOMAIN")
	// coverage:ignore reason: constructs the real Mailgun-backed sender, not exercised by unit tests
	mailgunAPI := mail.NewMailgunSender(os.Getenv("MAILGUN_API_KEY"), mailgunDomain)
	// MAILGUN_API_BASE points the same sender at something other than
	// api.mailgun.net. Unset everywhere a real person receives mail --
	// local, CI and Cloud Run all leave it alone and keep
	// mail.NewMailgunSender's default (docs/environment.md). The e2e
	// stack and a simulation run set it to the sandbox mailbox
	// (app/e2e/mailbox.ts, #764), which speaks Mailgun's /messages
	// endpoint and holds what it is sent instead of delivering it.
	// MailgunSender.BaseURL is the seam its own httptest tests already
	// use; this only exposes it to the environment. It moves #744's
	// BounceClearer with it, which is the point -- both halves of the
	// vendor relationship reach the same place.
	//
	// coverage:ignore reason: constructs the real Mailgun-backed sender, not exercised by unit tests
	if base := os.Getenv("MAILGUN_API_BASE"); base != "" {
		mailgunAPI.BaseURL = base
	}
	// coverage:ignore reason: constructs the real Mailgun-backed sender, not exercised by unit tests
	// ADR-0029's suppression guard wraps that one Sender once, so every
	// mail kind gets it without knowing it exists: a complained or
	// hard-bounced address is refused here with mail.ErrSuppressed, and
	// outbox.Worker dead-letters the row instead of retrying an address
	// Mailgun would decline server-side anyway.
	//
	// coverage:ignore reason: constructs the real Mailgun-backed sender, not exercised by unit tests
	mailgunSender := mailsuppress.Sender{Inner: mailgunAPI, DB: db}
	appBaseURL := os.Getenv("APP_BASE_URL")
	notificationsFrom := "DoulaCloud <notifications@" + mailgunDomain + ">"
	// Platform voice (ADR-0011): a monitored inbox, not noreply -- every
	// kind except the Client portal invite below, which is Practice
	// voice.
	supportReplyTo := "support@" + mailgunDomain

	// #839: one Mailer built once, instead of the same five fields
	// {Sender, Now, AppBaseURL, From, ReplyTo} copied into thirteen
	// worker literals by hand. platformMailer is Platform voice
	// (ADR-0009/ADR-0011); practiceVoiceMailer is the one derived copy,
	// swapping in the Client portal invite's noreply@ ReplyTo -- the only
	// kinds that speak Practice voice: the invite and the Contract notices.
	platformMailer := outbox.Mailer{
		Sender: mailgunSender, Now: now, AppBaseURL: appBaseURL,
		From: notificationsFrom, ReplyTo: supportReplyTo,
	}
	practiceVoiceMailer := platformMailer
	practiceVoiceMailer.ReplyTo = "noreply@" + mailgunDomain

	outboxWorker := portalinvite.NewWorker(practiceVoiceMailer)
	lowCreditOutboxWorker := billing.Worker{Mailer: platformMailer}
	disputeAlertWorker := billing.NewDisputeAlertWorker(platformMailer, os.Getenv("OPS_BASE_URL"))
	payoutOutboxWorker := payments.Worker{Mailer: platformMailer}
	connectNudgeOutboxWorker := payments.ConnectNudgeWorker{Mailer: platformMailer}
	gapNoticeOutboxWorker := oncall.GapNoticeWorker{Mailer: platformMailer}
	paymentOutboxWorker := payments.PaymentReceivedWorker{Mailer: platformMailer}
	sessionNoticeOutboxWorker := sessionnotice.NewWorker(platformMailer)
	staffInviteOutboxWorker := staffinvite.NewWorker(platformMailer)
	offerOutboxWorker := offer.Worker{Mailer: platformMailer}
	staffNoticeOutboxWorker := staffnotice.NewWorker(platformMailer)
	contractNoticeOutboxWorker := contractnotice.NewWorker(practiceVoiceMailer)
	superbillNoticeOutboxWorker := superbillnotice.NewWorker(practiceVoiceMailer)
	invoiceNoticeOutboxWorker := invoicenotice.NewWorker(practiceVoiceMailer)
	visitRequestNoticeOutboxWorker := visitrequest.NewWorker(practiceVoiceMailer)
	doulaPickNoticeOutboxWorker := doulapick.NewWorker(practiceVoiceMailer)
	consultationRequestOutboxWorker := consultationrequest.NewNotifyWorker(platformMailer)
	engagementRequestOutboxWorker := engagementrequest.NewWorker(platformMailer)
	// #613: verification/reset mail resolves its recipient live via the
	// Admin SDK (verifier also satisfies authn.AccountManager) rather
	// than joining `staff`, per authmail's own package doc.
	staffTokenMailOutboxWorker := authmail.NewTokenMailWorker(platformMailer, verifier)
	staffEmailChangeOutboxWorker := authmail.NewEmailChangeWorker(platformMailer)
	// #615: the vouched recovery code's recipient (the vouching
	// Owner) resolves live via the Admin SDK, same reasoning as
	// staffTokenMailOutboxWorker above.
	mfaRecoveryMailOutboxWorker := mfarecoverymail.NewWorker(platformMailer, verifier)
	// #617: the sign-in link's recipient resolves with a plain join
	// against portal_accounts, not the Admin SDK -- unlike
	// staffTokenMailOutboxWorker above, this worker holds no Accounts.
	portalMagicLinkOutboxWorker := clientauth.NewMagicLinkWorker(platformMailer)
	// #619: the confirmation mail's recipient resolves to nothing at all
	// -- the address is on the outbox row, because it is the one address
	// portal_accounts does not yet hold.
	portalAddressChangeOutboxWorker := clientauth.NewAddressChangeWorker(platformMailer)
	// #871: the day-23 reminder mails every current Owner, Platform
	// voice, the same voice every other Practice-wide Notification here
	// speaks.
	practiceDeletionOutboxWorker := practicedeletion.Worker{Mailer: platformMailer}
	// #1381: ADR-0011's shared Platform identity, a transactional message
	// about an account she opened.
	welcomeCreditsOutboxWorker := welcomecredits.Worker{Mailer: platformMailer}
	// #1548: the email before a material change to the Terms or the
	// Privacy Policy, Platform voice, so a reply asking for a refund
	// reaches support@.
	legalNoticeOutboxWorker := legalnotice.NewWorker(platformMailer, legalHistory)

	// #443. The HTTP client is shared by both and is deliberately
	// short-timeout: a probe is a CDN fetch of a static file, and a
	// dispatch is one small POST -- neither has any business waiting
	// long enough to hold the sweep open.
	siteHTTP := &http.Client{Timeout: 10 * time.Second}
	siteBuildWorker := sitebuild.Worker{
		Dispatcher: sitebuild.GitHubDispatcher{
			Client: siteHTTP,
			// Trimmed, because this arrives from Secret Manager and a
			// secret written with a here-string or an editor carries a
			// trailing newline nobody can see. Go refuses a header value
			// containing one outright -- so the deploy would stop firing
			// on a credential that is otherwise perfectly good, and the
			// only symptom would be Practice pages that never leave
			// pending. Cost of trimming: nothing. A token has no
			// meaningful leading or trailing whitespace.
			Token: strings.TrimSpace(os.Getenv("GITHUB_DISPATCH_TOKEN")),
		},
		Now: now,
	}
	pageVerifier := sitebuild.Verifier{
		// The same constant #442 hands Stripe, so the address probed is
		// by construction the address Stripe was told about.
		Prober: sitebuild.HTTPProber{Client: siteHTTP, BaseURL: website.SiteBaseURL},
		Now:    now,
	}

	// #1524, #1500's resolution: a fake IssueCreator wherever
	// GITHUB_FEEDBACK_TOKEN is unset -- locally and in CI alike, since
	// neither carries this credential (docs/environment.md) -- so the
	// worker never reaches the real GitHub API without one. The real
	// GitHubIssueCreator is otherwise wired unconditionally, the same
	// shape sitebuild.GitHubDispatcher takes for GITHUB_DISPATCH_TOKEN,
	// once a human has attached the token on Deployed.
	var issueCreator feedback.IssueCreator = feedback.NewFakeIssueCreator()
	if token := strings.TrimSpace(os.Getenv("GITHUB_FEEDBACK_TOKEN")); token != "" {
		// coverage:ignore reason: constructs the real GitHub-backed issue creator, not exercised by unit tests
		issueCreator = feedback.GitHubIssueCreator{
			Client: siteHTTP,
			Token:  token,
			Repo:   os.Getenv("GITHUB_FEEDBACK_REPO"),
		}
	}
	// coverage:ignore reason: wires the real Deps struct main() serves from, not exercised by unit tests -- routes()/testDeps() in main_test.go exercise the route table itself
	feedbackIssueWorker := feedback.IssueWorker{
		Creator:    issueCreator,
		OpsBaseURL: os.Getenv("OPS_BASE_URL"),
		Now:        now,
	}

	// Built before the nudge enqueuer, because the enqueuer is told where
	// every nudged outbox is served and that comes from this value's own
	// registrations. NudgeEnqueuer is the one field filled in afterwards.
	deps := Deps{
		Verifier:       verifier,
		AccountManager: verifier,
		DB:             db,
		Store:          store,
		Pusher:         pusher,

		StripeClient:  stripeClient,
		StripeWebhook: stripemode.Webhook{Secrets: stripeAccounts.PurchaseSecrets, Modes: stripeAccounts.Modes},

		PaymentsClient:         paymentsClient,
		StripePublishableKeys:  stripeAccounts.PublishableKeys,
		PaymentsWebhook:        stripemode.Webhook{Secrets: stripeAccounts.ConnectSecrets, Modes: stripeAccounts.Modes},
		PaymentsAccountWebhook: stripemode.Webhook{Secrets: stripeAccounts.AccountSecrets, Modes: stripeAccounts.Modes},

		MailgunWebhookSigningKey: os.Getenv("MAILGUN_WEBHOOK_SIGNING_KEY"),

		// coverage:ignore reason: constructs the real clearinghouse client, not exercised by unit tests
		Clearinghouse:              clearinghouseClient,
		ClearinghouseWebhookSecret: clearinghouseConfig.WebhookSecret,
		ClearinghouseMode:          clearinghouseConfig.Mode,
		ClearinghouseEvents:        clearinghouse.NewRegistry(),
		// A model has 20 seconds, which its call's own deadline holds; the
		// client's is behind it.
		QuestionSources: question.LoadSources(os.Getenv, siteHTTP),
		QuestionModel:   question.LoadModel(os.Getenv, &http.Client{Timeout: 30 * time.Second}),
		// The raw Mailgun client, not mailgunSender: clearing a bounce is
		// the one call that must reach past ADR-0029's own guard.
		BounceClearer: mailgunAPI,
		InternalAuth:  internalGuard(os.Getenv),

		PortalInviteWorker:        outboxWorker,
		LowCreditWorker:           lowCreditOutboxWorker,
		DisputeAlertWorker:        disputeAlertWorker,
		PayoutWorker:              payoutOutboxWorker,
		ConnectNudgeWorker:        connectNudgeOutboxWorker,
		GapNoticeWorker:           gapNoticeOutboxWorker,
		PaymentReceivedWorker:     paymentOutboxWorker,
		SessionNoticeWorker:       sessionNoticeOutboxWorker,
		StaffInviteWorker:         staffInviteOutboxWorker,
		OfferWorker:               offerOutboxWorker,
		StaffNoticeWorker:         staffNoticeOutboxWorker,
		ContractNoticeWorker:      contractNoticeOutboxWorker,
		SuperbillNoticeWorker:     superbillNoticeOutboxWorker,
		InvoiceNoticeWorker:       invoiceNoticeOutboxWorker,
		VisitRequestNoticeWorker:  visitRequestNoticeOutboxWorker,
		DoulaPickNoticeWorker:     doulaPickNoticeOutboxWorker,
		ConsultationRequestWorker: consultationRequestOutboxWorker,
		EngagementRequestWorker:   engagementRequestOutboxWorker,
		SiteBuildWorker:           siteBuildWorker,
		PageVerifier:              pageVerifier,
		StaffTokenMailWorker:      staffTokenMailOutboxWorker,
		StaffEmailChangeWorker:    staffEmailChangeOutboxWorker,
		MFARecoveryMailWorker:     mfaRecoveryMailOutboxWorker,
		PortalMagicLinkWorker:     portalMagicLinkOutboxWorker,

		PortalAddressChangeWorker: portalAddressChangeOutboxWorker,
		PracticeDeletionWorker:    practiceDeletionOutboxWorker,
		WelcomeCreditsWorker:      welcomeCreditsOutboxWorker,
		LegalNoticeWorker:         legalNoticeOutboxWorker,
		FeedbackIssueWorker:       feedbackIssueWorker,
		QuestionFixWorker:         question.FixWorker{Issues: issueCreator, OpsBaseURL: os.Getenv("OPS_BASE_URL"), Now: now},
		ClaimSubmissionWorker:     claim.Worker{Client: clearinghouseClient, Now: now},

		LegalDocuments:  legalHistory,
		ExpectedOrigins: resolveExpectedOrigins(),
		PublicOrigins:   resolvePublicOrigins(),
		Now:             now,
	}

	// ADR-0013: one shared queue nudging eleven of the thirteen outboxes
	// (outboxes.go), crossing the same boundary Cloud Scheduler does
	// rather than carrying a second credential. #613's two Staff auth mail outboxes are the two
	// left out -- that ticket accepts ADR-0010's plain delay for them, so
	// Cloud Scheduler's cadence alone is enough; see authmail's package
	// doc, and the registrations that carry no Nudge.
	//
	// NOTIFICATION_TASKS_QUEUE is unset in local dev, CI's boot smoke
	// test, and the e2e stack (see docs/environment.md) -- none of those
	// have GCP credentials for a real *cloudtasks.Client, so this only
	// constructs one when a queue is actually configured, falling back to
	// NoOpEnqueuer otherwise. Every outbox still gets Cloud Scheduler's
	// cadence regardless of which Enqueuer is wired up.
	var nudgeEnqueuer tasknudge.Enqueuer = tasknudge.NoOpEnqueuer{}
	if queue := os.Getenv("NOTIFICATION_TASKS_QUEUE"); queue != "" {
		// coverage:ignore reason: requires real GCP credentials and network access, not exercised by unit tests
		cloudTasksClient, err := cloudtasks.NewClient(context.Background())
		if err != nil {
			// coverage:ignore reason: requires real GCP credentials and network access, not exercised by unit tests
			log.Fatalf("init Cloud Tasks client: %v", err)
		}
		// The paths come from the same list the route table mounts, so a
		// nudge cannot target an endpoint the mux does not serve.
		// tasknudge used to keep its own second copy of every one.
		//
		// coverage:ignore reason: constructs the real Cloud-Tasks-backed enqueuer, not exercised by unit tests
		nudgeEnqueuer = tasknudge.NewCloudTasksEnqueuer(cloudTasksClient, queue, os.Getenv("NOTIFICATION_TASKS_TARGET_BASE_URL"), internalCallerAuth(os.Getenv), outbox.NudgePaths(outboxRegistrations(deps)))
	}
	deps.NudgeEnqueuer = nudgeEnqueuer

	handler, _, _ := routes(deps)
	// coverage:ignore reason: main's wiring; stackswitch's own tests cover the switch and the gate
	handler, err = stackswitch.ClearinghouseSeam(context.Background(), os.Getenv, db, clearinghouseClient, handler)
	if err != nil {
		// coverage:ignore reason: main's wiring; stackswitch's own tests cover the refusal
		log.Fatalf("clearinghouse seam: %v", err)
	}
	// coverage:ignore reason: main's wiring; staticweb's own tests cover MountDir
	handler = staticweb.MountDir(handler, os.Getenv("WEB_ROOT"))
	server := &http.Server{
		Addr:              ":" + port,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}

	log.Printf("listening on port %s", port)
	// coverage:ignore reason: listener startup, not exercised by unit tests
	if err := server.ListenAndServe(); err != nil {
		log.Fatal(err)
	}
}
