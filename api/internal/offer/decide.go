package offer

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"unicode/utf8"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/attachmentstate"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/familypick"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/personname"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/staffnotice"
)

// DecisionResponse reports the state an Offer ended up in. It is the same
// shape for accept, decline, and withdraw so a caller reads one field to
// find out what happened.
//
// An accept also names the Engagement and its Client (#2268): she is
// attached by the time the response is written, so her reach now covers
// both, and the screen can say whose work is hers and link to it.
type DecisionResponse struct {
	OfferID        string              `json:"offerId"`
	State          State               `json:"state"`
	EngagementID   string              `json:"engagementId,omitempty"`
	EngagementKind engagementkind.Kind `json:"engagementKind,omitempty"`
	ClientName     string              `json:"clientName,omitempty"`
}

// AcceptHandler takes an Offer. Acceptance is what mints the granted
// attachment, with the fee and terms copied onto it so nothing can later
// rewrite what she agreed to (#229), and it is what closes every other
// open Offer on the same Engagement as superseded -- fan-out is uncapped
// and the first yes wins.
//
// The race is this handler's to own, not the database's: 00030's two
// partial unique indexes enforce "at most one open Offer per target",
// which is a different statement from "only one of N concurrent
// acceptances wins". The row lock on the Engagement below is what makes
// the second one true -- two accepts of two different Offer rows would
// otherwise each pass their own TransitionAccept guard.
//
// The Doula role is read here, under the lock a change of roles waits for,
// and not off the caller's Reader (#4124): it can have gone since the Offer
// was sent, or since this request began.
//
// Must be mounted behind staffauth.Middleware.
func AcceptHandler() apierr.Endpoint[DecisionResponse] {
	return sayYes(TransitionAccept, accept)
}

// sayYes is the shape of the two yeses: t's own refusals, the Doula role read
// under the lock a change of roles waits for, and run.
func sayYes(t Transition, run func(ctx context.Context, tx *sql.Tx, practiceID, engagementID, offerID, staffID string) (DecisionResponse, int, apierr.Code, string)) apierr.Endpoint[DecisionResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[DecisionResponse], r *http.Request, c staffauth.Call) {
		isDoula, err := lockDoulaRole(r.Context(), c.Tx, c.PracticeID, c.StaffID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		decide(w, r, c, func(ctx context.Context, tx *sql.Tx, practiceID, engagementID, offerID, staffID string) (DecisionResponse, int, apierr.Code, string) {
			var state State
			var isFamilyPick bool
			if err := tx.QueryRowContext(ctx,
				`SELECT offer_state_at(state, expires_at, $2)::text, family_pick_id IS NOT NULL FROM engagement_offers WHERE id = $1`,
				offerID, clock.Now(ctx),
			).Scan(&state, &isFamilyPick); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return failed()
			}
			if t.To == StateAvailable && state == StateAvailable {
				return DecisionResponse{OfferID: offerID, State: state}, http.StatusOK, "", ""
			}
			if ok, refusal := t.Check(state); !ok {
				return DecisionResponse{}, http.StatusConflict, apierr.CodeConflict, refusal
			}
			if isFamilyPick != (t.To == StateAvailable) {
				if isFamilyPick {
					return DecisionResponse{}, http.StatusConflict, apierr.CodeConflict, MsgFamilyPicks
				}
				return DecisionResponse{}, http.StatusConflict, apierr.CodeConflict, MsgFirstYes
			}
			if !isDoula {
				return DecisionResponse{}, http.StatusConflict, apierr.CodeDoulaRoleRequired, MsgDoulaRoleRequired
			}
			return run(ctx, tx, practiceID, engagementID, offerID, staffID)
		})
	}, staffauth.PathID("Offer", "offerId"))
}

// MsgFamilyPicks and MsgFirstYes refuse the yes that belongs to the other
// kind of Offer.
const (
	MsgFamilyPicks = "The family picks the Doula. You can say you're available."
	MsgFirstYes    = "This goes to the first Doula to say yes. You can accept it."
)

// AvailableHandler says yes to an Offer whose work goes to the Doula the
// family picks (#4289). It attaches nobody and opens nothing of the Client's:
// the yes holds until the end of the day the family decides by, and the Doula
// can take it back with a decline until somebody is booked.
//
// Must be mounted behind staffauth.Middleware.
func AvailableHandler() apierr.Endpoint[DecisionResponse] {
	return sayYes(TransitionAvailable, available)
}

