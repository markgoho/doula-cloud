// Package staffauth is the Staff-population auth middleware: it verifies
// the caller's Identity Platform ID token, resolves it against the staff
// table, and confirms the resulting Staff person holds a
// practice_memberships row for the :practiceId in the URL -- setting
// app.current_practice_id on a request-scoped transaction only once all
// of that has passed, so Postgres RLS enforces it for the rest of the
// request. The same query also reads that row's roles and employment
// type, and Middleware builds this request's Reader from them and places
// it on the context (ReaderFrom) -- the one practice_memberships read a
// request needs for its own Membership, rather than a query per handler.
package staffauth

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/tasknudge"
)

type contextKey string

const (
	staffIDKey         contextKey = "staffauth.staffID"
	practiceIDKey      contextKey = "staffauth.practiceID"
	txKey              contextKey = "staffauth.tx"
	readerKey          contextKey = "staffauth.reader"
	pendingDeletionKey contextKey = "staffauth.pendingDeletion"
	secondFactorKey    contextKey = "staffauth.secondFactor"
)

// StaffID returns the resolved Staff id for the current request.
func StaffID(ctx context.Context) (string, bool) {
	id, ok := ctx.Value(staffIDKey).(string)
	return id, ok
}

// PracticeID returns the :practiceId the current request is scoped to.
func PracticeID(ctx context.Context) (string, bool) {
	id, ok := ctx.Value(practiceIDKey).(string)
	return id, ok
}

// ReaderFrom returns the Reader Middleware resolved for the current
// request -- the caller's roles and employment type at the Practice in
// the URL, loaded by the one practice_memberships query Middleware runs.
// RequireOwner, RequireOwnerOrAdmin, visit.requireVisitWrite, and every
// handler that used to call the now-removed ResolveReader read it from
// here instead, so a request resolves its Membership once rather than
// once per handler. ok is false only if Middleware never ran ahead of
// this handler.
func ReaderFrom(ctx context.Context) (Reader, bool) {
	reader, ok := ctx.Value(readerKey).(Reader)
	return reader, ok
}

// pendingDeletionFrom returns whether Middleware found this request's
// Practice mid-deletion -- PracticeSessionHandler's own read of it,
// carried on context instead of a second practices query, since
// Middleware already ran the one that knows.
func pendingDeletionFrom(ctx context.Context) bool {
	v, _ := ctx.Value(pendingDeletionKey).(bool)
	return v
}

// Tx returns the request-scoped database transaction, with
// app.current_practice_id already set for the life of the transaction.
// Handlers must run any query touching a practice-tier-RLS table through
// this transaction, not a fresh connection, or RLS will have nothing to
// scope against.
func Tx(ctx context.Context) (*sql.Tx, bool) {
	tx, ok := ctx.Value(txKey).(*sql.Tx)
	return tx, ok
}

// ParseUUID validates that value is a well-formed UUID, writing a 400
// response itself (naming the field via label) if not. Shared by
// Middleware and downstream handlers.
func ParseUUID(w http.ResponseWriter, label, value string) (ok bool) {
	if _, err := uuid.Parse(value); err != nil {
		apierr.WriteError(w, "This "+label+" can't be found", http.StatusBadRequest)
		return false
	}
	return true
}

// ParseUUIDs reads a filter that names several, their ids joined by commas,
// nil for none. It writes ParseUUID's 400 for the first that is not an id.
func ParseUUIDs(w http.ResponseWriter, label, raw string) ([]string, bool) {
	if raw == "" {
		return nil, true
	}
	ids := strings.Split(raw, ",")
	for _, id := range ids {
		if !ParseUUID(w, label, id) {
			return nil, false
		}
	}
	return ids, true
}

// RequireConfirmed guards the four undoable actions #473 found with no
// confirmation at all. It checks for the one signal ConfirmDialog sends
// -- the X-Confirmed header -- and writes its own 400 if it is missing.
// This is honest about what a server can verify: the header's presence
// proves the client attempted to signal confirmation, not that a person
// actually meant it; the real enforcement is client-side, ConfirmDialog
// never sending the request until its own confirm button is pressed.
// Shared across staffauth and offer, both of which already import this
// package.
func RequireConfirmed(w http.ResponseWriter, r *http.Request) (ok bool) {
	if r.Header.Get("X-Confirmed") != "true" {
		apierr.WriteError(w, "Confirm this before you go on", http.StatusBadRequest)
		return false
	}
	return true
}

