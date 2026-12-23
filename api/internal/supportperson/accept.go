package supportperson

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
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/portalaccount"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/sessionmint"
	"doula-cloud/api/internal/tasknudge"
)

// What a link that lets nobody in says. None names the Client or the Practice.
const (
	MsgInviteUnusable = "This invite was not found or was already accepted."
	MsgInviteExpired  = "This invite has expired. Ask the person who invited you to send a new one."
	MsgInviteIsYours  = "This invite is for someone else. You already see this care when you sign in."
)

// AcceptRequest is the token from the invitation's own link.
type AcceptRequest struct {
	InviteToken string `json:"inviteToken"`
}

// AcceptResponse is the Engagement the person may now open.
type AcceptResponse struct {
	EngagementID string `json:"engagementId"`
}

type invitation struct {
	id, practiceID, engagementID, email string
}

// AcceptHandler spends an invitation and signs the person in with their own
// Portal Account, new or already held. Public and pre-session, as
// portalinvite.AcceptInviteHandler is, and for the same reason: the token is
// the whole credential.
func AcceptHandler(db *sql.DB, enq tasknudge.Enqueuer) apierr.Endpoint[AcceptResponse] {
	return apierr.Bind[AcceptResponse](http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req AcceptRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		token := strings.TrimSpace(req.InviteToken)
		if uuid.Validate(token) != nil {
			apierr.Write(w, http.StatusNotFound, apierr.CodeLinkUnusable, MsgInviteUnusable, nil)
			return
		}

		var inv invitation
		step := func(ctx context.Context, tx *sql.Tx) (sessionmint.Result, error) {
			var refusal *sessionmint.Refusal
			var err error
			if inv, refusal, err = findInvitation(ctx, tx, token); err != nil || refusal != nil {
				return sessionmint.Result{Refusal: refusal}, err
			}
			identifier, refusal, err := claim(ctx, tx, inv, token)
			if err != nil || refusal != nil {
				return sessionmint.Result{Refusal: refusal}, err
			}
			if refusal, err = unconfirmedReplacement(ctx, tx, r, identifier); err != nil || refusal != nil {
				return sessionmint.Result{Refusal: refusal}, err
			}
			return sessionmint.Result{IdentityUID: identifier, Body: AcceptResponse{EngagementID: inv.engagementID}}, nil
		}
		finish := func(ctx context.Context, tx *sql.Tx) error {
			if err := activity.RecordOnEngagement(ctx, tx, inv.practiceID, inv.engagementID, activity.SupportPersonActor(inv.id),
				activity.ActionSupportPersonJoined, nil, activity.ScopedTo(inv.practiceID)); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return fmt.Errorf("supportperson: record joined: %w", err)
			}
			return nil
		}
		sessionmint.IssueFromDB(w, r, db, enq, sessionmint.Portal(), step, finish)
	}))
}

// unconfirmedReplacement asks once before the new session takes the place of
// another person's in this browser, most often the Client's own. sessionmint
// asks only about a session of the other population.
func unconfirmedReplacement(ctx context.Context, tx *sql.Tx, r *http.Request, identifier string) (*sessionmint.Refusal, error) {
	held, found, err := authn.EvictionFor(ctx, tx, r, authn.TierStaff, clock.Now(ctx))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("supportperson: read held session: %w", err)
	}
	if !found || held.IdentityUID == identifier || r.Header.Get("X-Confirmed") == "true" {
		return nil, nil //nolint:nilnil // nothing to ask is an answer, not a failure
	}
	return &sessionmint.Refusal{Status: http.StatusConflict, Code: authn.EvictionUnconfirmed, Message: authn.EvictionWarning(held.Tier)}, nil
}

func unusable() *sessionmint.Refusal {
	return &sessionmint.Refusal{Status: http.StatusNotFound, Code: apierr.CodeLinkUnusable, Message: MsgInviteUnusable}
}

func findInvitation(ctx context.Context, tx *sql.Tx, token string) (invitation, *sessionmint.Refusal, error) {
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.invite_token', $1, true)`, token); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return invitation{}, nil, fmt.Errorf("supportperson: set invite token: %w", err)
	}
	var inv invitation
	var expiresAt sql.NullTime
	err := tx.QueryRowContext(ctx,
		`SELECT id, practice_id, engagement_id, email, invite_token_expires_at
		   FROM support_people WHERE invite_token = $1 AND state = 'invited'`, token,
	).Scan(&inv.id, &inv.practiceID, &inv.engagementID, &inv.email, &expiresAt)
	if errors.Is(err, sql.ErrNoRows) {
		return invitation{}, unusable(), nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return invitation{}, nil, fmt.Errorf("supportperson: read invitation: %w", err)
	}
	if portalinvite.TokenExpired(expiresAt, clock.Now(ctx)) {
		return invitation{}, &sessionmint.Refusal{Status: http.StatusGone, Code: apierr.CodeLinkUnusable, Message: MsgInviteExpired}, nil
	}
	return inv, nil, nil
}

// claim gives inv to the Portal Account its address signs in with, made here
// if there is none. A login that already is the Client's own is refused.
func claim(ctx context.Context, tx *sql.Tx, inv invitation, token string) (identifier string, refusal *sessionmint.Refusal, err error) {
	identifier = portalaccount.NewIdentifier()
	taken, err := portalaccount.Create(ctx, tx, identifier, inv.email)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", nil, fmt.Errorf("supportperson: create login: %w", err)
	}
	if taken {
		var isTheClient bool
		if err := tx.QueryRowContext(ctx,
			`SELECT identifier, is_the_client FROM support_person_account_for_accept($1, $2)`, inv.email, inv.engagementID,
		).Scan(&identifier, &isTheClient); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return "", nil, fmt.Errorf("supportperson: find login: %w", err)
		}
		if isTheClient {
			return "", &sessionmint.Refusal{Status: http.StatusConflict, Code: apierr.CodeLinkUnusable, Message: MsgInviteIsYours}, nil
		}
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_identity_uid', $1, true)`, identifier); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", nil, fmt.Errorf("supportperson: set identity: %w", err)
	}
	res, err := tx.ExecContext(ctx,
		`UPDATE support_people
		    SET state = 'accepted', identity_uid = $1, invite_token = NULL, invite_token_expires_at = NULL, accepted_at = $2
		  WHERE invite_token = $3 AND state = 'invited'`, identifier, clock.Now(ctx), token)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", nil, fmt.Errorf("supportperson: accept: %w", err)
	}
	if n, _ := res.RowsAffected(); n != 1 {
		// coverage:ignore reason: the row was read under the same token a moment ago; only a concurrent accept, resend or removal reaches this
		return "", unusable(), nil
	}
	return identifier, nil, nil
}