func available(ctx context.Context, tx *sql.Tx, practiceID, engagementID, offerID, staffID string) (DecisionResponse, int, apierr.Code, string) {
	var isShown bool
	var familyPickID string
	if err := tx.QueryRowContext(ctx,
		TransitionAvailable.update(`id = $3 AND staff_id = $4`, `shown_at IS NOT NULL, family_pick_id`),
		clock.Now(ctx), nil, offerID, staffID,
	).Scan(&isShown, &familyPickID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return failed()
	}
	if isShown {
		if err := tellClient(ctx, tx, practiceID, familyPickID, offerID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return failed()
		}
	}
	if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, activity.StaffActor(staffID), activity.ActionOfferAvailable, nil, activity.About(activity.DiffKeyOfferID, offerID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return failed()
	}
	return DecisionResponse{OfferID: offerID, State: StateAvailable}, http.StatusOK, "", ""
}

// MaxDeclineReasonRunes bounds the reason a decline may carry; 00291's
// CHECK holds the column to the same number.
const MaxDeclineReasonRunes = 500

// DeclineRequest is the optional body of a decline. A decline with no body,
// or a blank reason, is complete.
type DeclineRequest struct {
	Reason string `json:"reason"`
}

// DeclineHandler turns an Offer down, with a reason when one is given
// (#3328, which reverses #229's "no reason field"). Declining does not bar a
// re-offer -- 00030's partial index only covers an Offer stored as open, so
// the Practice may offer the same Engagement again, and #229 explicitly
// wants it to be able to.
func DeclineHandler() apierr.Endpoint[DecisionResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[DecisionResponse], r *http.Request, c staffauth.Call) {
		var req DeclineRequest
		if !apierr.DecodeJSONOptional(w, r, &req) {
			return
		}
		reason, ok := parseDeclineReason(w, req.Reason)
		if !ok {
			return
		}
		decide(w, r, c, func(ctx context.Context, tx *sql.Tx, practiceID, engagementID, offerID, staffID string) (DecisionResponse, int, apierr.Code, string) {
			return decline(ctx, tx, practiceID, engagementID, offerID, staffID, reason)
		})
	}, staffauth.PathID("Offer", "offerId"))
}

// parseDeclineReason trims reason and refuses one over the limit.
func parseDeclineReason(w http.ResponseWriter, reason string) (string, bool) {
	reason = strings.TrimSpace(reason)
	if utf8.RuneCountInString(reason) > MaxDeclineReasonRunes {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "reason",
			fmt.Sprintf("Use %d characters or fewer for the reason", MaxDeclineReasonRunes))
		return "", false
	}
	return reason, true
}

