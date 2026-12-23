// Package sessionmint is #837's one session-issue seam: the ritual every
// sign-in path copied around authn.MintSession -- begin the transaction,
// run the caller's own business step, evict a live session in the other
// population (#610), mint the new one, run the caller's own post-mint
// step, commit, nudge the eviction notice, set the cookie and write the
// body.
//
// Two adapters describe the only two things that vary across the seven
// callers: which tier is being minted and whether the mint carries a
// second factor. Staff builds one from a verified ID token; Portal is
// always the same value, because a Client never carries a second factor
// (ADR-0026).
//
// It could not live in authn (authn importing sessionnotice, which
// eviction needs, would cycle back through authn) or in session
// (session already imports staffauth for staffauth.GatedRouter, and
// three of the seven callers live in staffauth). This package imports
// exactly what eviction needs and is imported by every one of the seven
// callers' packages without looping back, so eviction's own join of
// authn and sessionnotice -- evict, below -- lives here too: Issue is
// its only caller.
package sessionmint

import (
	"context"
	"database/sql"
	"net/http"
	"reflect"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/sessionnotice"
	"doula-cloud/api/internal/tasknudge"
)

// Adapter is the difference between minting a Staff session and a Portal
// Account one: which tier's rules govern eviction and lifetime, whether
// the session shows a second factor, and -- for the one caller entitled
// to it -- whether a same-tier cookie already in the browser gets
// replaced rather than left alone.
type Adapter struct {
	Tier         authn.Tier
	SecondFactor bool
	// ReplaceSameTier ends whatever live session this browser's cookie
	// already names, once #610's cross-population check has resolved,
	// when that session turns out to share Tier with the mint (a
	// cross-tier one is #610's own concern, asked about and evicted
	// there, never here). False for every adapter except mfaenroll's
	// own: see Issue's own doc comment for why generalizing this to
	// every seam is exactly the mistake it looks like it is not.
	ReplaceSameTier bool
}

// Staff builds the adapter a Staff mint uses, reading the second factor
// off the token that was verified to reach the call -- #606's decision
// 3, unchanged by this package.
func Staff(verified authn.VerifiedToken) Adapter {
	return Adapter{Tier: authn.TierStaff, SecondFactor: verified.SecondFactor}
}

// Portal is the adapter every Portal Account mint uses. A Client never
// carries a second factor: Identity Platform is Staff-only from ADR-0026
// on.
func Portal() Adapter {
	return Adapter{Tier: authn.TierPortal, SecondFactor: false}
}

// Refusal is what a Step reports when it declines to mint. It is not an
// error: an expired invitation, a dead magic link and an already-claimed
// invite are ordinary answers, not failures of the BFF.
type Refusal struct {
	Status int
	// Code names the refusal for a caller that switches on it rather
	// than matching prose. The zero value defers to
	// apierr.CodeForStatus(Status), which is what most refusals want.
	Code apierr.Code
	// Message is the body text a caller reads.
	Message string
	// Details is docs/api-design.md section 7's field-keyed map, for a
	// refusal a person caused by filling in a form (#488) -- nil for
	// most, which have no field to name. A Step that sets it is saying
	// which control the message belongs above; accept-invite's own
	// missing name and work state are the two that do.
	Details map[string]string
	// Keep tells Issue to commit the transaction despite refusing to
	// mint, for a caller whose step wrote something that must survive
	// the refusal (portalinvite's accept). Staff accept-invite no longer
	// sets it: a Staff Invitation's expiry is derived, never written
	// (staffinvitation.StateOf). Every other refusal rolls back, which is what
	// leaves a signup or invitation still claimable on the confirmed
	// retry.
	Keep bool
}

// Result is what a Step reports on success: the identity to mint a
// session for -- known upfront for a Staff sign-in, freshly minted for a
// Portal Account accept -- the body to encode, and the status to write
// it with. Status of zero writes nothing explicit, which is a plain 200.
type Result struct {
	IdentityUID string
	Body        any
	Status      int
	Refusal     *Refusal
}

