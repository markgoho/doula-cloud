package main

import (
	"database/sql"
	"net/http"
	"reflect"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/csrf"
	"doula-cloud/api/internal/httpcompress"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/legal"
	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/stripemode"
)

// Deps is what doula-ops's route table needs.
type Deps struct {
	DB       *sql.DB
	Now      clock.Clock
	Verifier Verifier
	// Set only while the emulator is the identity provider.
	AcceptEmulatorFactor bool
	Origins              []string
	// Stripe is the main account's client, and the Sandbox's for a Practice
	// for testing (#4710).
	Stripe stripemode.Pair[billing.StripeClient]
	// The mode STRIPE_API_KEY is in, read from its prefix; empty with no key.
	StripeMode   stripemode.Mode
	Accounts     authn.AccountManager
	FeedbackRepo string
	Legal        []legal.Document
	// Nil reads as not connected: the Unit cost screen's GCP line has no source.
	GCPSpend spendSource
	// Nil reads as not connected: there is no read key for Stripe's own fees.
	StripeFees stripeFeeSource
	// Who may call the check; nil refuses everyone.
	Internal *internalauth.Guard
}

func (d Deps) legalHistory() []legal.Document {
	if d.Legal != nil {
		return d.Legal
	}
	return shippedLegal
}

// declaredRoute is a mounted route and the bodies its handler declares it
// answers with (ADR-0081), which is what the generated module is written from.
type declaredRoute struct {
	Method    string
	Path      string
	Responses []reflect.Type
}

type router struct {
	mux      *http.ServeMux
	routes   []string
	declared []declaredRoute
}

// handle mounts only a handler that declares its body, so a route cannot be
// added without saying what it answers with.
func handle[T any](r *router, method, path string, e apierr.Endpoint[T]) {
	pattern := method + " " + path
	r.mux.Handle(pattern, e)
	r.routes = append(r.routes, pattern)
	r.declared = append(r.declared, declaredRoute{Method: method, Path: path, Responses: e.Responses()})
}

func withSession[T any](db *sql.DB, e apierr.Endpoint[T]) apierr.Endpoint[T] {
	return e.Through(func(next http.Handler) http.Handler { return requireSession(db, next) })
}

func withStepUp[T any](db *sql.DB, action opsapi.LogAction, e apierr.Endpoint[T]) apierr.Endpoint[T] {
	return e.Through(func(next http.Handler) http.Handler { return requireStepUp(db, action, next) })
}

// There is no signup route: an operator login is made by hand in the tenant.
func routes(d Deps) (http.Handler, []string) {
	r := mount(d)
	return httpcompress.Middleware(clock.Middleware(d.Now)(csrf.Wrap(d.Origins, r.mux))), r.routes
}