// storeDeclineReason keeps reason on an Offer this transaction has just
// declined. Only client.Erase empties client_first_initial, so an Offer
// about an erased Client takes no new free text.
func storeDeclineReason(ctx context.Context, tx *sql.Tx, offerID, reason string) error {
	if reason == "" {
		return nil
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE engagement_offers SET decline_reason = $2 WHERE id = $1 AND client_first_initial IS NOT NULL`,
		offerID, reason,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: store decline reason: %w", err)
	}
	return nil
}

// decide is the shape accept and decline share: lock the Engagement the
// Offer sits under, run the decision, answer.
func decide(w apierr.Reply[DecisionResponse], r *http.Request, c staffauth.Call, run func(context.Context, *sql.Tx, string, string, string, string) (DecisionResponse, int, apierr.Code, string)) {
	offerID := c.ID("offerId")
	engagementID, status, msg := lockOwnOffer(r.Context(), c.Tx, offerID, c.StaffID)
	if status != http.StatusOK {
		apierr.WriteError(w, msg, status)
		return
	}
	resp, status, code, msg := run(r.Context(), c.Tx, c.PracticeID, engagementID, offerID, c.StaffID)
	if status != http.StatusOK {
		apierr.Write(w, status, code, msg, nil)
		return
	}
	apierr.WriteJSON(w, http.StatusOK, resp)
}

// MsgDoulaRoleRequired is what a person who no longer holds the Doula role
// is told on accepting an Offer that is still open.
const MsgDoulaRoleRequired = "You need the Doula role to accept this Offer. Ask an Owner or an Admin of this Practice to add it."

// lockDoulaRole reports whether staffID holds the Doula role, and holds the
// Membership FOR SHARE so that a change to it waits for this transaction. It
// comes before the Engagement's lock, the order an Offer takes them in as it
// is sent.
func lockDoulaRole(ctx context.Context, tx *sql.Tx, practiceID, staffID string) (isDoula bool, err error) {
	err = tx.QueryRowContext(ctx,
		`SELECT $1 = ANY(roles::text[]) FROM practice_memberships WHERE practice_id = $2 AND staff_id = $3 FOR SHARE`,
		doulaRole, practiceID, staffID,
	).Scan(&isDoula)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("offer: lock the Doula role: %w", err)
	}
	return isDoula, nil
}

func failed() (DecisionResponse, int, apierr.Code, string) {
	// coverage:ignore reason: every caller is a DB failure, not exercised by unit tests
	return DecisionResponse{}, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
}

// accept runs the whole acceptance in one locked window. attached_by is the
// accepter: an Offer's attachment is opened by the Doula's own agreement, not
// by the Practice reaching in.
func accept(ctx context.Context, tx *sql.Tx, practiceID, engagementID, offerID, staffID string) (DecisionResponse, int, apierr.Code, string) {
	resp, _, status, code, msg := take(ctx, tx, TransitionAccept, practiceID, engagementID, offerID, staffID, activity.ActionOfferAccepted, nil)
	return resp, status, code, msg
}

// take gives the work to the Doula one Offer is to, by actorStaffID's act:
// the Offer closes along t, every other live Offer on the Engagement closes
// as superseded, and the Doula is attached with the fee and terms on the
// Offer. An Offer to cover some days puts the Doula on call for those (#4717). An acceptance and a booking are both this. It returns the ids of the
// Offers it closed.
func take(ctx context.Context, tx *sql.Tx, t Transition, practiceID, engagementID, offerID, actorStaffID string, action activity.EngagementAction, diff []byte) (DecisionResponse, []string, int, apierr.Code, string) {
	fail := func() (DecisionResponse, []string, int, apierr.Code, string) {
		// coverage:ignore reason: every caller is a DB failure, not exercised by unit tests
		return DecisionResponse{}, nil, http.StatusInternalServerError, apierr.CodeInternal, apierr.MsgInternalError
	}
	now := clock.Now(ctx)
	var doulaID string
	var amountCents sql.NullInt64
	var terms, coverFrom, coverTo sql.NullString
	err := tx.QueryRowContext(ctx,
		t.update(`id = $3`, `staff_id, amount_cents, terms, cover_from::text, cover_to::text`),
		now, actorStaffID, offerID,
	).Scan(&doulaID, &amountCents, &terms, &coverFrom, &coverTo)
	if errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: the caller read the state under this lock, so only an Offer that lapses between the two reads of the clock lands here
		return DecisionResponse{}, nil, http.StatusConflict, apierr.CodeConflict, refusal(ctx, tx, t, offerID)
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fail()
	}
	if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, activity.StaffActor(actorStaffID), action, diff, activity.About(activity.DiffKeyOfferID, offerID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fail()
	}

	// Every other live Offer on this Engagement loses, named to the person
	// whose act closed it -- the supersession has a human cause and records
	// it, unlike completion's cascade (ADR-0008). One that had lapsed was
	// recorded as expired before this, and the guard would pass it over even
	// if it had not been.
	supersededIDs, err := dbtx.Strings(ctx, tx,
		TransitionSupersede.update(`engagement_id = $3 AND id <> $4`, `id`),
		now, actorStaffID, engagementID, offerID,
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fail()
	}
	for _, supersededOfferID := range supersededIDs {
		diff, err := json.Marshal(map[string]string{"supersededOfferId": supersededOfferID, "acceptedOfferId": offerID})
		if err != nil {
			// coverage:ignore reason: a map of strings always marshals cleanly, not exercised by unit tests
			return fail()
		}
		if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, activity.StaffActor(actorStaffID), activity.ActionOfferSuperseded, diff, activity.About(activity.DiffKeyOfferID, supersededOfferID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fail()
		}
	}

	var wasOnBirth bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM engagement_attachments WHERE engagement_id = $1 AND staff_id = $2 AND state = 'granted')`,
		engagementID, doulaID,
	).Scan(&wasOnBirth); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fail()
	}
	if err := attachmentstate.Grant(ctx, tx, engagementID, doulaID, actorStaffID, nullableInt64(amountCents), nullableString(terms), now); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fail()
	}

	if coverFrom.Valid {
		if err := (oncall.Taken{
			PracticeID: practiceID, EngagementID: engagementID, StaffID: doulaID, ActorStaffID: actorStaffID,
			Days: oncall.Window{Start: coverFrom.String, End: coverTo.String}, WasOnBirth: wasOnBirth,
		}).Take(ctx, tx); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fail()
		}
	}

	// Read through the actor's own reach, which for an accepter the
	// Attachment above has just opened in this transaction.
	var kind, givenName string
	var preferredName, familyName sql.NullString
	if err := tx.QueryRowContext(ctx,
		`SELECT e.kind::text, c.given_name, c.preferred_name, c.family_name
		   FROM engagements e JOIN clients c ON c.id = e.client_id
		  WHERE e.id = $1`,
		engagementID,
	).Scan(&kind, &givenName, &preferredName, &familyName); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fail()
	}

	return DecisionResponse{
		OfferID:        offerID,
		State:          StateAccepted,
		EngagementID:   engagementID,
		EngagementKind: engagementkind.Kind(kind),
		ClientName:     personname.Full(givenName, preferredName.String, familyName.String),
	}, supersededIDs, http.StatusOK, "", ""
}

