package offer

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/staffinvite"
	"doula-cloud/api/internal/tasknudge"
)

// CreateRequest is the body of an Offer. Exactly one target is named:
// staffId for an existing doula Membership, or email for someone who may
// not be Staff anywhere yet -- ADR-0008's "one link joins her to the
// Practice and puts the job in front of her at once".
//
// Employment type is never sent: for a staffId target it is read off her
// own Membership, and the email path always joins her as a contractor
// (GLOSSARY.md's Offer entry). It is what a person is to the business,
// not something a request body gets to assert on her behalf.
//
// clientFirstInitial, clientArea, and dueDate are typed in by the sender,
// not derived from the Engagement or the Client -- the Offer is a copy
// (#230). The UI may pre-fill them; the row holds what was actually sent.
// The one exception is clientArea left blank: CreateHandler prefills it
// from the Client's address_locality (ADR-0017) before validating, so an
// Admin isn't forced to retype what's already on the Client's record --
// the stored value is still a copy, resolved once at send time, never
// re-derived later.
type CreateRequest struct {
	StaffID            string `json:"staffId"`
	Email              string `json:"email"`
	AmountCents        *int64 `json:"amountCents"`
	Terms              string `json:"terms"`
	ClientFirstInitial string `json:"clientFirstInitial"`
	ClientArea         string `json:"clientArea"`
	DueDate            string `json:"dueDate"`
	// CoverFrom and CoverTo are the days asked for, where the Offer is to
	// cover some days of a birth and not the whole of it (#4717): both or
	// neither. A yes puts the Doula on call for those days only.
	CoverFrom string `json:"coverFrom,omitempty"`
	CoverTo   string `json:"coverTo,omitempty"`
	// GetsWork answers "How is the Doula chosen?", and FamilyDecidesBy is the day
	// the family decides by when the family picks (#4289). Both may be left
	// out while the Engagement has a live Offer: that Offer has answered.
	GetsWork        GetsWork `json:"getsWork,omitempty"`
	FamilyDecidesBy string   `json:"familyDecidesBy,omitempty"`
}

// CreateResponse identifies the Offer. It carries neither the Invitation
// token nor the access code: both are mailed to the invited address and
// nowhere else, so an Owner cannot hand herself a link that bypasses
// proving control of that mailbox -- the rule staffauth.InviteResponse
// already follows.
type CreateResponse struct {
	OfferID   string `json:"offerId"`
	ExpiresAt string `json:"expiresAt"`
}

// CreateHandler makes an Offer of one Engagement's work. Owner or Admin
// only. Must be mounted behind staffauth.Middleware.
//
// enq is ADR-0013's Cloud Tasks nudge for the outbox row either target
// queues (the Offer mail, or a staffnotice row for a Staff target),
// registered rather than fired because Middleware's commit -- which
// decides whether that row survives at all -- runs after this handler
// has returned.
//
// Owner and Admin is declared at the mount, not checked here (#1016,
// following #970's and #990's own move): the handler no longer calls
// staffauth.RequireOwnerOrAdmin, because a Doula is refused by the gate
// before this runs. Widening or narrowing this route means editing its
// role list in mount.go.
func CreateHandler(enq tasknudge.Enqueuer) apierr.Endpoint[CreateResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[CreateResponse], r *http.Request, c staffauth.Call) {
		tx, engagementID := c.Tx, c.EngagementID

		var req CreateRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		area, err := resolveClientArea(r.Context(), tx, engagementID, strings.TrimSpace(req.ClientArea))
		if err != nil {
			writeEngagementErr(w, err)
			return
		}
		req.ClientArea = area
		facts, ok := parseFacts(w, req)
		if !ok {
			return
		}

		if err := requireOpenEngagement(r.Context(), tx, engagementID); err != nil {
			writeEngagementErr(w, err)
			return
		}
		// An Offer copies the Client's initial, area and due date to a
		// Doula, which erasure redacts from every Offer it finds (ADR-0027's
		// 2026-10-31 amendment); a new one after it would carry them again.
		if !clientstanding.ActOfferWork.RequireForEngagement(w, r, tx, engagementID) {
			return
		}

		resp, status, code, msg, details := create(r.Context(), tx, c, req, facts)
		if status != http.StatusCreated {
			apierr.Write(w, status, code, msg, details)
			return
		}
		if req.StaffID == "" {
			tasknudge.Register(r.Context(), tasknudge.Fire(enq, tasknudge.EngagementOffer))
		} else {
			tasknudge.Register(r.Context(), tasknudge.Fire(enq, tasknudge.StaffNotice))
		}

		apierr.WriteJSON(w, status, resp)
	}, staffauth.EngagementID())
}

