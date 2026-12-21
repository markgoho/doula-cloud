package portalinvite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/google/uuid"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/portalaccount"
	"doula-cloud/api/internal/sessionmint"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

// AcceptInviteRequest is the body of an accept-invite request: the
// one-time token from InviteResponse.
type AcceptInviteRequest struct {
	InviteToken string `json:"inviteToken"`
}

// AcceptInviteResponse identifies the Client the invite claimed. The
// frontend follows this up with GET /api/portal/session, same as after
// login, to decide where to land.
type AcceptInviteResponse struct {
	ClientID string `json:"clientId"`
}

// AcceptInviteHandler lets an invited Client claim their pending
// client_portal_users row. Public and pre-account, reading no Bearer
// token or session (#617, ADR-0026): a Client has no Identity Platform
// account to authenticate through any more, so the invitation token
// itself is the whole credential -- the same shape
// staffauth.SpendResetHandler and clientauth.RedeemMagicLinkHandler use
// for a mailed token. The identity this handler stores is a Portal
// Account identifier DoulaCloud mints itself (portalaccount.NewIdentifier),
// never an Identity Platform uid. Like clientauth.SessionHandler, this
// runs before any Client is resolved, so it never sets
// app.current_client_id.
//
// ADR-0026 makes the invitation the first magic link, so this is a
// Client sign-in and #610's cross-population check applies here exactly
// as it does to every later one -- enq is the nudge for the notice an
// evicted Staff session queues.
func AcceptInviteHandler(db *sql.DB, enq tasknudge.Enqueuer) apierr.Endpoint[AcceptInviteResponse] {
	return apierr.Bind[AcceptInviteResponse](http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req AcceptInviteRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		req.InviteToken = strings.TrimSpace(req.InviteToken)
		if req.InviteToken == "" {
			apierr.WriteError(w, "inviteToken is required", http.StatusBadRequest)
			return
		}
		// #2025: a link cut short carries part of a token, which names no
		// invite -- the same refusal as an unknown one, rather than a 500
		// when Postgres will not read it as the uuid column it is matched to.
		if _, err := uuid.Parse(req.InviteToken); err != nil {
			apierr.Write(w, http.StatusNotFound, apierr.CodeLinkUnusable, "This invite was not found or was already accepted.", nil)
			return
		}

		var result acceptResult
		var engagementID string
		var reused bool
		step := func(_ context.Context, tx *sql.Tx) (sessionmint.Result, error) {
			var identifier string
			var status int
			var code apierr.Code
			var msg string
			result, identifier, engagementID, reused, status, code, msg = acceptInvite(r, tx, req.InviteToken)
			if status != http.StatusOK {
				// #2279: the refused accept is recorded on the Engagement,
				// so the Practice can see the invite will never be accepted.
				keep := code == apierr.CodePortalAccessAlreadyHere
				return sessionmint.Result{Refusal: &sessionmint.Refusal{Status: status, Code: code, Message: msg, Keep: keep}}, nil
			}
			return sessionmint.Result{IdentityUID: identifier, Body: result.AcceptInviteResponse}, nil
		}

		// This Record call is the last write before Commit, which is why
		// it runs as Finish -- after the mint, not inside step, which
		// runs before eviction is even decided.
		finish := func(ctx context.Context, tx *sql.Tx) error {
			// #309: an accept that reuses an existing Portal Account
			// (ADR-0015) records its own action -- no Portal Account came
			// into being, an existing one gained reach into this
			// Practice.
			action := activity.ActionPortalAccountProvisioned
			if reused {
				action = activity.ActionPortalAccountLinked
			}
			if err := activity.Record(ctx, tx, activity.Entry{
				PracticeID:  result.practiceID,
				SubjectKind: activity.SubjectEngagement,
				SubjectID:   engagementID,
				Action:      string(action),
				Actor:       activity.ClientActor(result.ClientID),
			}, activity.ScopedTo(result.practiceID)); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return fmt.Errorf("portalinvite: record activity: %w", err)
			}
			return nil
		}

		sessionmint.IssueFromDB(w, r, db, enq, sessionmint.Portal(), step, finish)
	}))
}