// Middleware wraps an http.Handler with Staff population resolution and
// practice-membership authorization. db must be a connection using the
// low-privilege app_runtime role -- the role the RLS policies in
// 00002_practice_staff_tenancy.sql apply to.
func Middleware(db *sql.DB) func(http.Handler) http.Handler {
	return Enter(db, func(w http.ResponseWriter, r *http.Request) (Entry, bool) {
		tx, uid, secondFactor, ok := authn.Begin(w, r, db, authn.TierStaff)
		return Entry{Tx: tx, IdentityUID: uid, SecondFactor: secondFactor, PracticeID: r.PathValue("practiceId"), InPerson: true}, ok
	})
}

// Entry is who asks to enter which Practice, on the transaction the
// request will run in.
type Entry struct {
	Tx           *sql.Tx
	IdentityUID  string
	SecondFactor bool
	PracticeID   string
	// InPerson says the person is here, which is what the activity stamp
	// records. A request an assistant makes for them is not (ADR-0086).
	InPerson bool
}

// Enter is every gate between a credential and a Practice. credential reads
// the caller's own, writes the refusal when there is none, and otherwise
// hands over an open transaction. Middleware reads the session cookie, and
// the assistant package a connected assistant's token (ADR-0086), so neither
// can pass a gate the other is held to.
func Enter(db *sql.DB, credential func(w http.ResponseWriter, r *http.Request) (Entry, bool)) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			entry, ok := credential(w, r)
			if !ok {
				return
			}
			tx, uid, secondFactor := entry.Tx, entry.IdentityUID, entry.SecondFactor
			committed := false
			defer func() {
				if !committed {
					_ = tx.Rollback()
				}
			}()

			practiceID := entry.PracticeID
			if !ParseUUID(w, "Practice", practiceID) {
				return
			}

			// The one caller that reads resolveSelf directly rather than
			// through requireSelf, and the one that answers this
			// condition with something other than requireSelf's 404.
			//
			// The difference is the {practiceId} in the path above. A
			// pre-Practice route's caller asked about her own Staff
			// account, and 404 says it does not exist. This caller asked
			// about a Practice, and what she is owed is the refusal
			// sitting three lines below -- she has no standing at this
			// Practice -- at the same status and the same FORBIDDEN code
			// whether the reason is that she holds no Membership here or
			// that she is not a Staff person at all. The two sentences
			// still differ, and deliberately: a person who is not Staff
			// at all is told that rather than told to ask for a
			// Membership. Answering 404 here would instead say the
			// Practice does not exist, which is both untrue and a fact
			// about somebody else's Practice that this caller has not
			// earned. So it stays 403, carrying apierr's default
			// FORBIDDEN code like the membership refusal it pairs with.
			self, found, err := resolveSelf(r.Context(), tx, uid)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			if !found {
				apierr.WriteError(w, MsgNoMatchingStaffAccount, http.StatusForbidden)
				return
			}
			staffID := self.ID

			isMember, roles, employmentType, requireMFA, pendingDeletion, err := setPracticeAndCheckMembership(r.Context(), tx, staffID, practiceID)
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			if !isMember {
				apierr.WriteError(w, "You aren't on this Practice's Staff", http.StatusForbidden)
				return
			}
			reader := NewReader(staffID, roles, employmentType)

			// #606, as amended by #1531 (ADR-0026's amendment for
			// #1492) and by #3717 (R-6): refuse a Practice-scoped request
			// when the Practice's own switch is on, or it has sent an
			// eligibility check or Claim, and the caller's session shows
			// no second factor. That is the only reason. A Membership
			// that is Owner is not one: a new Owner enters her Practice
			// straight after signup, and the five acts that do need her
			// second factor refuse her at their own seam
			// (requireSecondFactor, SecondFactorActs). Signing in stays
			// open to everyone (authn.Begin above never gates on this)
			// -- only entering a Practice that demands it does. This is
			// not an ended session (401 would send the browser to the
			// login screen, per credentialed-fetch's own contract), so
			// it is a distinct, machine-readable 403 the app branches on
			// to route into enrollment instead.
			if !secondFactor && requireMFA {
				writeMFARequired(w)
				return
			}

			// #871: a Practice pending deletion refuses every request but
			// two: an Owner's own reach into practicedeletion's
			// status/restore routes (decision 3's "fully locked... except
			// that any current Owner ... can still reach the
			// pending-deletion screen to restore it"), and the plain
			// identity read GET .../session -- open to every role, not
			// only Owner, because the app/'s +layout.ts load runs it
			// before it knows any role at all, and needs PendingDeletion
			// on its response to route an Owner to the restore screen and
			// a non-Owner to an accurate locked message, rather than
			// misreading this 403 as a stale Membership. Checked after
			// the MFA gate above, not before: at a Practice whose switch
			// is on, the session read and the restore routes need a
			// second factor like everything else there, so this check
			// never admits a person the switch refuses. Restoring is not
			// one of SecondFactorActs, so at a Practice whose switch is
			// off an Owner with no second factor can restore it (#1531).
			if pendingDeletion {
				sessionRoute := isPracticeSessionRoute(r, practiceID)
				deletionRoute := reader.Has(roleOwner) && isPracticeDeletionRoute(r, practiceID)
				if !sessionRoute && !deletionRoute {
					apierr.Write(w, http.StatusForbidden, apierr.CodePracticePendingDeletion,
						"This Practice is waiting to be deleted", nil)
					return
				}
			}

			// #1549 (ADR-0053): after a material version of the Terms
			// of Service or the Privacy Policy starts, an Owner of this
			// Practice is refused until one of its Owners agrees, on
			// everything but the few routes that must never wait on it
			// (isAgreementExemptRoute). Only an Owner: a Staff member who
			// is not one, and a Client (who never reaches this
			// Middleware), work as usual meanwhile, because a doula must
			// never lose a Client's record during a birth for a press
			// that is not hers. Checked after the two gates above, so it
			// never admits a request either of them refuses.
			var agreementDue []DueVersion
			if reader.Has(roleOwner) {
				agreementDue, err = dueAgreement(r.Context(), tx, practiceID, clock.Now(r.Context()))
				if err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
					return
				}
				if len(agreementDue) > 0 && !isAgreementExemptRoute(r, practiceID) {
					writeTermsAgreementRequired(w)
					return
				}
			}

			// last_active_at rides along with last_practice_id because
			// both are the same act -- somebody from this Practice was
			// here -- and neither is worth a second round trip.
			//
			// It is the durable record that a Practice made contact. New
			// York escheats her unspent Credit balance at three years'
			// dormancy (APL 1315(1-b)), and 2 NYCRR 125.1 accepts "a
			// verifiable login by the owner" as what stops that clock --
			// so the evidence has to outlive a rotated request log and a
			// swept sessions row, both long gone before three years
			// (#420).
			//
			// #1197: it does not, however, belong in *this* transaction.
			// This tx stays open for the life of the request -- it
			// commits only after next.ServeHTTP returns below -- so a
			// write against staff.id here holds that row's lock for as
			// long as the handler takes, and every other request from
			// the same Staff person serializes behind it (the failure
			// mode #1077 hit: a slow RLS-scoped read on an unrelated
			// table stalled an unrelated POST). What the stamp needs
			// from a transaction is only app.current_practice_id and
			// app.current_staff_id set locally -- staff_practice_visibility
			// is the only policy admitting the UPDATE, and it reads
			// nothing else about the request. Nothing requires it to be
			// *this* transaction, or to share this request's fate: the
			// fact it records ("she was here") is true whether or not
			// the request that observed it goes on to succeed. So it
			// runs in its own transaction, opened and committed here,
			// which releases the row lock in milliseconds rather than
			// holding it for the request's duration -- see
			// stampActivity below.
			//
			// Stamped at most once a day, and skipped entirely once
			// today's stamp and this Practice are already on the row:
			// the question it answers is three years wide, so a fresher
			// timestamp buys nothing, and a write that would set the row
			// to the values it already holds is a lock and a dead tuple
			// for nothing.
			//
			// It runs once the request's transaction has ended, so a
			// request never holds two pool connections at once (#2432).
			stamp := entry.InPerson && needsActivityStamp(self, practiceID)

			ctx := context.WithValue(r.Context(), staffIDKey, staffID)
			ctx = context.WithValue(ctx, practiceIDKey, practiceID)
			ctx = context.WithValue(ctx, txKey, tx)
			ctx = context.WithValue(ctx, readerKey, reader)
			ctx = context.WithValue(ctx, pendingDeletionKey, pendingDeletion)
			ctx = context.WithValue(ctx, secondFactorKey, secondFactor)
			ctx = context.WithValue(ctx, agreementDueKey, agreementDue)
			ctx = tasknudge.Begin(ctx)

			held := authn.Hold(w)
			next.ServeHTTP(held, r.WithContext(ctx))

			// ADR-0013: a handler behind this Middleware that queued an
			// outbox row registers a nudge closure on ctx rather than
			// firing it itself, because the response idempotency.Wrap
			// (or the handler itself) already wrote is cached below,
			// before this Commit runs. Draining only on a successful
			// commit is what keeps a nudge from firing for a write that
			// never actually landed.
			//
			// The response is held until the commit, so a body the
			// Staff member received always has its audit entry behind it.
			err = tx.Commit()
			committed = true
			switch {
			case err == nil:
				held.Release(w)
				tasknudge.Drain(ctx)
			case held.Refused():
				// A refusal after a failed statement leaves the
				// transaction aborted; its answer stands, nothing to
				// commit.
				held.Release(w)
			default:
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			}

			if stamp {
				stampCtx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), activityStampTimeout)
				err := stampActivity(stampCtx, db, staffID, practiceID)
				cancel()
				if err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					log.Printf("staffauth: %v", pgerr.Loggable(err))
				}
			}
		})
	}
}