// resolveClientArea returns provided unchanged when the sender typed
// something; otherwise it prefills from the Engagement's Client's
// address_locality (ADR-0017), so an Admin doesn't retype it on every
// send. Still just a copy, per CreateRequest's doc comment: whichever
// value comes back is what parseFacts validates and create() stores --
// the row never re-derives it later.
func resolveClientArea(ctx context.Context, tx *sql.Tx, engagementID, provided string) (string, error) {
	if provided != "" {
		return provided, nil
	}
	var locality sql.NullString
	if err := tx.QueryRowContext(ctx,
		`SELECT c.address_locality FROM clients c
		 JOIN engagements e ON e.client_id = c.id WHERE e.id = $1`,
		engagementID,
	).Scan(&locality); err != nil {
		return "", fmt.Errorf("offer: resolve client area: %w", err)
	}
	return locality.String, nil
}

// facts is the validated, storable form of an Offer's decidable content.
type facts struct {
	clientFirstInitial string
	clientArea         string
	dueDate            time.Time
	terms              sql.NullString
	coverFrom, coverTo sql.NullString
}

// The refusals of the days an Offer asks to have covered.
const (
	MsgCoverDaysMalformed = "Enter the first and the last day to cover, such as 2026-10-09"
	MsgCoverDaysOrder     = "The last day to cover must be on or after the first"
)

// parseCover reads the days to cover: both days, or neither.
func parseCover(w http.ResponseWriter, req CreateRequest) (from, to sql.NullString, ok bool) {
	if req.CoverFrom == "" && req.CoverTo == "" {
		return from, to, true
	}
	first, firstErr := time.Parse(time.DateOnly, req.CoverFrom)
	last, lastErr := time.Parse(time.DateOnly, req.CoverTo)
	if firstErr != nil || lastErr != nil {
		apierr.WriteError(w, MsgCoverDaysMalformed, http.StatusBadRequest)
		return from, to, false
	}
	if last.Before(first) {
		apierr.WriteError(w, MsgCoverDaysOrder, http.StatusBadRequest)
		return from, to, false
	}
	return sql.NullString{String: req.CoverFrom, Valid: true}, sql.NullString{String: req.CoverTo, Valid: true}, true
}

// parseFacts validates the four decidable facts' non-fee half. The fee
// itself is checked against the target's employment type further down,
// where that type is actually known -- for a staffId target it comes off
// her Membership, not off this request.
func parseFacts(w http.ResponseWriter, req CreateRequest) (facts, bool) {
	initial := strings.TrimSpace(req.ClientFirstInitial)
	if initial == "" {
		apierr.WriteError(w, "Enter the first letter of the Client's name", http.StatusBadRequest)
		return facts{}, false
	}
	area := strings.TrimSpace(req.ClientArea)
	if area == "" {
		apierr.WriteError(w, "Enter the area the Client lives in", http.StatusBadRequest)
		return facts{}, false
	}
	dueDate, err := time.Parse(time.DateOnly, strings.TrimSpace(req.DueDate))
	if err != nil {
		apierr.WriteError(w, "Enter the due date", http.StatusBadRequest)
		return facts{}, false
	}
	coverFrom, coverTo, ok := parseCover(w, req)
	if !ok {
		return facts{}, false
	}
	terms := strings.TrimSpace(req.Terms)
	return facts{
		coverFrom:          coverFrom,
		coverTo:            coverTo,
		clientFirstInitial: initial,
		clientArea:         area,
		dueDate:            dueDate,
		terms:              sql.NullString{String: terms, Valid: terms != ""},
	}, true
}