// Step is the caller's in-transaction business logic: whatever has to
// happen before a session can be minted, running on the same
// transaction the mint and the eviction check share. Its own rollback
// undoes what it wrote when eviction is refused or the step itself
// refuses -- which is why a magic-link redeem may safely spend its token
// first and only ask about eviction afterwards.
type Step func(ctx context.Context, tx *sql.Tx) (Result, error)

// Finish is the rare post-mint step a caller runs after the new session
// exists but before the transaction commits. Only one caller needs it:
// portalinvite's accept records an activity.Entry that must be the last
// write before commit, so it cannot run inside Step, before eviction and
// the mint. nil for every other caller.
type Finish func(ctx context.Context, tx *sql.Tx) error

// Issue runs the seven-seam ritual on tx, an already-open transaction --
// staffauth's three bootstrap paths get theirs from authn.BeginBootstrap,
// which reads a Bearer ID token inside it, so Issue takes what it is
// given rather than opening a second one. IssueFromDB, below, is the
// version for a caller that has only a *sql.DB.
//
// Order is step, evict, replace, mint, finish, commit, nudge, cookie,
// body -- exactly the acceptance criterion's own words plus the one
// caller-scoped step ReplaceSameTier adds. step runs first so its
// rollback is what undoes a refused mint. Eviction is #610's
// cross-population check: a live session in the other population is
// refused once (409, unconfirmed) and deleted on the confirmed retry.
//
// A live session in the *same* population as the mint is deliberately
// left alone by default. ADR-0026's own words are "signing in again as
// yourself replaces your own session", not "signing in as anyone in this
// tier evicts whoever the browser already held" -- a browser used as a
// shared HTTP client across two different people's sign-ins (a test
// fixture composing two fixture identities in one browser context, or
// two Staff members trading a shared birth-center laptop) must not have
// the first person's still-valid session deleted out from under her by
// the second person's unrelated sign-in. An earlier version of this
// function generalized mfaenroll's own "replace, don't leave in place"
// habit to every seam on exactly that reasoning, and #837's own CI
// caught the regression: mail-delivery.e2e.ts signs in as an Owner, then
// as a Doula accepting an invitation in the same browser context, then
// expects the Owner's still-injected cookie to keep working -- which a
// blanket same-tier replace silently broke. adapter.ReplaceSameTier is
// the caller-scoped opt-in that survives that lesson: true only for
// mfaenroll, whose pre-enrollment cookie is, by that flow's own
// construction (a step-up on an already-signed-in identity, or a
// refusal-driven redirect that starts with none at all), always the
// same identity re-authenticating, never someone else's.
//
// Issue always writes a response before returning, success or refusal,
// so a caller's own defer-rollback need only roll back when committed
// comes back false.
func Issue(w http.ResponseWriter, r *http.Request, tx *sql.Tx, enq tasknudge.Enqueuer, adapter Adapter, step Step, finish Finish) (committed bool) {
	ctx := r.Context()
	now := clock.Now(ctx)

	result, err := step(ctx, tx)
	if err != nil {
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	if result.Refusal != nil {
		return writeRefusal(w, tx, result.Refusal)
	}

	queued, ok := evict(w, r, tx, adapter.Tier, now)
	if !ok {
		return false
	}
	if adapter.ReplaceSameTier {
		// Cross-tier is already handled above (refused unconfirmed, or
		// evicted and queued); what reaches here is either no cookie, a
		// dead one, or a live one sharing adapter.Tier -- EndSession is a
		// safe no-op on the first two and exactly the replacement wanted
		// on the third.
		if cookie, err := r.Cookie(authn.SessionCookieName); err == nil {
			if err := authn.EndSession(ctx, tx, cookie.Value); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return false
			}
		}
	}

	cookie, err := authn.MintSession(ctx, tx, result.IdentityUID, adapter.SecondFactor, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}

	if finish != nil {
		if err := finish(ctx, tx); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return false
		}
	}

	if err := tx.Commit(); err != nil {
		// coverage:ignore reason: DB commit failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}

	if queued {
		tasknudge.Fire(enq, tasknudge.SessionNotice)(ctx)
	}
	authn.SetSessionCookies(w, cookie, result.IdentityUID)
	writeBody(w, result.Status, result.Body)
	return true
}