// activityStampTimeout bounds the stamp, which outlives the request: a
// client that hangs up after its write committed still leaves its stamp.
const activityStampTimeout = 5 * time.Second

// needsActivityStamp reports whether stampActivity has anything to do:
// self already carries the same last_practice_id comparison and the
// same once-a-day staleness check (as ActivityStampStale, computed by
// resolveSelf's own query with the database's now() -- see that field's
// comment) that stampActivity's CASE would otherwise redo. self comes
// from the same resolveSelf query the identity check already ran, so
// this decision costs nothing beyond it -- no extra round trip to ask.
func needsActivityStamp(self selfStaff, practiceID string) bool {
	if !self.LastPracticeID.Valid || self.LastPracticeID.String != practiceID {
		return true
	}
	return self.ActivityStampStale
}

// stampActivity records last_practice_id and (at most once a day)
// last_active_at for staffID, in its own transaction rather than the
// request's -- see #1197's comment at Middleware's call site for why.
// db must be the same low-privilege app_runtime connection Middleware
// was built with: staff_practice_visibility is the only RLS policy that
// admits this UPDATE, and it reads the app.current_practice_id and
// app.current_staff_id this sets, scoped locally to this transaction.
func stampActivity(ctx context.Context, db *sql.DB, staffID, practiceID string) error {
	tx, err := db.BeginTx(ctx, nil)
	// coverage:ignore reason: DB connection failure, not exercised by unit tests
	if err != nil {
		return fmt.Errorf("staffauth: begin activity stamp: %w", err)
	}
	committed := false
	defer func() {
		// coverage:ignore reason: only reached on an error path below, not exercised by unit tests
		if !committed {
			_ = tx.Rollback()
		}
	}()

	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', $1, true)`, practiceID); err != nil {
		return fmt.Errorf("staffauth: set current practice id for activity stamp: %w", err)
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_staff_id', $1, true)`, staffID); err != nil {
		return fmt.Errorf("staffauth: set current staff id for activity stamp: %w", err)
	}

	// The stamp and its staleness are both clock.Now(ctx) (#1992), the
	// instant querySelf judges ActivityStampStale at and dormancy reads
	// last_active_at against.
	now := clock.Now(ctx)
	if _, err := tx.ExecContext(ctx,
		`UPDATE staff
		 SET last_practice_id = $1,
		     last_active_at = CASE
		         WHEN last_active_at IS NULL OR last_active_at < $3
		         THEN $4 ELSE last_active_at END
		 WHERE id = $2`, practiceID, staffID, activityStaleBefore(now), now); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: stamp activity: %w", err)
	}

	if err := tx.Commit(); err != nil {
		// coverage:ignore reason: DB commit failure, not exercised by unit tests
		return fmt.Errorf("staffauth: commit activity stamp: %w", err)
	}
	committed = true
	return nil
}