// checkFee enforces 00030's offer_fee_matches_employment_type in Go,
// before Postgres sees it. The CHECK constraint is the real guarantee,
// but a violation aborts the whole transaction rather than returning a
// row this handler could turn into a clean 400 (staffauth/invite.go
// documents the same Postgres behavior), so the readable error has to
// be produced here.
func checkFee(employmentType string, amountCents *int64) (int, string) {
	if employmentType == contractorType {
		if amountCents == nil || *amountCents <= 0 {
			return http.StatusBadRequest, "Enter a fee for this contractor"
		}
		return http.StatusOK, ""
	}
	if amountCents != nil {
		return http.StatusBadRequest, "Leave out the fee. An employee has no separate fee for this care."
	}
	return http.StatusOK, ""
}

// requireOpenEngagement confirms engagementID is an Engagement at the
// caller's Practice (RLS already scopes the read to it) and that it has
// not completed. Offering work on a completed Engagement is the exact
// state completion's own cascade just finished clearing out.
func requireOpenEngagement(ctx context.Context, tx *sql.Tx, engagementID string) error {
	var status string
	if err := tx.QueryRowContext(ctx,
		`SELECT status::text FROM engagements WHERE id = $1`, engagementID,
	).Scan(&status); err != nil {
		return fmt.Errorf("offer: read engagement status: %w", err)
	}
	if status == "completed" {
		return errEngagementCompleted
	}
	return nil
}

// errEngagementCompleted separates "no such Engagement here" from "that
// Engagement is over", which are a 404 and a 409.
var errEngagementCompleted = errors.New("offer: engagement already completed")

const msgWorkCompleted = "That care has ended"

func writeEngagementErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, sql.ErrNoRows):
		apierr.WriteError(w, "This Engagement can't be found", http.StatusNotFound)
	case errors.Is(err, errEngagementCompleted):
		apierr.WriteError(w, msgWorkCompleted, http.StatusConflict)
	default:
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
	}
}

