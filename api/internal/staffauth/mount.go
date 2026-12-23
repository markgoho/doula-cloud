package staffauth

import (
	"context"
	"database/sql"
	"net/http"
	"time"

	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/npiregistry"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/tasknudge"
)

// WriteRouter is the idempotency.Router surface Mount needs: the two
// doors a mutating Practice route can be registered through, Replayable
// and Exempt, and each one's role-declaring variant. An interface, not
// *idempotency.Router, because idempotency imports staffauth to apply
// Middleware and AttachingWrite itself -- staffauth importing idempotency
// back would cycle. *idempotency.Router satisfies this without either
// package naming the other.
//
// The gated pair arrived with #1028. Until then this interface named only
// the role-free doors, so the seven role-gated writes this package owns
// could not declare their rule at the mount even though every other
// package's could (#970, #990, #1016) -- they checked RequireOwner
// in-handler instead, where no startup panic and no registry-walking test
// can see it. The signatures are *idempotency.Router's own, so the
// routes() call site that hands the concrete router to Mount is itself
// the check that the two have not drifted.
type WriteRouter interface {
	Replayable(pattern string, attaching bool, h http.Handler)
	Exempt(pattern, reason string, attaching bool, h http.Handler)
	ReplayableGated(pattern string, attaching bool, roles []string, h http.Handler)
	ExemptGated(pattern, reason string, attaching bool, roles []string, h http.Handler)
}

// SuppressionChecker reports whether address is currently blocked from
// receiving mail (ADR-0029) -- mailsuppress.Active's own signature,
// handed in rather than called directly. mailsuppress.Mount takes a
// *GatedRouter, so this package importing mailsuppress back would cycle,
// the same reason WriteRouter above exists.
type SuppressionChecker func(ctx context.Context, tx *sql.Tx, address string) (bool, error)

// OfferWithdrawer withdraws every open Offer to a Staff member at a Practice
// they are leaving, on their own act -- offer.WithdrawForDeparture, handed in
// for SuppressionChecker's reason: offer mounts on this package's router.
type OfferWithdrawer func(ctx context.Context, tx *sql.Tx, practiceID, staffID string) error

// bootstrapRules limits the once-per-person events -- signup and
// invitation acceptance -- that read a Bearer ID token via
// authn.BeginBootstrap before any session exists. BearerTokenRule bounds
// how many times one presented credential may retry the same bootstrap
// event; IPRule bounds the address minting fresh credentials to keep
// retrying it. Values are generous rather than tight: nothing has ever
// limited this endpoint before, so any finite cap is a real improvement.
// Sized above a 14-doula agency's pilot-sized onboarding burst (#602
// sizing note): several people fumbling an invite from the same
// birth-center connection in one hour must not lock each other out.
//
// The Playwright e2e suite is not inside that sizing: it runs every test
// against one shared BFF from one address, and a single pass makes more
// than 50 signups (#1858, counted in app/e2e/rateLimit.ts). The stack
// multiplies every IPRule's cap instead (stackswitch.AddressScale), and a
// repeated batch that spends even that is #1138's: the harness clears
// these counters out of its own database when it trips them. Nothing
// about this endpoint's own sizing changed for either.
var bootstrapRules = []ratelimit.Rule{
	ratelimit.BearerTokenRule(5, time.Hour),
	ratelimit.IPRule(50, time.Hour),
}

// loginRules is bootstrapRules' shape for a self-service action that
// fires more than once per person -- Identity Platform ID tokens are
// cached and reused client-side for close to an hour, so the same token
// legitimately backs more than one call.
var loginRules = []ratelimit.Rule{
	ratelimit.BearerTokenRule(30, time.Hour),
	ratelimit.IPRule(100, time.Hour),
}

// verifyRequestRules limits the signed-in "send me a fresh verification
// link" re-request and the MFA removal step-up. Generous, like
// bootstrapRules: both are low-risk self-service actions gated by a live
// session already, not a bootstrap credential someone could be minting
// fresh copies of.
var verifyRequestRules = []ratelimit.Rule{
	ratelimit.SessionCookieRule(10, time.Hour),
	ratelimit.IPRule(50, time.Hour),
}

