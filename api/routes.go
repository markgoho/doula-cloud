package main

import (
	"database/sql"
	"net/http"

	"doula-cloud/api/internal/authmail"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/contractnotice"
	"doula-cloud/api/internal/csrf"
	"doula-cloud/api/internal/devicetime"
	"doula-cloud/api/internal/doulapick"
	"doula-cloud/api/internal/engagementrequest"
	"doula-cloud/api/internal/feedback"
	"doula-cloud/api/internal/httpcompress"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/invoicenotice"
	"doula-cloud/api/internal/legal"
	"doula-cloud/api/internal/legalnotice"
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
	"doula-cloud/api/internal/sessionnotice"
	"doula-cloud/api/internal/sitebuild"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/staffinvite"
	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/superbillnotice"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/visitrequest"
	"doula-cloud/api/internal/welcomecredits"
)

// Deps is everything the route table needs to build itself.
//
// A struct rather than a parameter list, and that is the whole point of
// it (#482). routes() used to take twenty-three positional arguments, so
// adding one dependency meant editing every call site -- nine of them
// across main_test.go and gate_guardrail_test.go, in files that had
// nothing to do with the feature adding it. Two sessions each adding a
// worker then conflicted in three files on lines neither cared about.
//
// As a struct, a new dependency is a new field: nothing that does not
// mention it has to change, and a test that does not exercise a worker
// simply leaves it at its zero value.
//
// Flat rather than nested. Grouping the outbox workers under a Workers
// field was considered and dropped: it would say "these are the workers"
// in the type, which nothing needs to be told, at the cost of a second
// name at every use.
//
// The workers themselves stay flat fields here for exactly that reason.
// What did move is the *route* half of an outbox -- its path, its
// Postgres door, and whether ADR-0013 nudges it -- which now lives in
// outboxes.go as one list. That is not the nesting rejected above: a
// worker is still named directly, the list adds no second name at any use
// site, and it replaces six restatements of an outbox's identity that
// previously had to agree with each other by hand.
type Deps struct {
	// Verifier checks an Identity Platform token. Tests substitute
	// authntest.Verifier.
	Verifier authn.Verifier
	// AccountManager is the Admin SDK surface #613 widens ADR-0004 into --
	// reading and writing the account records Identity Platform still
	// owns as credential store. Tests substitute authntest.FakeAccountManager.
	AccountManager authn.AccountManager
	DB             *sql.DB
	Store          objectstore.ObjectStore
	Pusher         push.Pusher

	// Each Stripe client is a pair: the main account's, and the Sandbox's for
	// a Practice for testing (#4710). Each webhook takes events from both
	// accounts and refuses one whose mode is not its account's (#2361).
	StripeClient  stripemode.Pair[billing.StripeClient]
	StripeWebhook stripemode.Webhook

	PaymentsClient stripemode.Pair[payments.Client]
	// StripePublishableKeys are the platform's public Stripe keys, one handed to the
	// portal so the Payment Element can be constructed (#1020). Public by
	// design; empty locally until set, which the Element cannot mount
	// without.
	StripePublishableKeys  stripemode.Pair[string]
	PaymentsWebhook        stripemode.Webhook
	PaymentsAccountWebhook stripemode.Webhook

	MailgunWebhookSigningKey string

	// Clearinghouse is the port to the claims clearinghouse (#3464):
	// clearinghouse.Stedi when a key is configured, the Fake locally with
	// none, and a client that fails every call as not configured on Cloud Run
	// with none. ClearinghouseEvents holds the handler for each kind of event
	// the webhook acts on; later tickets register theirs.
	Clearinghouse              clearinghouse.Client
	ClearinghouseWebhookSecret string
	ClearinghouseMode          clearinghouse.Mode
	ClearinghouseEvents        *clearinghouse.Registry

	// BounceClearer is the vendor half of #744's suppression clear --
	// mail.MailgunSender in production, mail.FakeSender in tests.
	// Separate from the Sender the outbox workers hold: those go through
	// mailsuppress.Sender's guard, and clearing is the one operation
	// that must reach past it to Mailgun's own bounce list.
	BounceClearer mailsuppress.BounceClearer

	// InternalAuth is the boundary on /api/internal/** (ADR-0037): the
	// caller identity every process-* endpoint, the drain, #443's page
	// verifier and the operator endpoints authenticate against. Nil
	// refuses every one of them.
	InternalAuth *internalauth.Guard

	// The outbox workers, one per table (ADR-0010). Named for what each
	// one processes rather than for being an outbox worker, which all of
	// them are.
	PortalInviteWorker        portalinvite.Worker
	LowCreditWorker           billing.Worker
	DisputeAlertWorker        outbox.MailWorker[string]
	PayoutWorker              payments.Worker
	ConnectNudgeWorker        payments.ConnectNudgeWorker
	GapNoticeWorker           oncall.GapNoticeWorker
	PaymentReceivedWorker     payments.PaymentReceivedWorker
	SessionNoticeWorker       sessionnotice.Worker
	StaffInviteWorker         staffinvite.Worker
	OfferWorker               offer.Worker
	StaffNoticeWorker         staffnotice.Worker
	ContractNoticeWorker      contractnotice.Worker
	SuperbillNoticeWorker     superbillnotice.Worker
	InvoiceNoticeWorker       invoicenotice.Worker
	VisitRequestNoticeWorker  visitrequest.Worker
	DoulaPickNoticeWorker     doulapick.Worker
	ConsultationRequestWorker consultationrequest.NotifyWorker
	EngagementRequestWorker   engagementrequest.Worker
	SiteBuildWorker           sitebuild.Worker
	PageVerifier              sitebuild.Verifier
	StaffTokenMailWorker      authmail.TokenMailWorker
	StaffEmailChangeWorker    authmail.EmailChangeWorker
	MFARecoveryMailWorker     mfarecoverymail.Worker
	// PortalMagicLinkWorker is #617's sign-in-link outbox.
	PortalMagicLinkWorker clientauth.MagicLinkWorker
	// PortalAddressChangeWorker is #619's sign-in-address confirmation
	// outbox -- a second worker rather than a mode of the one above,
	// because its recipient is the address the row carries, never the one
	// portal_accounts holds.
	PortalAddressChangeWorker clientauth.AddressChangeWorker
	// PracticeDeletionWorker is #871's day-23 reminder and day-30
	// finalization for a Practice deleting itself.
	PracticeDeletionWorker practicedeletion.Worker
	// WelcomeCreditsWorker is #1381's one email fourteen days after
	// signup to a Practice that started no Engagement.
	WelcomeCreditsWorker welcomecredits.Worker
	// LegalNoticeWorker is #1548's email to each Owner before a material
	// change to the Terms or the Privacy Policy takes effect.
	LegalNoticeWorker legalnotice.Worker
	// FeedbackIssueWorker is #1524's second worker that mails nobody: it
	// opens a private GitHub issue for a piece of Feedback.
	FeedbackIssueWorker feedback.IssueWorker
	// QuestionFixWorker opens the issue behind a "Fix this" in ops, with the
	// same issue client.
	QuestionFixWorker question.FixWorker
	// ClaimSubmissionWorker files a sent Claim version with the
	// clearinghouse (#3474).
	ClaimSubmissionWorker claim.Worker

	// QuestionSources and QuestionModel are what the Q&A answers from and
	// with (ADR-0085).
	QuestionSources *question.Sources
	QuestionModel   question.Model

	NudgeEnqueuer   tasknudge.Enqueuer
	ExpectedOrigins []string
	// PublicOrigins is the origin list csrf.WrapWithPublic holds for
	// /api/public/ alone (ADR-0070): the marketing site, which is not an
	// origin the app's own routes accept.
	PublicOrigins []string

	// Now is #773's Clock seam: every handler that needs the current
	// instant reads clock.Now(r.Context()) rather than calling
	// time.Now() directly, and routes() below is the one place that
	// seeds it, via clock.Middleware, so nothing downstream needs a
	// Clock parameter of its own. Nil (every test's and every route
	// table's zero value before this field existed) falls back to
	// clock.Real -- see clock.Middleware's own doc comment for why.
	Now clock.Clock

	// LegalDocuments is the version history of the Terms of Service and
	// the Privacy Policy the routes read the price of a Credit and the
	// emails from. Nil, every test's zero value and Cloud Run's, is the
	// shipped history in api/internal/legal; the end-to-end stack hands
	// main one with a version appended (stackswitch.Legal, #1833).
	LegalDocuments []legal.Document
}