// IssueFromDB is Issue for a caller that has not already begun a
// transaction: session.CreateHandler, portalinvite.AcceptInviteHandler
// and clientauth.RedeemMagicLinkHandler each read no Bearer ID token
// inside their own transaction, so nothing forces them to open one
// before calling in, unlike staffauth's three bootstrap paths. It
// returns whether the mint committed, for the one caller
// (session.CreateHandler) that has a best-effort step of its own to run
// once the session is real -- #345's new-sign-in notice, queued on the
// pool rather than this transaction because it is best-effort and must
// never turn a legitimate sign-in into a 500.
func IssueFromDB(w http.ResponseWriter, r *http.Request, db *sql.DB, enq tasknudge.Enqueuer, adapter Adapter, step Step, finish Finish) (committed bool) {
	tx, err := db.BeginTx(r.Context(), nil)
	if err != nil {
		// coverage:ignore reason: DB connection failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	defer func() {
		if !committed {
			_ = tx.Rollback()
		}
	}()
	committed = Issue(w, r, tx, enq, adapter, step, finish)
	return committed
}

// evict is #610's cross-population eviction: it refuses, or evicts, the
// live session in the population other than minting. The order is
// refuse, then delete, then queue, and neither package that owns half of
// it can host the whole. authn owns the session store and the tier test
// but must not queue mail; sessionnotice owns the outbox but must not
// write HTTP refusals. See authn/eviction.go for why an eviction is
// disclosed rather than prevented, and what the refusal is allowed to
// say.
//
// ok=false means evict has already written the response and Issue must
// return without minting: either the caller holds a session in the other
// population and has not confirmed losing it (409, see
// authn.RefuseUnconfirmed), or the database could not be read.
//
// ok=true with queued=true means a session was evicted and a notice for
// it is now pending, so Issue nudges the session-notice outbox once its
// own commit succeeds. queued=false means either nothing was evicted or
// the evicted session was a Client's, which sends no mail --
// sessionnotice.QueueSessionEvicted records why.
func evict(w http.ResponseWriter, r *http.Request, tx *sql.Tx, minting authn.Tier, now time.Time) (queued bool, ok bool) {
	ev, found, err := authn.EvictionFor(r.Context(), tx, r, minting, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false, false
	}
	if !authn.RefuseUnconfirmed(w, r, ev, found) {
		return false, false
	}
	if !found {
		return false, true
	}

	// Deleted, not left to expire: the cookie is being overwritten
	// either way, and a live row behind it is a token that still
	// verifies (#610's own AC).
	if err := authn.EndSession(r.Context(), tx, ev.Token); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false, false
	}
	queued, err = sessionnotice.QueueSessionEvicted(r.Context(), tx, ev)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false, false
	}
	return queued, true
}

// writeRefusal writes ref's response, committing tx first when ref.Keep
// asks for what the step already wrote to survive -- matching the order
// every deleted per-handler ritual used: commit (or roll back), then
// answer.
func writeRefusal(w http.ResponseWriter, tx *sql.Tx, ref *Refusal) (committed bool) {
	if ref.Keep {
		if err := tx.Commit(); err != nil {
			// coverage:ignore reason: DB commit failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return false
		}
		committed = true
	}
	code := ref.Code
	if code == "" {
		code = apierr.CodeForStatus(ref.Status)
	}
	apierr.Write(w, ref.Status, code, ref.Message, ref.Details)
	return committed
}

// writeBody writes status, defaulting a zero value to 200, then body, or what
// body points to: a step may build its body after the mint, in a Finish.
func writeBody(w http.ResponseWriter, status int, body any) {
	if status == 0 {
		status = http.StatusOK
	}
	if v := reflect.ValueOf(body); v.Kind() == reflect.Pointer {
		body = v.Elem().Interface()
	}
	apierr.WriteJSON(w, status, body)
}