// decline turns the Offer down, and says yes a second time to a repeat of
// the same decline: #229's "durable, repeatable". Anything else -- an
// Offer already accepted, withdrawn, superseded, or expired -- is a 409,
// because those are real disagreements about what happened, not a
// re-sent click. A repeat keeps the first decline's reason. The Owners and
// Admins are told when this is the Doula the family picked (#4367).
func decline(ctx context.Context, tx *sql.Tx, practiceID, engagementID, offerID, staffID, reason string) (DecisionResponse, int, apierr.Code, string) {
	var hadSaidYes bool
	err := tx.QueryRowContext(ctx,
		TransitionDecline.update(`id = $3 AND staff_id = $2`, `available_at IS NOT NULL`),
		clock.Now(ctx), staffID, offerID,
	).Scan(&hadSaidYes)
	if errors.Is(err, sql.ErrNoRows) {
		if state, err := currentState(ctx, tx, offerID); err == nil && state == StateDeclined {
			return DecisionResponse{OfferID: offerID, State: StateDeclined}, http.StatusOK, "", ""
		}
		return DecisionResponse{}, http.StatusConflict, apierr.CodeConflict, refusal(ctx, tx, TransitionDecline, offerID)
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return failed()
	}
	action := activity.ActionOfferDeclined
	if hadSaidYes {
		action = activity.ActionOfferNoLongerAvailable
	}
	if err := storeDeclineReason(ctx, tx, offerID, reason); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return failed()
	}
	if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, activity.StaffActor(staffID), action, nil, activity.About(activity.DiffKeyOfferID, offerID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return failed()
	}
	familyPickID, err := familypick.PickedOn(ctx, tx, offerID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return failed()
	}
	if familyPickID != "" {
		if err := staffnotice.QueueFamilyPick(ctx, tx, practiceID, familyPickID, staffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return failed()
		}
	}
	return DecisionResponse{OfferID: offerID, State: StateDeclined}, http.StatusOK, "", ""
}

// lockOwnOffer finds the Engagement an Offer belongs to, takes a row lock
// on that Engagement, and records every lapse among that Engagement's
// Offers -- in that order, so the lapse and the decision that follows it
// see one consistent view, and an acceptance's supersession finds a
// lapsed sibling already 'expired'. The Offer must be the caller's own:
// RLS scopes engagement_offers to the Practice, not to a person, so
// "someone else's Offer at my Practice" is refused here rather than in a
// policy.
func lockOwnOffer(ctx context.Context, tx *sql.Tx, offerID, staffID string) (engagementID string, status int, msg string) {
	err := tx.QueryRowContext(ctx,
		`SELECT engagement_id FROM engagement_offers WHERE id = $1 AND staff_id = $2`,
		offerID, staffID,
	).Scan(&engagementID)
	if errors.Is(err, sql.ErrNoRows) {
		return "", http.StatusNotFound, "This Offer can't be found"
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", http.StatusInternalServerError, apierr.MsgInternalError
	}

	if _, err := lockEngagement(ctx, tx, engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", http.StatusInternalServerError, apierr.MsgInternalError
	}
	return engagementID, http.StatusOK, ""
}

// lockEngagement holds the Engagement every Offer on it is decided under,
// records the lapses among those Offers, and reports whether it has
// completed.
func lockEngagement(ctx context.Context, tx *sql.Tx, engagementID string) (isCompleted bool, err error) {
	if err := tx.QueryRowContext(ctx,
		`SELECT status = 'completed' FROM engagements WHERE id = $1 FOR UPDATE`, engagementID,
	).Scan(&isCompleted); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("offer: lock engagement: %w", err)
	}
	if err := recordLapses(ctx, tx, byEngagementID, engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, err
	}
	return isCompleted, nil
}

// refusal says what an Offer that t could not move is now, so the person
// clicking finds out whether she was too slow, whether the Practice took
// it back, or whether it simply ran out.
func refusal(ctx context.Context, tx *sql.Tx, t Transition, offerID string) string {
	state, err := currentState(ctx, tx, offerID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "This Offer is no longer open."
	}
	return t.refusal(state)
}

// currentState is what the Offer is now, through offer_state_at.
func currentState(ctx context.Context, tx *sql.Tx, offerID string) (State, error) {
	var state State
	err := tx.QueryRowContext(ctx,
		`SELECT offer_state_at(state, expires_at, $2)::text FROM engagement_offers WHERE id = $1`,
		offerID, clock.Now(ctx),
	).Scan(&state)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return "", fmt.Errorf("offer: read offer state: %w", err)
	}
	return state, nil
}

func nullableInt64(v sql.NullInt64) *int64 {
	if !v.Valid {
		return nil
	}
	return &v.Int64
}

func nullableString(v sql.NullString) *string {
	if !v.Valid {
		return nil
	}
	return &v.String
}