// practiceSentTransactionSQL is the predicate for a Practice that has
// sent an eligibility check or a Claim. Sending one makes the Practice a
// covered entity (docs/compliance/risk-analysis.md, R-6), and TOTP is
// then required for every Staff member, with no Owner switch. A check
// refused before it left the server (details_missing, not_configured)
// and a Claim submission never sent (pending, skipped) do not count.
const practiceSentTransactionSQL = `(EXISTS (
	SELECT 1 FROM eligibility_checks ec
	WHERE ec.practice_id = p.id
	  AND (ec.outcome <> 'failed' OR COALESCE(ec.reason, '') NOT IN ('details_missing', 'not_configured'))
) OR EXISTS (
	SELECT 1 FROM claim_submissions cs
	WHERE cs.practice_id = p.id
	  AND cs.status IN ('sent', 'dead_lettered')
))`

// setPracticeAndCheckMembership sets app.current_practice_id and
// app.current_staff_id -- the session variables practice/staff-tier RLS
// reads for the rest of the request -- then checks whether staffID holds
// a practice_memberships row for practiceID, and if so returns the roles
// and employment type that row holds and whether practiceID has thrown
// its "require MFA for all staff" switch (#606) -- one query, so this is
// also the one practice_memberships read a request needs: Middleware
// builds this request's Reader from what it returns, rather than a
// downstream handler querying the table again. Both session vars are set
// only here, after identity resolution has already succeeded, so no RLS
// policy that reads them can be satisfied before that check has passed.
func setPracticeAndCheckMembership(ctx context.Context, tx *sql.Tx, staffID, practiceID string) (isMember bool, roles []string, employmentType string, requireMFA, pendingDeletion bool, err error) {
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', $1, true)`, practiceID); err != nil {
		return false, nil, "", false, false, fmt.Errorf("staffauth: set current practice id: %w", err)
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_staff_id', $1, true)`, staffID); err != nil {
		return false, nil, "", false, false, fmt.Errorf("staffauth: set current staff id: %w", err)
	}

	var rolesText, employmentTypeText sql.NullString
	var deleted bool
	// practices.standing (00172) is the one derivation of the Practice's
	// deletion standing; practicedeletion.Standing names its values.
	scanErr := tx.QueryRowContext(ctx,
		`SELECT array_to_string(pm.roles, ','), pm.employment_type::text,
		        p.require_mfa_for_all_staff OR `+practiceSentTransactionSQL+`,
		        p.standing = 'pending_deletion', p.standing = 'deleted'
		 FROM practices p
		 LEFT JOIN practice_memberships pm ON pm.practice_id = p.id AND pm.staff_id = $2
		 WHERE p.id = $1`,
		practiceID, staffID,
	).Scan(&rolesText, &employmentTypeText, &requireMFA, &pendingDeletion, &deleted)
	if errors.Is(scanErr, sql.ErrNoRows) {
		// No such Practice at all -- same outward result as no membership.
		return false, nil, "", false, false, nil
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if scanErr != nil {
		return false, nil, "", false, false, fmt.Errorf("staffauth: check practice membership: %w", scanErr)
	}
	if deleted {
		// #871: a finalized Practice reads as though it never existed --
		// ADR-0027's own "locks and hides the row" applied to the one
		// gate every Staff-scoped request runs through. Its Activity and
		// credit_ledger rows still exist for whoever is allowed to query
		// them directly; nothing here or downstream reaches them through
		// a live session.
		return false, nil, "", false, false, nil
	}
	if !rolesText.Valid {
		// The Practice exists but staffID holds no membership row there.
		return false, nil, "", requireMFA, pendingDeletion, nil
	}
	return true, splitRoles(rolesText.String), employmentTypeText.String, requireMFA, pendingDeletion, nil
}

