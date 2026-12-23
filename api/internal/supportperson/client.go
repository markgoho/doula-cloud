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

// InviteHandler invites one person. While an invitation still waits, inviting
// the same address again sends it a new link, and inviting another ends the
// first person's row and starts one of its own, so the Activity log keeps
// both. Either way the old link stops working. It never says whether the
// address already signs in to DoulaCloud.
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

		var acts []act
		waiting, err := findOpen(ctx, c.Tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if waiting != nil && State(waiting.state) == StateAccepted {
			apierr.WriteError(w, MsgAlreadyHasAccess, http.StatusConflict)
			return
		}
		if waiting != nil && waiting.email != req.Email {
			if err := end(ctx, c.Tx, waiting.id, c.EngagementID, waiting.login); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				internalError(w)
				return
			}
			acts = append(acts, act{action: activity.ActionSupportPersonRemoved, person: waiting.id})
		}

		var id, practiceID string
		now := clock.Now(ctx)
		err = c.Tx.QueryRowContext(ctx,
			`INSERT INTO support_people (practice_id, engagement_id, name, email, sees_messages, invite_token, invite_token_expires_at, invited_at)
			 SELECT e.practice_id, e.id, $2, $3, $4, $5, $6, $7 FROM engagements e WHERE e.id = $1
			 ON CONFLICT (engagement_id) WHERE state <> 'removed'
			 DO UPDATE SET name = excluded.name, sees_messages = excluded.sees_messages,
			        invite_token = excluded.invite_token, invite_token_expires_at = excluded.invite_token_expires_at,
			        invited_at = excluded.invited_at
			  WHERE support_people.state = 'invited' AND support_people.email = excluded.email
			 RETURNING id, practice_id`,
			c.EngagementID, req.Name, req.Email, req.SeesMessages, uuid.NewString(), now.Add(inviteLifetime), now,
		).Scan(&id, &practiceID)
		if errors.Is(err, sql.ErrNoRows) {
			// coverage:ignore reason: findOpen saw no such row a moment ago; only a second invite racing this one reaches it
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
		acts = append(acts, act{action: activity.ActionSupportPersonInvited, person: id, diff: map[string]bool{activity.DiffKeySeesMessages: req.SeesMessages}})
		answerRecorded(w, r, c, http.StatusCreated, practiceID, acts...)
		tasknudge.Register(ctx, tasknudge.Fire(enq, tasknudge.PortalInvite))
	})
}

// open is the access on an Engagement that has not ended, waiting or taken up.
type open struct {
	id, practiceID, state, email string
	seesMessages                 bool
	login                        sql.NullString
}

// findOpen locks and reads it, nil where there is none.
func findOpen(ctx context.Context, tx *sql.Tx, engagementID string) (*open, error) {
	var o open
	err := tx.QueryRowContext(ctx,
		`SELECT id, practice_id, state::text, email, sees_messages, identity_uid
		   FROM support_people WHERE engagement_id = $1 AND state <> 'removed' FOR UPDATE`, engagementID,
	).Scan(&o.id, &o.practiceID, &o.state, &o.email, &o.seesMessages, &o.login)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil //nolint:nilnil // nobody else has access is an answer, not a failure
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("supportperson: find open: %w", err)
	}
	return &o, nil
}

// act is one Activity entry about one Support Person.
type act struct {
	action activity.EngagementAction
	person string
	diff   any
}

// answerRecorded reads the answer, writes the acts to the Activity log, and
// only then answers: activity.ScopedTo widens the transaction to the
// Practice, so the read goes first.
func answerRecorded(w apierr.Reply[StateResponse], r *http.Request, c clientauth.Call, status int, practiceID string, acts ...act) {
	person, err := read(r.Context(), c.Tx, c.EngagementID)
	if err == nil {
		err = record(r.Context(), c, practiceID, acts)
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	w.JSON(status, StateResponse{Person: person})
}

// record writes acts in order. Entries of one instant are read in the order of
// their ids, and a version 7 id is later than the one made before it.
func record(ctx context.Context, c clientauth.Call, practiceID string, acts []act) error {
	for _, a := range acts {
		id, err := uuid.NewV7()
		if err != nil {
			// coverage:ignore reason: the system's random source failing, not exercised by unit tests
			return fmt.Errorf("supportperson: activity id: %w", err)
		}
		if err := activity.RecordOnEngagement(ctx, c.Tx, practiceID, c.EngagementID, activity.ClientActor(c.ClientID), a.action, a.diff,
			activity.ScopedTo(practiceID), activity.WithID(id.String()), activity.About(activity.DiffKeySupportPersonID, a.person)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("supportperson: record %s: %w", a.action, err)
		}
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
		person, err := findOpen(r.Context(), c.Tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if person == nil {
			apierr.WriteError(w, MsgNobodyHasAccess, http.StatusNotFound)
			return
		}
		if person.seesMessages == req.SeesMessages {
			answer(w, r, c, http.StatusOK)
			return
		}
		if _, err := c.Tx.ExecContext(r.Context(),
			`UPDATE support_people SET sees_messages = $2 WHERE id = $1`, person.id, req.SeesMessages,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		action := activity.ActionSupportPersonMessagesStopped
		if req.SeesMessages {
			action = activity.ActionSupportPersonMessagesShared
		}
		answerRecorded(w, r, c, http.StatusOK, person.practiceID, act{action: action, person: person.id})
	})
}

// RemoveHandler ends the access, or withdraws an invitation nobody has
// accepted. The name stays for the Messages it is on; the address and the
// login go.
func RemoveHandler() apierr.Endpoint[StateResponse] {
	return clientauth.HandlerOf(func(w apierr.Reply[StateResponse], r *http.Request, c clientauth.Call) {
		ctx := r.Context()
		person, err := findOpen(ctx, c.Tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if person == nil {
			answer(w, r, c, http.StatusOK)
			return
		}
		if err := end(ctx, c.Tx, person.id, c.EngagementID, person.login); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		answerRecorded(w, r, c, http.StatusOK, person.practiceID, act{action: activity.ActionSupportPersonRemoved, person: person.id})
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
