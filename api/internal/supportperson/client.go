package supportperson

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/mailsuppress"
	"doula-cloud/api/internal/portalinvite"
	"doula-cloud/api/internal/ratelimit"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

const maxNameLength = 100

const (
	fieldName  = "name"
	fieldEmail = "email"
)

// The refusals the invite form can cause, each written under its own field.
const (
	MsgNameRequired     = "Enter a name"
	MsgNameTooLong      = "Enter a name of 100 characters or fewer"
	MsgEmailRequired    = "Enter an email address"
	MsgEmailMalformed   = "Enter an email address in the correct format, like name@example.com"
	MsgEmailYourOwn     = "Enter an email address that is not your own"
	MsgEmailBlocked     = "We cannot send email to this address. Enter a different one"
	MsgAlreadyHasAccess = "You already share your care with someone. Remove them first."
	MsgNobodyHasAccess  = "You are not sharing your care with anyone."
)

// StateResponse is the Client's whole answer to "who else sees my care?".
type StateResponse struct {
	Person *Person `json:"person,omitempty"`
}

// InviteRequest names the person and says whether they see Messages.
type InviteRequest struct {
	Name         string `json:"name"`
	Email        string `json:"email"`
	SeesMessages bool   `json:"seesMessages"`
}

// ChangeRequest is the one thing about a standing access the Client changes.
type ChangeRequest struct {
	SeesMessages bool `json:"seesMessages"`
}

// GetHandler reads the Client's Support Person on this Engagement. Mounted
// behind clientauth.Middleware, which refuses the Support Person.
func GetHandler() apierr.Endpoint[StateResponse] {
	return clientauth.HandlerOf(func(w apierr.Reply[StateResponse], r *http.Request, c clientauth.Call) {
		answer(w, r, c, http.StatusOK)
	})
}

func answer(w apierr.Reply[StateResponse], r *http.Request, c clientauth.Call, status int) {
	person, err := read(r.Context(), c.Tx, c.EngagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	w.JSON(status, StateResponse{Person: person})
}

func internalError(w http.ResponseWriter) {
	// coverage:ignore reason: every caller reaches it only on a DB failure, which unit tests do not exercise
	apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
}

// InviteHandler invites one person, or, while an invitation still waits,
// replaces it: the old link stops working. It never says whether the address
// already signs in to DoulaCloud.
func InviteHandler(enq tasknudge.Enqueuer) apierr.Endpoint[StateResponse] {
	return clientauth.HandlerOf(func(w apierr.Reply[StateResponse], r *http.Request, c clientauth.Call) {
		ctx := r.Context()
		if !clientstanding.ActShareCare.RequireForEngagement(w, r, c.Tx, c.EngagementID) {
			return
		}
		if !ratelimit.Enforce(w, r, c.Tx, "portal_support_person_invite", inviteRules) {
			return
		}
		req, ok := readInvite(w, r, c)
		if !ok {
			return
		}

		var id, practiceID string
		now := clock.Now(ctx)
		err := c.Tx.QueryRowContext(ctx,
			`INSERT INTO support_people (practice_id, engagement_id, name, email, sees_messages, invite_token, invite_token_expires_at, invited_at)
			 SELECT e.practice_id, e.id, $2, $3, $4, $5, $6, $7 FROM engagements e WHERE e.id = $1
			 ON CONFLICT (engagement_id) WHERE state <> 'removed'
			 DO UPDATE SET name = excluded.name, email = excluded.email, sees_messages = excluded.sees_messages,
			        invite_token = excluded.invite_token, invite_token_expires_at = excluded.invite_token_expires_at,
			        invited_at = excluded.invited_at
			  WHERE support_people.state = 'invited'
			 RETURNING id, practice_id`,
			c.EngagementID, req.Name, req.Email, req.SeesMessages, uuid.NewString(), now.Add(inviteLifetime), now,
		).Scan(&id, &practiceID)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, MsgAlreadyHasAccess, http.StatusConflict)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := portalinvite.QueueSupportInvite(ctx, c.Tx, id); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		answerRecorded(w, r, c, http.StatusCreated, practiceID, activity.ActionSupportPersonInvited)
		tasknudge.Register(ctx, tasknudge.Fire(enq, tasknudge.PortalInvite))
	})
}