// resetRequestRules is #602's own sizing note, reused verbatim: a public,
// pre-account endpoint keyed on the caller's own posted email address --
// "5 per address, 20 per IP, per hour". Answers identically whether or
// not the address exists (#168's account-enumeration rule).
var resetRequestRules = []ratelimit.Rule{
	ratelimit.JSONFieldRule("email", 5, time.Hour),
	ratelimit.IPRule(20, time.Hour),
}

// tokenSpendRules limits both pre-account spend endpoints (verify-email,
// password-reset): neither carries a Bearer token or a session, only the
// link's own token, so HashedJSONFieldRule's digest is the "subject"
// dimension -- repeatedly spending or guessing around one token --
// alongside IPRule for volume across many tokens.
var tokenSpendRules = []ratelimit.Rule{
	ratelimit.HashedJSONFieldRule("token", 10, time.Hour),
	ratelimit.IPRule(50, time.Hour),
}

// inviteLookupRules limits the accept screen's read of its own
// Invitation: tokenSpendRules' shape, looser per token because the screen
// reads it on every load of the link.
var inviteLookupRules = []ratelimit.Rule{
	ratelimit.HashedJSONFieldRule("inviteToken", 30, time.Hour),
	ratelimit.IPRule(100, time.Hour),
}

// mfaRecoverySpendRules is #615's AC read literally: "spend is throttled
// per account on failed attempts, not only per IP" -- a short issued
// code (8 decimal digits) read aloud over a phone call, live for 24
// hours, is brute-forceable without a per-account limit tighter than
// tokenSpendRules' 128-bit link tokens ever needed.
var mfaRecoverySpendRules = []ratelimit.Rule{
	ratelimit.HashedJSONFieldRule("email", 10, time.Hour),
	ratelimit.IPRule(50, time.Hour),
}

// pictureRules limits adding, replacing and removing a picture: each add
// decodes an image, so the cap is far below what an honest person does in
// an hour and well above a few tries at the right photograph.
var pictureRules = []ratelimit.Rule{
	ratelimit.SessionCookieRule(20, time.Hour),
	ratelimit.IPRule(100, time.Hour),
}

// credentialsRules limits saving an NPI and certification: a save can ask
// NPPES, a public service CMS runs, about one NPI.
var credentialsRules = []ratelimit.Rule{
	ratelimit.SessionCookieRule(20, time.Hour),
	ratelimit.IPRule(100, time.Hour),
}

// mfaRecoveryRotateRules limits the signed-in "show me my saved codes
// again" self-service action. Generous, like verifyRequestRules.
var mfaRecoveryRotateRules = []ratelimit.Rule{
	ratelimit.SessionCookieRule(10, time.Hour),
	ratelimit.IPRule(50, time.Hour),
}

// Mount registers every route this package owns: the Practice-scoped
// Staff roster, Membership, Invitation, session-management and MFA
// surface (behind Middleware via ir), and the routes that precede a
// Practice session entirely -- sign-up, sign-in, invitation acceptance,
// and the person-level facts (work state, email, MFA enrollment) that
// #437 and #613 keep off any one Membership (mounted directly on g,
// since there is no session yet for Middleware to establish).
func Mount(g *GatedRouter, ir WriteRouter, db *sql.DB, verifier authn.Verifier, accounts authn.AccountManager, enq tasknudge.Enqueuer, suppressed SuppressionChecker, store objectstore.ObjectStore, withdrawOffers OfferWithdrawer, registry npiregistry.Registry) {
	mountPracticeRoutes(g, ir, verifier, accounts, enq, suppressed, store)
	mountSessionRoutes(g, db, verifier, accounts, enq, store, withdrawOffers, registry)
}