// refuseAccessAlreadyHere is ADR-0015's refusal of an accept whose
// Portal Account already reaches another Client at this Practice (#2279).
// It records the refused accept against the invited Engagement, kept by
// Refusal.Keep, and answers in the Client's own words with the Practice
// named, under its own code so the page offers the way on to her care.
func refuseAccessAlreadyHere(ctx context.Context, tx *sql.Tx, inviteToken, clientID, practiceID, engagementID string) (result acceptResult, identifier, engagement string, reused bool, status int, code apierr.Code, msg string) {
	var practiceName string
	if err := tx.QueryRowContext(ctx, `SELECT name FROM practices WHERE id = $1`, practiceID).Scan(&practiceName); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- practiceID came from the Client row this same tx just read
		return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}
	// #2522: the fact the invite's status reads, in the same kept
	// transaction as the Activity entry.
	if _, err := tx.ExecContext(ctx, `SELECT mark_portal_invite_refused($1, $2)`, inviteToken, clock.Now(ctx)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID:  practiceID,
		SubjectKind: activity.SubjectEngagement,
		SubjectID:   engagementID,
		Action:      string(activity.ActionPortalInviteRefused),
		Actor:       activity.ClientActor(clientID),
	}, activity.ScopedTo(practiceID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}
	return acceptResult{}, "", "", false, http.StatusConflict, apierr.CodePortalAccessAlreadyHere,
		fmt.Sprintf("You can already see your care at %s.", practiceName)
}

// acceptResult is acceptInvite's success value: the public response plus
// the practiceID the handler needs for activity.ScopedTo, which
// portal_accounts and client_portal_users carry no column for.
type acceptResult struct {
	AcceptInviteResponse
	practiceID string
}