// answerRecorded reads the answer, writes the act to the Activity log, and
// only then answers: activity.ScopedTo widens the transaction to the
// Practice, so the read goes first.
func answerRecorded(w apierr.Reply[StateResponse], r *http.Request, c clientauth.Call, status int, practiceID string, action activity.EngagementAction) {
	person, err := read(r.Context(), c.Tx, c.EngagementID)
	if err == nil {
		err = record(r.Context(), c, practiceID, action)
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	w.JSON(status, StateResponse{Person: person})
}

func record(ctx context.Context, c clientauth.Call, practiceID string, action activity.EngagementAction) error {
	if err := activity.RecordOnEngagement(ctx, c.Tx, practiceID, c.EngagementID, activity.ClientActor(c.ClientID), action, nil, activity.ScopedTo(practiceID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("supportperson: record %s: %w", action, err)
	}
	return nil
}

func readInvite(w http.ResponseWriter, r *http.Request, c clientauth.Call) (InviteRequest, bool) {
	var req InviteRequest
	if !apierr.DecodeJSON(w, r, &req) {
		return InviteRequest{}, false
	}
	req.Name = strings.Join(strings.Fields(req.Name), " ")
	req.Email = staffauth.NormalizeAddress(req.Email)

	fields := map[string]string{}
	switch {
	case req.Name == "":
		fields[fieldName] = MsgNameRequired
	case utf8.RuneCountInString(req.Name) > maxNameLength:
		fields[fieldName] = MsgNameTooLong
	}
	switch {
	case req.Email == "":
		fields[fieldEmail] = MsgEmailRequired
	case !staffauth.LooksLikeAddress(req.Email):
		fields[fieldEmail] = MsgEmailMalformed
	default:
		msg, err := addressRefusal(r.Context(), c, req.Email)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return InviteRequest{}, false
		}
		if msg != "" {
			fields[fieldEmail] = msg
		}
	}
	if len(fields) > 0 {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "The invite was not sent", fields)
		return InviteRequest{}, false
	}
	return req, true
}

func addressRefusal(ctx context.Context, c clientauth.Call, address string) (string, error) {
	var own bool
	if err := c.Tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM clients WHERE id = $1 AND lower(email) = lower($3))
		     OR EXISTS (SELECT 1 FROM portal_accounts WHERE identifier = $2 AND lower(sign_in_address) = lower($3))`,
		c.ClientID, c.IdentityUID, address,
	).Scan(&own); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("supportperson: compare address: %w", err)
	}
	if own {
		return MsgEmailYourOwn, nil
	}
	suppressed, err := mailsuppress.Active(ctx, c.Tx, address)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("supportperson: check suppression: %w", err)
	}
	if suppressed {
		return MsgEmailBlocked, nil
	}
	return "", nil
}

// ChangeHandler lets the person see Messages or stops it. The next request
// they make is answered by what is stored here.
func ChangeHandler() apierr.Endpoint[StateResponse] {
	return clientauth.HandlerOf(func(w apierr.Reply[StateResponse], r *http.Request, c clientauth.Call) {
		var req ChangeRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		var practiceID string
		var before bool
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT practice_id, sees_messages FROM support_people WHERE engagement_id = $1 AND state <> 'removed' FOR UPDATE`, c.EngagementID,
		).Scan(&practiceID, &before)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, MsgNobodyHasAccess, http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if before == req.SeesMessages {
			answer(w, r, c, http.StatusOK)
			return
		}
		if _, err := c.Tx.ExecContext(r.Context(),
			`UPDATE support_people SET sees_messages = $2 WHERE engagement_id = $1 AND state <> 'removed'`, c.EngagementID, req.SeesMessages,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		action := activity.ActionSupportPersonMessagesStopped
		if req.SeesMessages {
			action = activity.ActionSupportPersonMessagesShared
		}
		answerRecorded(w, r, c, http.StatusOK, practiceID, action)
	})
}

// RemoveHandler ends the access, or withdraws an invitation nobody has
// accepted. The name stays for the Messages it is on; the address and the
// login go.
func RemoveHandler() apierr.Endpoint[StateResponse] {
	return clientauth.HandlerOf(func(w apierr.Reply[StateResponse], r *http.Request, c clientauth.Call) {
		ctx := r.Context()
		var id, practiceID string
		var login sql.NullString
		err := c.Tx.QueryRowContext(ctx,
			`SELECT id, practice_id, identity_uid FROM support_people WHERE engagement_id = $1 AND state <> 'removed' FOR UPDATE`, c.EngagementID,
		).Scan(&id, &practiceID, &login)
		if errors.Is(err, sql.ErrNoRows) {
			answer(w, r, c, http.StatusOK)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := end(ctx, c.Tx, id, c.EngagementID, login); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		answerRecorded(w, r, c, http.StatusOK, practiceID, activity.ActionSupportPersonRemoved)
	})
}

func end(ctx context.Context, tx *sql.Tx, id, engagementID string, login sql.NullString) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE support_people
		    SET state = 'removed', email = NULL, identity_uid = NULL, invite_token = NULL, invite_token_expires_at = NULL,
		        removed_at = $2, removed_by = 'client'
		  WHERE id = $1`, id, clock.Now(ctx),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("supportperson: end: %w", err)
	}
	if err := portalinvite.StopSupportInvite(ctx, tx, engagementID, portalinvite.RevokedByClient); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("supportperson: stop invite: %w", err)
	}
	if !login.Valid {
		return nil
	}
	return release(ctx, tx, login.String)
}