// legalHistory is d.LegalDocuments, or the shipped history when unset.
func (d Deps) legalHistory() []legal.Document {
	if d.LegalDocuments != nil {
		return d.LegalDocuments
	}
	return legalDocuments
}

// termsIn is the Terms of Service in history.
func termsIn(history []legal.Document) legal.Document {
	for _, doc := range history {
		if doc.Path == legal.Terms.Path {
			return doc
		}
	}
	// coverage:ignore reason: every history holds the Terms -- the shipped one, and stackswitch.Legal's copy of it
	return legal.Terms
}

// routes builds the BFF's route table.
//
// The registrations themselves live in routes_session.go,
// routes_practice.go, routes_portal.go, routes_internal.go and
// routes_webhook.go -- one file per area, each carrying only the imports
// its own routes need. That split is not cosmetic: a single file meant
// every feature ticket appended to the same import block and the same
// route list, so unrelated work collided by construction (#482).
//
// The whole mux is wrapped in csrf.Wrap, rather than only the
// authenticated routes: the bootstrap endpoints (signup, invitation
// acceptance) are state-changing too, and both they and the Stripe
// webhook routes rely on the same "no Origin header, no rejection" rule
// -- there is no separate carve-out for either.
//
// The second return value is GatedRouter's registry of every GET it
// mounted -- main() never looks at it, but the guardrail tests in
// gate_guardrail_test.go walk it, and cross-check it against the route
// files' own source for a route that bypassed the gate entirely. The
// third is idempotency.Router's registry of every mutating route
// registerPracticeRoutes declared -- idempotency_guardrail_test.go's
// mirror of the same check, scoped to that file's routes.
func routes(d Deps) (http.Handler, []staffauth.GatedRoute, []idempotency.Route) {
	mux := http.NewServeMux()
	// GatedRouter (staffauth/gate.go) is the only door for a GET behind
	// staffauth.Middleware: Get panics at startup if a route has no role
	// declaration, so a forgotten one fails the binary rather than
	// silently opening to every Staff member (#231, #315). AnyStaff
	// declares an endpoint open to every role on purpose; a bare role
	// list names exactly who ADR-0008's read table admits.
	// The mux is handed to g here and named nowhere else. That is what
	// makes the gate the only door: a route file has no mux to reach for,
	// so bypassing the registry is a compile error rather than something a
	// test has to find by regexing this package's own source.
	g := staffauth.NewGatedRouter(mux, d.DB)
	// idempotency.Router is registerPracticeRoutes' mirror of g for its
	// mutating routes: Replayable or Exempt is the only way to register
	// one, and Exempt refuses to register without a reason.
	ir := idempotency.NewRouter(g, d.DB)

	// Every file takes g and nothing takes the mux. The last three mount
	// outside staffauth.Middleware entirely -- a Client session, a
	// scheduler, a webhook signature -- so there is no Membership for a
	// role declaration to be about; their reads say so at the mount
	// through g.OpenGet, and their writes go through g.Write, which asks
	// for no declaration but does put them in the registry.
	// registerSessionRoutes and registerPracticeRoutes both take ir:
	// staffauth.Mount, called from the former, registers its own
	// Practice-scoped routes too (#836).
	registerSessionRoutes(g, ir, d)
	registerPracticeRoutes(g, ir, d)
	registerPortalRoutes(g, ir, d)
	registerInternalRoutes(g, d)
	registerWebhookRoutes(g, d)
	registerPublicRoutes(ir, d)
	registerAssistantRoutes(g, ir, d)

	// clock.Middleware wraps the whole mux, not one route group: every
	// handler this table serves, at whatever depth, reads the same
	// per-request instant back with clock.Now(r.Context()). Wrapping
	// here, once, is what let #773 add the seam without widening
	// staffauth.Middleware, clientauth.Middleware, or the ~20 other
	// signatures between them and authn.Begin -- see api/internal/clock's
	// package doc for why that mattered.
	return httpcompress.Middleware(noStore(csrf.WrapWithPublic(d.ExpectedOrigins, d.PublicOrigins, clock.Middleware(d.Now)(devicetime.Middleware(mux))))), g.Routes(), ir.Routes()
}

// noStore marks reads only: a write is never cached, and the e2e suite
// could not read the body of a no-store write. It runs before the handler,
// so a handler that sets its own Cache-Control still wins (#3452).
func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			w.Header().Set("Cache-Control", "no-store")
		}
		next.ServeHTTP(w, r)
	})
}
