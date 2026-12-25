package offer

import (
	"context"
	"crypto/subtle"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/staffauth"
)

// PreAccountOffer is what someone who is not Staff anywhere yet reads
// about work she has been offered: ADR-0008's four decidable facts --
// Client first initial, general area, exact due date, her fee -- plus the
// free-text terms, and nothing else. No Client name, no Engagement id, no
// Practice name, no Contract figure. The read is a copy of the Offer row,
// with the day of the set it is in; it joins no table that holds the Client,
// which is what makes "the Offer is a copy, never a view" true at the query
// level and not only in prose.
type PreAccountOffer struct {
	OfferID            string  `json:"offerId"`
	State              State   `json:"state"`
	ClientFirstInitial string  `json:"clientFirstInitial"`
	ClientArea         string  `json:"clientArea"`
	DueDate            string  `json:"dueDate"`
	AmountCents        *int64  `json:"amountCents,omitempty"`
	Terms              *string `json:"terms,omitempty"`
	ExpiresAt          string  `json:"expiresAt"`
	// GetsWork and FamilyDecidesBy are who gets the work and the day the
	// family decides by when they pick (#4289).
	GetsWork        GetsWork `json:"getsWork"`
	FamilyDecidesBy string   `json:"familyDecidesBy,omitempty"`
}

// ReadHandler is the pre-account Offer read (#230), behind neither a
// Staff nor a Client session. It is authenticated by two things
// together: the Invitation token from the emailed link, and the six-digit
// code mailed to the same address. Both travel in a POST body, because the
// request log keeps a URL (#4012), and the code is bounded
// to maxAccessCodeAttempts guesses per Offer (00041) because a six-digit
// secret in front of an unauthenticated endpoint is otherwise a 10^6
// space anyone may walk.
//
// db must be the low-privilege app_runtime connection: the whole read
// runs under 00041's engagement_offers_token_lookup policy, keyed on the
// token digest set below, so a request carrying a token opens exactly the
// Offers that token was mailed with and nothing else.
func ReadHandler(db *sql.DB) apierr.Endpoint[PreAccountOffer] {
	return apierr.Bind[PreAccountOffer](http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req ReadByTokenRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		withTokenTx(w, r, db, strings.TrimSpace(req.Token), strings.TrimSpace(req.Code), func(_ context.Context, _ *sql.Tx, o PreAccountOffer) (any, int, string) {
			return o, http.StatusOK, ""
		})
	}))
}

// ReadByTokenRequest is the body of the pre-account read.
type ReadByTokenRequest struct {
	Token string `json:"token"`
	Code  string `json:"code"`
}

// DeclineByTokenRequest is the body of a pre-account decline: the same
// two credentials the read takes, and the reason, when one is given.
type DeclineByTokenRequest struct {
	Token  string `json:"token"`
	Code   string `json:"code"`
	Reason string `json:"reason,omitempty"`
}

// DeclineByTokenHandler lets the pre-account reader turn the work down
// without joining the Practice first. Accepting cannot work this way --
// engagement_attachments.staff_id is NOT NULL, so acceptance needs the
// person to exist, which means going through the Invitation and creating
// an account -- but declining must not require joining a Practice in
// order to say no to it.
//
// decided_by is NULL here for the same reason ADR-0008 leaves it NULL on
// completion's cascade: there is no staff row, and inventing one would
// record a person who does not exist. The audit answer is the row itself
// -- decided_by_kind 'invitee' (TransitionDeclineByToken), the Invitation
// it names, and the moment it was decided, which together identify the
// holder of a token and a mailed code.
func DeclineByTokenHandler(db *sql.DB) apierr.Endpoint[DecisionResponse] {
	return apierr.Bind[DecisionResponse](http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req DeclineByTokenRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		// Both checked before withTokenTx: a request refused here must not
		// spend one of 00041's bounded code-guess attempts (#473).
		if !staffauth.RequireConfirmed(w, r) {
			return
		}
		reason, ok := parseDeclineReason(w, req.Reason)
		if !ok {
			return
		}
		withTokenTx(w, r, db, strings.TrimSpace(req.Token), strings.TrimSpace(req.Code),
			func(ctx context.Context, tx *sql.Tx, o PreAccountOffer) (any, int, string) {
				if o.State == StateDeclined {
					return DecisionResponse{OfferID: o.OfferID, State: StateDeclined}, http.StatusOK, ""
				}
				if ok, refusal := TransitionDeclineByToken.Check(o.State); !ok {
					return nil, http.StatusConflict, refusal
				}
				if _, err := tx.ExecContext(ctx,
					TransitionDeclineByToken.update(`id = $3`, ""),
					clock.Now(ctx), nil, o.OfferID,
				); err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					return nil, http.StatusInternalServerError, apierr.MsgInternalError
				}
				if err := storeDeclineReason(ctx, tx, o.OfferID, reason); err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					return nil, http.StatusInternalServerError, apierr.MsgInternalError
				}
				if err := recordPreAccountDecline(ctx, tx, o.OfferID); err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					return nil, http.StatusInternalServerError, apierr.MsgInternalError
				}
				return DecisionResponse{OfferID: o.OfferID, State: StateDeclined}, http.StatusOK, ""
			})
	}))
}