// acceptInvite spends inviteToken: it resolves the pending
// client_portal_users row it names, refuses one that has expired, reads
// the Client's own rows while app.current_client_id is set, then drops
// that setting before minting the Portal Account and claiming the row.
//
// That drop is load-bearing, not tidiness: Postgres checks an UPDATE's
// new row against a table's SELECT policies too, not only its own WITH
// CHECK (so a write can't produce a row the writer couldn't otherwise
// read back). client_portal_users_self_visibility (00006) is the only
// SELECT policy that can admit a row whose identity_uid now equals
// app.current_identity_uid, and its own qual demands
// app.current_client_id be unset -- so claiming the row while
// current_client_id is still set from the read above is invisible to
// every SELECT policy and the UPDATE is refused with a bare RLS error,
// no matter how correct the UPDATE policy's own WITH CHECK is.
func acceptInvite(r *http.Request, tx *sql.Tx, inviteToken string) (result acceptResult, identifier, engagementID string, reused bool, status int, code apierr.Code, msg string) {
	ctx := r.Context()

	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.invite_token', $1, true)`, inviteToken); err != nil {
		return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}

	var clientID string
	var expiresAt sql.NullTime
	err := tx.QueryRowContext(ctx,
		`SELECT client_id, invite_token_expires_at FROM client_portal_users
		 WHERE invite_token = $1 AND state = ANY($2::portal_access_state[])`,
		inviteToken, TransitionAccept.FromStates(),
	).Scan(&clientID, &expiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		return acceptResult{}, "", "", false, http.StatusNotFound, apierr.CodeLinkUnusable, "invite not found or already accepted"
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}

	// TokenExpired is the same test Derive reads an invited row through,
	// so the link a Practice sees as "expired" is the link refused here.
	// Not marked on the way past: expired is derived, never stored, and a
	// re-invite rotates the token and its expiry together.
	if TokenExpired(expiresAt, clock.Now(ctx)) {
		return acceptResult{}, "", "", false, http.StatusGone, apierr.CodeLinkUnusable, "this invitation has expired -- ask your practice to send a new one"
	}

	// Opens clients_self_visibility (00009_messaging_client_portal_read.sql)
	// and engagements_client_visibility (00006_client_portal_users.sql),
	// the only doors that admit this Client's own rows before her Portal
	// Account exists to authenticate her. Read everything this Client-scoped
	// window has to offer now, then drop it below -- see the doc comment
	// above.
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_client_id', $1, true)`, clientID); err != nil {
		return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}

	var email sql.NullString
	var practiceID string
	if err := tx.QueryRowContext(ctx, `SELECT email, practice_id FROM clients WHERE id = $1`, clientID).Scan(&email, &practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- clientID came from a row this same tx just read
		return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}
	if !email.Valid || email.String == "" {
		return acceptResult{}, "", "", false, http.StatusConflict, apierr.CodeLinkUnusable, "This invitation can't be used -- ask your practice for help"
	}

	// The most recent Engagement is the one an activity entry names when a
	// Client holds more than one -- v1 only ever invites a Client through a
	// specific Engagement's own portal-invite door (InviteHandler), so in
	// practice there is exactly one.
	if err := tx.QueryRowContext(ctx,
		`SELECT id FROM engagements WHERE client_id = $1 ORDER BY created_at DESC LIMIT 1`, clientID,
	).Scan(&engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests -- InviteHandler's own door guarantees at least one Engagement exists
		return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}

	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_client_id', '', true)`); err != nil {
		return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}

	// The invitation is the single point where the Practice's contact
	// address and the Client's own sign-in address meet (ADR-0026):
	// accepting it proves that mailbox, so the Portal Account's sign-in
	// address defaults to it.
	identifier = portalaccount.NewIdentifier()
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_identity_uid', $1, true)`, identifier); err != nil {
		return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}

	// SAVEPOINT, mirroring website.upsertWithSlugRetry (00045): a unique
	// violation on the INSERT below is an expected outcome this function
	// keeps querying past, not a fatal error, and Postgres aborts an
	// entire transaction on any unhandled error until it is rolled back
	// to a savepoint (or the whole tx). Without this, the reuse lookup
	// right after would itself fail with "current transaction is
	// aborted".
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if _, err := tx.ExecContext(ctx, `SAVEPOINT portal_account_insert`); err != nil {
		return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}

	signInAddress := staffauth.NormalizeAddress(email.String)
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO portal_accounts (identifier, sign_in_address) VALUES ($1, $2)`,
		identifier, signInAddress,
	); err != nil {
		if !pgerr.IsUniqueViolationOn(err, "portal_accounts_sign_in_address") {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
		}

		// coverage:ignore reason: DB query failure, not exercised by unit tests
		if _, err := tx.ExecContext(ctx, `ROLLBACK TO SAVEPOINT portal_account_insert`); err != nil {
			return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
		}

		// ADR-0015: a Portal Account reaches many Clients, at most one per
		// Practice. This address already has one -- reuse it rather than
		// refuse the accept, unless it already reaches a Client at this
		// same Practice (a second invitation from the same Practice for
		// the same person, refused rather than silently merged).
		// portal_account_reuse_for_accept (00081) is a SECURITY DEFINER
		// function: this caller has no session context that would let any
		// existing RLS policy answer either half of that question.
		var conflictingClientID sql.NullString
		if err := tx.QueryRowContext(ctx,
			`SELECT identifier, conflicting_client_id FROM portal_account_reuse_for_accept($1, $2)`,
			signInAddress, practiceID,
		).Scan(&identifier, &conflictingClientID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests -- the INSERT above just proved a matching row exists
			return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
		}
		if conflictingClientID.Valid {
			return refuseAccessAlreadyHere(ctx, tx, inviteToken, clientID, practiceID, engagementID)
		}

		// Re-point app.current_identity_uid at the Portal Account being
		// reused: client_portal_users_accept_update's WITH CHECK (00026)
		// requires the row's new identity_uid to equal this setting, and
		// it was still holding the freshly minted (and now unused)
		// identifier from above.
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_identity_uid', $1, true)`, identifier); err != nil {
			return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
		}
		reused = true
	} else {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		if _, err := tx.ExecContext(ctx, `RELEASE SAVEPOINT portal_account_insert`); err != nil {
			return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
		}
	}

	// TransitionAccept, guarded by its own From: a refused invitation
	// accepted once its cause is gone stops being refused, rather than
	// carrying both facts and leaving a reader's `if` order to pick one.
	res, err := tx.ExecContext(ctx,
		`UPDATE client_portal_users
		    SET state = $1, identity_uid = $2, invite_token = NULL, invite_token_expires_at = NULL, access_refused_at = NULL
		  WHERE invite_token = $3 AND state = ANY($4::portal_access_state[])`,
		string(TransitionAccept.To), identifier, inviteToken, TransitionAccept.FromStates(),
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return acceptResult{}, "", "", false, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}
	if claimed, err := res.RowsAffected(); err != nil || claimed != 1 {
		// coverage:ignore reason: the row was read under the same token and From a moment ago in this transaction; only a concurrent accept or revoke between the two statements reaches this
		return acceptResult{}, "", "", false, http.StatusNotFound, apierr.CodeLinkUnusable, "invite not found or already accepted"
	}

	return acceptResult{ClientID: clientID, practiceID: practiceID}, identifier, engagementID, reused, http.StatusOK, "", ""
}