// mountPracticeRoutes is the Practice-scoped half of Mount: Staff roster,
// Membership, Invitation, ending sessions, and the MFA-required switch.
func mountPracticeRoutes(g *GatedRouter, ir WriteRouter, verifier authn.Verifier, accounts authn.AccountManager, enq tasknudge.Enqueuer, suppressed SuppressionChecker, store objectstore.ObjectStore) {
	g.Get("/api/practices/{practiceId}/session", AnyStaff, PracticeSessionHandler())
	// A fellow Member's picture (#3671). Any Staff member of the Practice may
	// read it: it is drawn wherever the Member's name is, and every Member's
	// name is a thing every Staff member of the Practice already reads.
	g.Get("/api/practices/{practiceId}/staff/{staffId}/picture", AnyStaff, PracticePictureHandler(store))
	// Roles and employment type are edited together on one surface
	// (RA-G2, #261) -- ADR-0008 makes them the two halves of what a
	// person is at a Practice, so there is one endpoint, not two.
	//
	// Every roster write below is an Owner's or an Admin's (#4250, ADR-0006's
	// 2026-12-23 amendment). The mount says who may ask at all;
	// requireRosterAuthority, inside each handler, keeps the Owner role and
	// an Owner's own record for an Owner, because that depends on the target.
	ir.ExemptGated("PATCH /api/practices/{practiceId}/staff/{staffId}/membership",
		"PATCH replaces roles and employment type wholesale to the caller's given values, and records an audit event only for an axis that actually changed -- a repeated call with the same body is a no-op on both",
		false, OwnerAndAdmin, UpdateMembershipHandler())
	// The route #291 found missing: without it a roster row nobody wants
	// can never be taken off.
	ir.ExemptGated("DELETE /api/practices/{practiceId}/staff/{staffId}/membership",
		"delete; a retry after the first succeeds finds no membership row left and 404s instead of removing or recording removal twice",
		false, OwnerAndAdmin, RemoveMembershipHandler())
	ir.ReplayableGated("POST /api/practices/{practiceId}/staff/invitations", false, OwnerAndAdmin, InviteHandler(enq, suppressed))
	// Gated as the Membership PATCH above is: this decides the same two
	// facts, for a person who has not joined yet.
	ir.ExemptGated("PATCH /api/practices/{practiceId}/staff/invitations/{invitationId}/membership",
		"PATCH replaces roles and employment type wholesale to the caller's given values, and records an activity row only for a half that actually changed -- a repeated call with the same body is a no-op on both",
		false, OwnerAndAdmin, UpdateInvitationHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/staff/invitations/{invitationId}/revoke",
		"state-guarded UPDATE ... WHERE status = 'pending'; a retry after the first commit affects zero rows and 404s instead of revoking twice",
		false, OwnerAndAdmin, RevokeInvitationHandler())
	// Staff roster -- members and pending invitations both: Owner and
	// Admin only (ADR-0008's read table) -- a Doula has no reason to see
	// the full roster.
	g.Get("/api/practices/{practiceId}/staff", OwnerAndAdmin, ListStaffHandler())
	// The history behind one roster row's "Works from" value (#459). Same
	// gate as the roster it hangs off, and the same rows 00043's existing
	// policy already admits -- a reader, not a widening.
	g.Get("/api/practices/{practiceId}/staff/{staffId}/work-state-history",
		OwnerAndAdmin, ListWorkStateHistoryHandler())
	// The history behind the roster row itself (#872) -- how this person
	// came to hold these roles and this employment type. Same gate as the
	// roster, and the same rows 00051's existing policy already admits:
	// a reader for events every Membership write site has been recording
	// all along, not a widening.
	g.Get("/api/practices/{practiceId}/staff/{staffId}/membership-history",
		OwnerAndAdmin, ListMembershipHistoryHandler())
	ir.ExemptGated("DELETE /api/practices/{practiceId}/staff/{staffId}/sessions",
		"EndAllSessions ends whatever remains and no-ops once already ended, and QueueSessionRevoked's own ON CONFLICT ... WHERE status = 'pending' DO NOTHING dedupes the notification; a retry can't double-notify",
		false, OwnerAndAdmin, EndSessionsHandler(enq))
	// #615: an Owner or an Admin vouching for a locked-out colleague. Replayable, not
	// Exempt -- unlike EndSessions, a bare retry here is not a no-op: it
	// would invalidate the just-minted code (authtoken.MintCode's own
	// re-request rule) and queue a second email before the first has
	// necessarily been read.
	ir.ReplayableGated("POST /api/practices/{practiceId}/staff/{staffId}/mfa-recovery/vouch", false, OwnerAndAdmin, VouchHandler(verifier, accounts, enq))
	g.Get("/api/practices/{practiceId}/staff/{staffId}/mfa-recovery", OwnerAndAdmin, GetMFARecoveryHandler(accounts))
	// #606: the switch's pre-throw count -- how many Staff it will
	// affect, read before an Owner ever calls the PUT below. Owner-only,
	// the same population who may throw the switch at all. The switch stays
	// Owner-only because it refuses an Owner with no second factor too.
	g.Get("/api/practices/{practiceId}/mfa-required/impact", OwnerOnly, GetMFAImpactHandler(accounts))
	// A retry with the same body reads the same current value and writes
	// nothing new -- see PutMFARequiredHandler's own doc comment.
	ir.ExemptGated("PUT /api/practices/{practiceId}/mfa-required",
		"idempotent by construction: the handler reads the current value first and updates/records only when the given value actually differs from it",
		false, OwnerOnly, PutMFARequiredHandler())
	// #1533: the notice that recommends a second factor to an Owner with
	// none, after First Value, her first Invitation, and Stripe
	// connected. Owner-only: an Admin or a Doula is not shown it.
	g.Get("/api/practices/{practiceId}/second-factor-recommendation", OwnerOnly, GetSecondFactorRecommendationHandler())
	ir.ExemptGated("POST /api/practices/{practiceId}/second-factor-recommendation/close",
		"one row per (Practice, Staff, act) under a primary key, written with ON CONFLICT DO NOTHING; a retry finds its rows already there and writes nothing",
		false, OwnerOnly, CloseSecondFactorRecommendationHandler())
	// #1549 (ADR-0053): an Owner agrees, for her Practice, to a material
	// change that has started. Owner-only: nobody else is ever asked.
	ir.ExemptGated("POST /api/practices/{practiceId}/terms-agreement",
		"a press when nothing is due writes nothing, so a retry after the first press landed finds nothing due and writes no second row",
		false, OwnerOnly, AgreeToTermsHandler())
}