// create resolves the Offer's target and writes the row. The two target
// paths differ in exactly one thing -- whether an Invitation has to be
// minted first -- and converge on the same insert.
func create(ctx context.Context, tx *sql.Tx, c staffauth.Call, req CreateRequest, f facts) (CreateResponse, int, apierr.Code, string, map[string]string) {
	practiceID, engagementID, actorStaffID := c.PracticeID, c.EngagementID, c.StaffID
	// Read once before the target, which can mint an Invitation that a
	// refusal would leave behind, and again under the Engagement's lock.
	if _, refused, err := resolveSet(ctx, tx, practiceID, engagementID, req); err != nil || refused != nil {
		return refuseAnswer(refused)
	}
	target, status, code, msg, details := resolveTarget(ctx, tx, c, req)
	if status != http.StatusOK {
		return CreateResponse{}, status, code, msg, details
	}
	if status, msg := checkFee(target.employmentType, req.AmountCents); status != http.StatusOK {
		return CreateResponse{}, status, apierr.CodeForStatus(status), msg, nil
	}

	isCompleted, err := lockEngagement(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CreateResponse{}, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError, nil
	}
	if isCompleted {
		return CreateResponse{}, http.StatusConflict, apierr.CodeConflict, msgWorkCompleted, nil
	}
	set, refused, err := resolveSet(ctx, tx, practiceID, engagementID, req)
	if err != nil || refused != nil {
		return refuseAnswer(refused)
	}

	now := clock.Now(ctx)
	open, err := hasOpenOffer(ctx, tx, engagementID, target, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CreateResponse{}, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError, nil
	}
	if open {
		msg, details := openOfferRefusal(target)
		return CreateResponse{}, http.StatusConflict, apierr.CodeConflict, msg, details
	}
	if err := set.write(ctx, tx, engagementID, actorStaffID, now); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CreateResponse{}, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError, nil
	}

	// TransitionOffer: the row starts in the column's default, 'offered',
	// sent and timed on the one clock its lapse is read on.
	expiresAt := set.expiresAt(now)
	var offerID string
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO engagement_offers
		     (engagement_id, staff_id, invitation_id, employment_type, amount_cents, terms,
		      client_first_initial, client_area, due_date, offered_by, offered_at, expires_at, access_code_digest, family_pick_id, cover_from, cover_to)
		 VALUES ($1, $2, $3, $4::employment_type, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::date, $16::date)
		 RETURNING id`,
		engagementID, target.staffID, target.invitationID, target.employmentType, req.AmountCents, f.terms,
		f.clientFirstInitial, f.clientArea, f.dueDate, actorStaffID, now, expiresAt, target.accessCodeDigest, set.familyPickID, f.coverFrom, f.coverTo,
	).Scan(&offerID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CreateResponse{}, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError, nil
	}
	if target.staffID.Valid {
		if err := tellAsked(ctx, tx, c, offerID, target.staffID.String); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return CreateResponse{}, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError, nil
		}
	}
	if target.invitationID.Valid {
		if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, activity.StaffActor(actorStaffID), activity.ActionOfferSent, nil, activity.About(activity.DiffKeyOfferID, offerID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return CreateResponse{}, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError, nil
		}
		if err := queue(ctx, tx, offerID, target.inviteToken, target.accessCode); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return CreateResponse{}, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError, nil
		}
		// The Invitation's token was just rotated by MintInvitation, so a
		// Staff invitation email still sitting unsent in its own outbox
		// would mail a token that no longer opens anything. Refresh it in
		// place rather than queueing a second one: she is getting the
		// Offer's email, which carries the same link.
		if err := staffinvite.Refresh(ctx, tx, target.invitationID.String, target.inviteToken); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return CreateResponse{}, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError, nil
		}
	}

	return CreateResponse{OfferID: offerID, ExpiresAt: expiresAt.UTC().Format(time.RFC3339)}, http.StatusCreated, "", "", nil
}

// refuseAnswer answers a refusal of who gets the work, and a failure to read
// it when refused is nil.
func refuseAnswer(refused *answerRefusal) (CreateResponse, int, apierr.Code, string, map[string]string) {
	if refused == nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return CreateResponse{}, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError, nil
	}
	msg, details := apierr.FieldDetails(refused.field, refused.msg)
	return CreateResponse{}, refused.status, apierr.CodeForStatus(refused.status), msg, details
}

// openOfferRefusal says who already holds an open Offer, against the field
// the sender named the target in.
func openOfferRefusal(target offerTarget) (string, map[string]string) {
	if target.staffID.Valid {
		return apierr.FieldDetails("staffId", "Select another Doula. This Doula already has an open Offer for this Client.")
	}
	return apierr.FieldDetails("email", "Enter another email address. This one already has an open Offer for this Client.")
}

// hasOpenOffer reports whether target already holds an Offer on
// engagementID that is live at now (offer_live_at). It is read under the
// Engagement's lock, so 00030's two partial unique indexes, which enforce the
// same thing, are never what refuses a second Offer: a violation would abort
// the transaction, and with it the stored answer to an Idempotency-Key.
func hasOpenOffer(ctx context.Context, tx *sql.Tx, engagementID string, target offerTarget, now time.Time) (bool, error) {
	var open bool
	err := tx.QueryRowContext(ctx,
		`SELECT EXISTS(
			SELECT 1 FROM engagement_offers
			WHERE engagement_id = $1 AND offer_live_at(state, expires_at, $4)
			  AND (staff_id = $2 OR invitation_id = $3)
		)`,
		engagementID, target.staffID, target.invitationID, now,
	).Scan(&open)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return false, fmt.Errorf("offer: check open offer: %w", err)
	}
	return open, nil
}

// offerSentDiff names the Doula an Offer went to when they are already Staff
// of the Practice (#3105); an Offer to someone not yet on it names no one.
func offerSentDiff(staffID string) []byte {
	encoded, err := json.Marshal(map[string]string{activity.DiffKeyAttachedStaffID: staffID})
	if err != nil {
		// coverage:ignore reason: a map of strings always marshals
		return nil
	}
	return encoded
}