func mount(d Deps) *router {
	r := &router{mux: http.NewServeMux()}
	handle(r, http.MethodGet, "/api/health", health(d.DB))
	handle(r, http.MethodPost, "/api/internal/check", check(d))
	handle(r, http.MethodPost, "/api/session", signIn(d))
	handle(r, http.MethodGet, "/api/session", withSession(d.DB, session()))
	handle(r, http.MethodDelete, "/api/session", withSession(d.DB, signOut(d.DB)))
	handle(r, http.MethodPost, "/api/session/step-up", withSession(d.DB, stepUp(d)))
	handle(r, http.MethodPost, "/api/session/passkey-challenges", passkeyChallenge(d).Through(passkeyChallengeLimit(d.DB)))
	handle(r, http.MethodPost, "/api/session/passkey", passkeySignIn(d))
	handle(r, http.MethodPost, "/api/session/step-up/passkey", withSession(d.DB, passkeyStepUp(d)))
	handle(r, http.MethodGet, "/api/passkeys", withSession(d.DB, passkeyList(d.DB)))
	handle(r, http.MethodPost, "/api/passkeys/challenges", withStepUp(d.DB, opsapi.ActPasskeyAdded, newPasskeyChallenge(d)))
	handle(r, http.MethodPost, "/api/passkeys", withStepUp(d.DB, opsapi.ActPasskeyAdded, passkeyAddAct(d)))
	handle(r, http.MethodPost, "/api/passkeys/{passkeyId}/removal", withStepUp(d.DB, opsapi.ActPasskeyRemoved, passkeyRemoveAct(d.DB)))
	handle(r, http.MethodGet, "/api/practices", withSession(d.DB, practiceList(d.DB, false)))
	handle(r, http.MethodGet, "/api/practices/deleted", withSession(d.DB, practiceList(d.DB, true)))
	handle(r, http.MethodGet, "/api/practices/dormant", withSession(d.DB, dormantList(d.DB)))
	handle(r, http.MethodGet, "/api/credits/monthly", withSession(d.DB, monthlyCredits(d.DB)))
	handle(r, http.MethodGet, "/api/credits/by-state", withSession(d.DB, salesByState(d.DB)))
	handle(r, http.MethodGet, "/api/disputes", withSession(d.DB, openDisputes(d.DB)))
	handle(r, http.MethodGet, "/api/costs/unit", withSession(d.DB, unitCost(d)))
	handle(r, http.MethodPost, "/api/costs/lines", withStepUp(d.DB, opsapi.ActCostLineRecorded, costLineAct(d.DB)))
	handle(r, http.MethodGet, "/api/clearinghouse-notices", withSession(d.DB, clearinghouseNoticeList(d.DB)))
	handle(r, http.MethodPost, "/api/clearinghouse-notices/{noticeId}/sent", withSession(d.DB, clearinghouseNoticeSentAct(d.DB)))
	handle(r, http.MethodGet, "/api/system", withSession(d.DB, systemRead(d)))
	handle(r, http.MethodGet, "/api/outbox-failures", withSession(d.DB, outboxFailureList(d.DB)))
	handle(r, http.MethodGet, "/api/outbox-failures/{outbox}/{rowId}", withSession(d.DB, outboxFailureRead(d.DB)))
	handle(r, http.MethodPost, "/api/outbox-failures/{outbox}/{rowId}/requeues", withSession(d.DB, outboxRequeueAct(d.DB)))
	handle(r, http.MethodGet, "/api/operator-log", withSession(d.DB, operatorLog(d.DB)))
	handle(r, http.MethodGet, "/api/feedback", withSession(d.DB, feedbackList(d.DB, d.FeedbackRepo)))
	handle(r, http.MethodGet, "/api/feedback/{feedbackId}", withSession(d.DB, feedbackRead(d.DB, d.FeedbackRepo)))
	handle(r, http.MethodPost, "/api/questions/search", withSession(d.DB, questionList(d.DB)))
	handle(r, http.MethodGet, "/api/questions/{questionId}", withSession(d.DB, questionRead(d.DB, d.FeedbackRepo)))
	handle(r, http.MethodPost, "/api/questions/{questionId}/marks", withSession(d.DB, questionMarkAct(d.DB)))
	handle(r, http.MethodPost, "/api/questions/{questionId}/deletion", withSession(d.DB, questionDeletionAct(d.DB)))
	handle(r, http.MethodGet, "/api/practices/{practiceId}/refund", withSession(d.DB, refundCheckRead(d.DB)))
	handle(r, http.MethodPost, "/api/practices/{practiceId}/refunds", withStepUp(d.DB, opsapi.ActRefund, refundAct(d)))
	handle(r, http.MethodGet, "/api/practices/{practiceId}/founding-grant", withSession(d.DB, foundingGrantCheckRead(d.DB)))
	handle(r, http.MethodPost, "/api/practices/{practiceId}/founding-grants", withSession(d.DB, foundingGrantAct(d.DB)))
	handle(r, http.MethodGet, "/api/practices/{practiceId}/for-testing", withSession(d.DB, forTestingCheckRead(d.DB)))
	handle(r, http.MethodPost, "/api/practices/{practiceId}/for-testing", withSession(d.DB, forTestingAct(d)))
	handle(r, http.MethodGet, "/api/practices/{practiceId}/deletion", withSession(d.DB, deletionCheckRead(d.DB)))
	handle(r, http.MethodPost, "/api/practices/{practiceId}/deletion", withSession(d.DB, deletionAct(d.DB)))
	handle(r, http.MethodPost, "/api/signup-allowlist", withSession(d.DB, signupAddressAct(d.DB)))
	handle(r, http.MethodGet, "/api/signup-gate", withSession(d.DB, signupGateRead(d.DB)))
	handle(r, http.MethodPost, "/api/signup-gate/openings", withStepUp(d.DB, opsapi.ActSignupGateOpened, signupGateOpenAct(d.DB)))
	handle(r, http.MethodGet, "/api/legal-versions", withSession(d.DB, legalVersions(d.DB, d.legalHistory())))
	handle(r, http.MethodGet, "/api/legal-versions/{document}/{version}", withSession(d.DB, legalVersionCheckRead(d.DB, d.legalHistory())))
	handle(r, http.MethodPost, "/api/legal-versions/{document}/{version}/publications", withStepUp(d.DB, opsapi.ActLegalVersionPublished, legalPublishAct(d)))
	handle(r, http.MethodGet, "/api/flags", withSession(d.DB, flagList(d.DB)))
	handle(r, http.MethodGet, "/api/flags/{flagKey}", withSession(d.DB, flagRead(d.DB)))
	handle(r, http.MethodPost, "/api/flags/{flagKey}/everyone", withStepUp(d.DB, opsapi.ActFlagEveryoneChanged, flagEveryoneAct(d.DB)))
	handle(r, http.MethodPost, "/api/flags/{flagKey}/practices", withStepUp(d.DB, opsapi.ActFlagPracticeChanged, flagPracticeAct(d.DB)))
	handle(r, http.MethodPost, "/api/flags/{flagKey}/segments", withStepUp(d.DB, opsapi.ActFlagSegmentChanged, flagSegmentAct(d.DB)))
	handle(r, http.MethodGet, "/api/segments", withSession(d.DB, segmentList(d.DB)))
	handle(r, http.MethodPost, "/api/segments", withStepUp(d.DB, opsapi.ActSegmentCreated, segmentCreateAct(d.DB)))
	handle(r, http.MethodGet, "/api/segments/{segmentId}", withSession(d.DB, segmentRead(d.DB)))
	handle(r, http.MethodPost, "/api/segments/{segmentId}/name", withStepUp(d.DB, opsapi.ActSegmentRenamed, segmentRenameAct(d.DB)))
	handle(r, http.MethodPost, "/api/segments/{segmentId}/practices", withStepUp(d.DB, opsapi.ActSegmentPracticeChanged, segmentPracticeAct(d.DB)))
	handle(r, http.MethodPost, "/api/segments/{segmentId}/deletion", withStepUp(d.DB, opsapi.ActSegmentDeleted, segmentDeleteAct(d.DB)))
	handle(r, http.MethodGet, "/api/staff", withSession(d.DB, staffLookup(d.DB)))
	handle(r, http.MethodGet, "/api/staff/{staffId}/second-factor", withSession(d.DB, secondFactorCheckRead(d.DB)))
	handle(r, http.MethodPost, "/api/staff/{staffId}/second-factor-clears", withStepUp(d.DB, opsapi.ActSecondFactorCleared, secondFactorClearAct(d)))
	handle(r, http.MethodGet, "/api/connector-key", withSession(d.DB, connectorKeyRead(d)))
	handle(r, http.MethodPost, "/api/connector-keys", withStepUp(d.DB, opsapi.ActConnectorKeyMade, connectorKeyMakeAct(d)))
	handle(r, http.MethodPost, "/api/connector-key/turn-off", withSession(d.DB, connectorKeyTurnOffAct(d)))
	// It answers in MCP's own shapes, so it declares no body for the ops app.
	r.mux.Handle("POST "+connectorPath, requireConnectorKey(d.DB, connector(d)))
	r.routes = append(r.routes, "POST "+connectorPath)
	return r
}

func health(db *sql.DB) apierr.Endpoint[opsapi.Health] {
	return apierr.Respond(func(w apierr.Reply[opsapi.Health], r *http.Request) {
		if err := db.PingContext(r.Context()); err != nil {
			apierr.WriteError(w, "The database cannot be reached.", http.StatusServiceUnavailable)
			return
		}
		w.JSON(http.StatusOK, opsapi.Health{Status: "ok"})
	})
}