// recordPreAccountDecline writes #476's activity row for a decline
// reached through the token door -- no Staff row exists yet to name
// (ADR-0008 forbids inventing one: "that would misrecord a human action
// that did not happen"), and this is not a Client acting either, so
// actor_kind 'system' is the closest of activity's three kinds without
// misattributing the act to DoulaCloud itself; the row's own decided_at
// and the Invitation it names remain the fuller audit answer, per this
// file's existing doc comment. This handler runs on withTokenTx's own
// db.BeginTx, outside staffauth.Middleware, so app.current_practice_id
// is never set -- activity.ScopedTo widens it as part of the Record
// call below.
func recordPreAccountDecline(ctx context.Context, tx *sql.Tx, offerID string) error {
	// engagement_offers is read directly (engagement_offers_token_lookup,
	// 00041), never joined to engagements: engagements carries only the
	// practice-tier RLS policy, which app.current_practice_id -- not yet
	// set on this route -- would need to pass. practice_id instead comes
	// from practice_invitations, which every Offer reaching this
	// unauthenticated handler carries an invitation_id for (only an
	// email-target Offer is ever declined by token) and which is
	// likewise reachable without app.current_practice_id via
	// practice_invitations' own row this same token already opened.
	var engagementID, invitationID string
	if err := tx.QueryRowContext(ctx,
		`SELECT engagement_id, invitation_id FROM engagement_offers WHERE id = $1`, offerID,
	).Scan(&engagementID, &invitationID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: resolve offer for pre-account decline: %w", err)
	}
	var practiceID string
	if err := tx.QueryRowContext(ctx,
		`SELECT practice_id FROM practice_invitations WHERE id = $1`, invitationID,
	).Scan(&practiceID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: resolve practice for pre-account decline: %w", err)
	}
	if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, activity.SystemActor(), activity.ActionOfferDeclined, nil, activity.ScopedTo(practiceID), activity.About(activity.DiffKeyOfferID, offerID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: record pre-account decline: %w", err)
	}
	return nil
}

// withTokenTx opens a transaction on the token-lookup door, resolves the
// one Offer the token and code together open, runs fn, and commits. Both
// pre-account routes share it because both need exactly the same
// authentication, expiry handling, and attempt accounting -- and because
// a second copy of that logic is the shape of a hole.
func withTokenTx(w http.ResponseWriter, r *http.Request, db *sql.DB, token, code string,
	fn func(context.Context, *sql.Tx, PreAccountOffer) (any, int, string)) {
	offerID := r.PathValue("offerId")
	if !staffauth.ParseUUID(w, "Offer", offerID) {
		return
	}
	if token == "" || code == "" {
		apierr.WriteError(w, "Enter the code from your email", http.StatusBadRequest)
		return
	}

	tx, ok := dbtx.Begin(w, r, db)
	if !ok {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
		return
	}
	defer dbtx.Rollback(tx)

	offer, status, refusalCode, msg := resolveByToken(r.Context(), tx, offerID, token, code)
	if status != http.StatusOK {
		// A wrong code is a write -- the attempt counter moved -- and that
		// discovery is worth keeping, the same reasoning acceptInvite
		// applies to an expiry it flips on the way past.
		if status == http.StatusForbidden {
			if !dbtx.Commit(w, tx) {
				// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
				return
			}
		}
		if refusalCode == "" {
			refusalCode = apierr.CodeForStatus(status)
		}
		apierr.Write(w, status, refusalCode, msg, nil)
		return
	}

	body, status, msg := fn(r.Context(), tx, offer)
	if status != http.StatusOK {
		apierr.WriteError(w, msg, status)
		return
	}
	if !dbtx.Commit(w, tx) {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
		return
	}
	apierr.WriteJSON(w, http.StatusOK, body)
}