// mountSessionRoutes is the pre-Practice half of Mount: sign-in, sign-up,
// invitation acceptance, and the person-level facts (work state, email,
// MFA) that #437 and #613 keep off any one Membership.
//
// # Why no Client Portal session reaches any of these (#1024)
//
// ADR-0026 keeps the two populations in different identifier namespaces
// and says a Portal Account is legible only from a portal session, so a
// /api/staff/* route is not this population's to reach. Nothing here
// enforced that: `sessions` holds both populations' rows, and every
// route below fell into one of three groups, none of which was checking.
//
//   - A route that reads a session now refuses one issued in the other
//     population at the one seam that knows the answer: authn.Begin's
//     `population Tier` argument. That is the enforcement for this
//     group; each handler's own `staff` lookup stays as the backstop,
//     ADR-0026's own "the backstop is not where a saving is spent".
//   - A bootstrap route reads no session at all -- authn.BeginBootstrap
//     reads a Bearer ID token and verifies it against Identity Platform.
//     A verified uid can never carry portalaccount.Prefix, which
//     contains "_", a character outside the alphabet Identity Platform
//     mints uids from, so the credential is a Staff one by construction.
//     A live Portal cookie riding along on such a request is the
//     *eviction* question, which #816 already settled at these seams.
//   - A pre-account route reads neither a session nor a Bearer token:
//     the link's own single-purpose authtoken is the whole credential,
//     and authtoken.Mint is reached only from Staff paths, so there is
//     no Staff-only act a Portal caller could drive here at all.
//
// Which route is in which group is population_test.go's staffFamilyGroups
// table, deliberately not restated here -- a prose list of fourteen route
// names beside an enforced one would only drift from it. That test walks
// GatedRouter.Routes() and drives every route in this family with a live
// Portal session, and fails on a route mounted here that the table does
// not classify, so a new one cannot quietly rejoin the group that was not
// checking.
func mountSessionRoutes(g *GatedRouter, db *sql.DB, verifier authn.Verifier, accounts authn.AccountManager, enq tasknudge.Enqueuer, store objectstore.ObjectStore, withdrawOffers OfferWithdrawer, registry npiregistry.Registry) {
	// Not rate limited: gated by authn.Begin's own __session cookie check
	// -- there is no bootstrap window here for an attacker to spend.
	g.Write("POST /api/staff/signup",
		SignupHandler(verifier, db, enq).Through(ratelimit.Wrap(db, "staff_signup", bootstrapRules)))
	// The same signup for a person who is already signed in and belongs to
	// no Practice (#3377): the cookie is the credential, the browser holding
	// no ID token to send. Not rate limited, for the reason above.
	g.Write("POST /api/staff/practice", StartPracticeHandler(accounts, db, enq))
	g.OpenGet("/api/staff/identity",
		"answers who the signed-in identity is before it holds a Staff row or a Practice -- there is no Membership for a role declaration to be about",
		IdentityHandler(accounts, db))
	// The versions of the Terms and the Privacy Policy that have not
	// started, which the signup form names (#1824). Outside /api/staff/
	// because it reads no credential at all, so staffFamilyGroups has no
	// refusal to hold it to. Not rate limited: no input, no database.
	g.OpenGet("/api/legal/coming",
		"before any account exists -- the signup form names the coming versions of the Terms and the Privacy Policy, which /terms and /privacy already print",
		ComingVersionsHandler())
	// Not rate limited: gated by authn.Begin's own __session cookie check
	// -- there is no bootstrap window here for an attacker to spend.
	g.OpenGet("/api/staff/session",
		"lists a person's own memberships before any {practiceId} is chosen -- there is no Membership yet for a role declaration to be about",
		SessionHandler(db))
	// Where she works is a fact about the person, not about a Membership
	// (00043), so its write sits beside the session probe rather than
	// under a Practice -- no {practiceId} in the path, and no staff id
	// either, which is what makes it self-edit-only by shape (#437).
	g.Write("PUT /api/staff/work-state", UpdateWorkStateHandler(db))
	// Her name is a fact about the person too (#1537): same shape, no
	// {practiceId} and no staff id, so it is self-edit only.
	g.Write("PUT /api/staff/name", UpdateNameHandler(db))
	// Her NPI and certification are facts about the person too (#3389):
	// same shape, so self-edit only.
	g.Write("PUT /api/staff/credentials",
		UpdateCredentialsHandler(db, registry).Through(ratelimit.Wrap(db, "staff_credentials", credentialsRules)))
	g.OpenGet("/api/staff/npi-check",
		"the caller's own NPI beside the registry's entry for it, on /account before any {practiceId} is chosen -- the row is the one the session resolves to",
		OwnNPICheckHandler(db))
	// Her picture is a fact about the person too (#3671): same shape, so
	// self-edit only. PUT replaces it wholesale and DELETE of one that is
	// already gone answers the same 204, so neither needs an Idempotency-Key.
	g.Write("PUT /api/staff/picture",
		PutPictureHandler(db, store).Through(ratelimit.Wrap(db, "staff_picture", pictureRules)))
	g.Write("DELETE /api/staff/picture",
		DeletePictureHandler(db, store).Through(ratelimit.Wrap(db, "staff_picture_remove", pictureRules)))
	g.OpenGet("/api/staff/picture",
		"her own picture, for the shell's avatar and /account before any {practiceId} is chosen -- the row is the one the session resolves to",
		OwnPictureHandler(db, store))
	g.Write("POST /api/staff/accept-invite",
		AcceptInviteHandler(verifier, accounts, db, enq).Through(ratelimit.Wrap(db, "staff_accept_invite", bootstrapRules)))
	// A read, but a POST so the token rides in the body and not the URL.
	// Pre-account: the link's own token is the whole credential (#2238).
	g.Write("POST /api/staff/accept-invite/lookup",
		LookupInvitationHandler(accounts, db).Through(ratelimit.Wrap(db, "staff_accept_invite_lookup", inviteLookupRules)))
	// #613: an email address, like a work state, is a fact about the
	// person -- same "no {practiceId}, no staff id" shape as
	// UpdateWorkStateHandler above. Not rate limited: gated by
	// authn.Begin's own __session cookie check.
	g.Write("PUT /api/staff/email", ChangeEmailHandler(accounts, db))
	// The signed-in re-request AC #613 added while resolving #169: a
	// 24-hour verification link and ADR-0010's retry window are roughly
	// the same length, so this is the only way to recover from a link
	// that arrived already dead. Keyed on the session cookie
	// (ratelimit.SessionCookieRule) rather than a Bearer token -- there
	// is no bootstrap window here, the caller is already signed in.
	g.Write("POST /api/staff/verify-email/request",
		RequestVerificationHandler(db).Through(ratelimit.Wrap(db, "staff_verify_email_request", verifyRequestRules)))
	// Public and pre-account: a verification link can be opened signed
	// out of everything, so this reads no Bearer token and no session --
	// the link's own token is the whole credential.
	g.Write("POST /api/staff/verify-email",
		SpendVerificationHandler(accounts, db).Through(ratelimit.Wrap(db, "staff_verify_email", tokenSpendRules)))
	// Public and unauthenticated -- a forgotten password is, by
	// definition, no credential to present. Keyed on the request's own
	// email field (ratelimit.JSONFieldRule) since there is nothing else
	// to key on this early; answers identically whether or not the
	// address exists (#168's account-enumeration rule).
	g.Write("POST /api/staff/password-reset/request",
		RequestResetHandler(accounts, db).Through(ratelimit.Wrap(db, "staff_password_reset_request", resetRequestRules)))
	// Public and pre-account, same shape as verify-email above: the reset
	// token is the whole credential.
	g.Write("POST /api/staff/password-reset",
		SpendResetHandler(accounts, db).Through(ratelimit.Wrap(db, "staff_password_reset", tokenSpendRules)))
	// #615: the one unauthenticated endpoint for all three MFA-recovery
	// paths' spend. Public and pre-account -- a locked-out person cannot
	// sign in first (#605's sequence) -- keyed on the request's own email
	// field for #602's per-account throttle (mfaRecoverySpendRules), the
	// same shape resetRequestRules uses.
	g.Write("POST /api/staff/mfa-recovery/spend",
		SpendMFARecoveryHandler(accounts, db).Through(ratelimit.Wrap(db, "staff_mfa_recovery_spend", mfaRecoverySpendRules)))
	// Self-only, same "no {practiceId}, no staff id" shape as
	// PUT /api/staff/work-state above -- who is currently a sole Owner is
	// a fact about the person, not a Membership, and this is the only
	// path by which she ever sees a saved code's plaintext (#615).
	g.Write("POST /api/staff/mfa-recovery/saved-codes/rotate",
		RotateSavedCodesHandler(db).Through(ratelimit.Wrap(db, "staff_mfa_recovery_rotate", mfaRecoveryRotateRules)))
	// #606: enrollment is per person, not per Practice (the brief), so
	// finishing one sits beside work-state and email above, not under a
	// Practice. Rate limited with loginRules, not bootstrapRules: unlike
	// signup or invite acceptance this can fire more than once per
	// person (voluntary enrollment, a later re-enrollment after removing a
	// factor), the same "cached token reused, sign-in fires more than
	// once" reasoning loginRules exists for.
	g.Write("POST /api/staff/mfa",
		FinishEnrollmentHandler(verifier, db, enq).Through(ratelimit.Wrap(db, "staff_mfa_enroll", loginRules)))
	// Voluntary removal, guarded by RequireRecentAuth's step-up rather
	// than by rate limiting -- the same reasoning verifyRequestRules
	// gives for a low-risk, already-signed-in self-service action.
	g.Write("DELETE /api/staff/mfa",
		RemoveSecondFactorHandler(verifier, accounts, db).Through(ratelimit.Wrap(db, "staff_mfa_remove", verifyRequestRules)))
	// #892: deleting her own login. Self-only by the same shape as every
	// route above it -- no {practiceId}, no staff id, so there is no path
	// parameter that could redirect it at another person. Rate limited
	// with verifyRequestRules, the same sizing every signed-in
	// self-service act here takes: it is gated by a live session and by
	// RequireConfirmed, and it can only ever succeed once.
	g.Write("DELETE /api/staff/account",
		DeleteLoginHandler(accounts, db, store, withdrawOffers).Through(ratelimit.Wrap(db, "staff_login_delete", verifyRequestRules)))
	// #1523: any signed-in Staff member sends a piece of Feedback from
	// any screen. Same "no {practiceId}, no staff id" shape as
	// PUT /api/staff/work-state above -- a practiceId, when the sending
	// screen was under one, rides in the body and FeedbackHandler checks
	// it itself against practice_memberships.
	g.Write("POST /api/staff/feedback",
		FeedbackHandler(db, enq).Through(ratelimit.Wrap(db, "staff_feedback", feedbackRules)))
}