// isPracticeDeletionRoute reports whether r is GET or DELETE
// /api/practices/{practiceId}/deletion -- practicedeletion's own
// read/restore routes, the only reach an Owner keeps into a Practice
// pending deletion. Not POST: re-initiating an already-pending deletion
// is not one of decision 3's sanctioned actions, so that request is
// refused here rather than reaching InitiateHandler's own (friendlier,
// but not this ticket's word) 409.
func isPracticeDeletionRoute(r *http.Request, practiceID string) bool {
	if r.Method != http.MethodGet && r.Method != http.MethodDelete {
		return false
	}
	return r.URL.Path == "/api/practices/"+practiceID+"/deletion"
}

// isPracticeSessionRoute reports whether r is GET
// /api/practices/{practiceId}/session -- the one read every role keeps
// through a pending deletion, so the frontend can tell an Owner from
// everyone else before deciding where to send her.
func isPracticeSessionRoute(r *http.Request, practiceID string) bool {
	return r.Method == http.MethodGet && r.URL.Path == "/api/practices/"+practiceID+"/session"
}

// writeMFARequired writes the Practice-scoped boundary's MFA refusal: a
// live, valid session that may not enter this Practice without a second
// factor. 403, not 401 -- the session itself is fine.
func writeMFARequired(w http.ResponseWriter) {
	apierr.Write(w, http.StatusForbidden, apierr.CodeMFARequired, "This Practice requires two-factor authentication. Set it up to go on.", nil)
}