// resolveByToken opens the token-lookup door, finds the Offer, checks the
// code, and expires the Offer if it has run past its own expires_at.
//
// A wrong token and a wrong code are the same 403, and a token that opens
// nothing is a 404 with no detail: whoever is holding a link they were
// not sent learns only that it does not work.
//
// The apierr.Code returned alongside the status is empty for every
// refusal that wants the default for its status; only the exhausted
// guess counter names one, because ratelimit.Wrap answers this same
// route with the other kind of 429 (#846).
func resolveByToken(ctx context.Context, tx *sql.Tx, offerID, token, code string) (PreAccountOffer, int, apierr.Code, string) {
	if _, err := tx.ExecContext(ctx,
		`SELECT set_config('app.invite_token_digest', $1, true)`, staffauth.TokenDigest(token),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return PreAccountOffer{}, http.StatusInternalServerError, "", apierr.MsgInternalError
	}

	var o PreAccountOffer
	var expiresAt time.Time
	var dueDate sql.NullTime
	var amountCents sql.NullInt64
	var initial, area, terms, codeDigest, decidesBy sql.NullString
	var attempts int
	err := tx.QueryRowContext(ctx,
		`SELECT id, state::text, client_first_initial, client_area, due_date, amount_cents, terms,
		        expires_at, access_code_digest, access_code_attempts,
		        (SELECT fp.family_decides_by::text FROM family_picks fp WHERE fp.id = family_pick_id)
		   FROM engagement_offers WHERE id = $1`,
		offerID,
	).Scan(&o.OfferID, &o.State, &initial, &area, &dueDate, &amountCents, &terms,
		&expiresAt, &codeDigest, &attempts, &decidesBy)
	if errors.Is(err, sql.ErrNoRows) {
		return PreAccountOffer{}, http.StatusNotFound, "", "This Offer can't be found"
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return PreAccountOffer{}, http.StatusInternalServerError, "", apierr.MsgInternalError
	}

	if attempts >= maxAccessCodeAttempts {
		return PreAccountOffer{}, http.StatusTooManyRequests, apierr.CodeOfferCodeExhausted,
			"That's too many wrong codes. Ask the Practice to send this Offer again."
	}
	if subtle.ConstantTimeCompare([]byte(codeDigest.String), []byte(staffauth.TokenDigest(code))) != 1 {
		if _, err := tx.ExecContext(ctx,
			`UPDATE engagement_offers SET access_code_attempts = access_code_attempts + 1 WHERE id = $1`, o.OfferID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return PreAccountOffer{}, http.StatusInternalServerError, "", apierr.MsgInternalError
		}
		return PreAccountOffer{}, http.StatusForbidden, "", "That code isn't right"
	}

	if err := recordLapses(ctx, tx, byID, o.OfferID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return PreAccountOffer{}, http.StatusInternalServerError, "", apierr.MsgInternalError
	}
	o.State = StateAt(o.State, expiresAt, clock.Now(ctx))

	o.ClientFirstInitial, o.ClientArea, o.DueDate = clientFields(initial, area, dueDate)
	o.ExpiresAt = expiresAt.UTC().Format(time.RFC3339)
	o.AmountCents = nullableInt64(amountCents)
	o.Terms = nullableString(terms)
	o.GetsWork, o.FamilyDecidesBy = getsWorkOf(decidesBy), decidesBy.String
	// #230: the read lapses at once on any terminal state -- she opens
	// the link in March and gets a closed Offer, not the Client's due
	// date. The link keeps working; what it serves is the fact of the
	// asking, so a declined Offer does not leave a stranger holding a
	// Client's details indefinitely.
	lapseClientFields(o.State, &o.ClientFirstInitial, &o.ClientArea, &o.DueDate)
	return o, http.StatusOK, "", ""
}
