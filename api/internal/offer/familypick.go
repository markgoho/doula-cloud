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
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/staffnotice"
	"doula-cloud/api/internal/tasknudge"
)

// GetsWork is the answer to "Who gets this work?" (ADR-0008's 2026-12-23
// amendment). It belongs to the Engagement's live Offers together, never to
// one of them: GetsWorkFamilyPick is a family_picks row they share, and
// GetsWorkFirstYes is having none.
type GetsWork string

// The two answers.
const (
	GetsWorkFirstYes   GetsWork = "first_yes"
	GetsWorkFamilyPick GetsWork = "family_pick"
)

func getsWorkOf(familyPickID sql.NullString) GetsWork {
	if familyPickID.Valid {
		return GetsWorkFamilyPick
	}
	return GetsWorkFirstYes
}

const (
	fieldGetsWork        = "getsWork"
	fieldFamilyDecidesBy = "familyDecidesBy"
	fieldFamilyMetOn     = "familyMetOn"
)

// What a sender is told about the answer.
const (
	MsgSelectGetsWork    = "Select who gets this work"
	MsgEnterDecidesBy    = "Enter the day the family decides by"
	MsgDecidesByPassed   = "The day the family decides by must be today or later"
	MsgAlreadyFirstYes   = "This work already goes to the first Doula to say yes"
	MsgAlreadyFamilyPick = "This work already goes to the Doula the family picks"
	MsgOtherDay          = "The family already has another day to decide by"
	MsgEnterFamilyMetOn  = "Enter the date the family met this Doula"
	MsgFamilyMetInFuture = "The date the family met this Doula must be today or earlier"
)

// answerRefusal is a refusal of the answer, against the field it is about.
type answerRefusal struct {
	status     int
	field, msg string
}

// offerSet is what an Offer about to be sent joins: the family_picks row, or
// none for the first Doula to say yes.
type offerSet struct {
	familyPickID sql.NullString
	decidesBy    practicetimezone.Day
	runsOutAt    time.Time
	isNew        bool
}

// resolveSet reads the answer the Engagement's live Offers already carry, or
// takes req's when none is live. A request may leave the answer out when one
// is given already, and may not give another.
func resolveSet(ctx context.Context, tx *sql.Tx, practiceID, engagementID string, req CreateRequest) (offerSet, *answerRefusal, error) {
	var set offerSet
	var decidesBy sql.NullString
	var runsOutAt sql.NullTime
	err := tx.QueryRowContext(ctx,
		`SELECT o.family_pick_id, fp.family_decides_by::text, fp.runs_out_at
		   FROM engagement_offers o LEFT JOIN family_picks fp ON fp.id = o.family_pick_id
		  WHERE o.engagement_id = $1 AND offer_live_at(o.state, o.expires_at, $2)
		  LIMIT 1`, engagementID, clock.Now(ctx),
	).Scan(&set.familyPickID, &decidesBy, &runsOutAt)
	if errors.Is(err, sql.ErrNoRows) {
		return openSet(ctx, tx, practiceID, req)
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return offerSet{}, nil, fmt.Errorf("offer: read who gets the work: %w", err)
	}
	set.decidesBy, set.runsOutAt = practicetimezone.Day(decidesBy.String), runsOutAt.Time
	given := getsWorkOf(set.familyPickID)
	if req.GetsWork != "" && req.GetsWork != given {
		msg := MsgAlreadyFirstYes
		if given == GetsWorkFamilyPick {
			msg = MsgAlreadyFamilyPick
		}
		return offerSet{}, &answerRefusal{http.StatusConflict, fieldGetsWork, msg}, nil
	}
	if day := strings.TrimSpace(req.FamilyDecidesBy); given == GetsWorkFamilyPick && day != "" && day != decidesBy.String {
		return offerSet{}, &answerRefusal{http.StatusConflict, fieldFamilyDecidesBy, MsgOtherDay}, nil
	}
	return set, nil, nil
}

func openSet(ctx context.Context, tx *sql.Tx, practiceID string, req CreateRequest) (offerSet, *answerRefusal, error) {
	switch req.GetsWork {
	case GetsWorkFirstYes:
		return offerSet{}, nil, nil
	case GetsWorkFamilyPick:
		return newSet(ctx, tx, practiceID, req.FamilyDecidesBy)
	}
	return offerSet{}, &answerRefusal{http.StatusBadRequest, fieldGetsWork, MsgSelectGetsWork}, nil
}

func parseDay(raw string) (day practicetimezone.Day, ok bool) {
	raw = strings.TrimSpace(raw)
	_, err := time.Parse(time.DateOnly, raw)
	return practicetimezone.Day(raw), err == nil
}

// newSet is a set not yet written, whose day is read in the Practice's own
// timezone and lasts to its end.
func newSet(ctx context.Context, tx *sql.Tx, practiceID, familyDecidesBy string) (offerSet, *answerRefusal, error) {
	day, ok := parseDay(familyDecidesBy)
	if !ok {
		return offerSet{}, &answerRefusal{http.StatusBadRequest, fieldFamilyDecidesBy, MsgEnterDecidesBy}, nil
	}
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure or a stored zone that will not load, not exercised by unit tests
		return offerSet{}, nil, fmt.Errorf("offer: practice zone: %w", err)
	}
	if day < practicetimezone.DayOf(clock.Now(ctx), zone) {
		return offerSet{}, &answerRefusal{http.StatusBadRequest, fieldFamilyDecidesBy, MsgDecidesByPassed}, nil
	}
	return offerSet{decidesBy: day, runsOutAt: day.AddDays(1).Start(zone), isNew: true}, nil, nil
}

// write stores a new set. A set already standing, or none, writes nothing.
func (s *offerSet) write(ctx context.Context, tx *sql.Tx, engagementID, staffID string, now time.Time) error {
	if !s.isNew {
		return nil
	}
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO family_picks (engagement_id, family_decides_by, runs_out_at, opened_at, opened_by)
		 VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		engagementID, string(s.decidesBy), s.runsOutAt, now, staffID,
	).Scan(&s.familyPickID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: open a family pick: %w", err)
	}
	return nil
}

// expiresAt is when an Offer sent now stops: seven days, or the end of the
// family's day when that is sooner.
func (s *offerSet) expiresAt(now time.Time) time.Time {
	at := now.Add(Lifetime)
	if !s.runsOutAt.IsZero() && s.runsOutAt.Before(at) {
		return s.runsOutAt
	}
	return at
}

// practiceOffer is one Offer an Owner or an Admin is acting on, with its
// Engagement held.
type practiceOffer struct {
	id           string
	engagementID string
	staffID      string
	familyPickID string
	state        State
	isShown      bool
	familyMetOn  sql.NullString
	isPicked     bool
}

// lockPracticeOffer finds an Offer at the caller's Practice, holds its
// Engagement, and reads the Offer as it stands under that lock. With
// needsDoula it holds the Doula's Membership first, the order an acceptance
// takes the two in, and reports whether the Doula role is still held.
func lockPracticeOffer(w http.ResponseWriter, r *http.Request, c staffauth.Call, needsDoula bool) (o practiceOffer, isDoula, ok bool) {
	ctx, tx := r.Context(), c.Tx
	o.id = c.ID("offerId")
	var staffID, familyPickID sql.NullString
	err := tx.QueryRowContext(ctx,
		`SELECT engagement_id, staff_id, family_pick_id FROM engagement_offers WHERE id = $1`, o.id,
	).Scan(&o.engagementID, &staffID, &familyPickID)
	if errors.Is(err, sql.ErrNoRows) {
		apierr.WriteError(w, "offer not found", http.StatusNotFound)
		return o, false, false
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return o, false, false
	}
	if !familyPickID.Valid {
		apierr.Write(w, http.StatusConflict, apierr.CodeConflict, MsgAlreadyFirstYes+".", nil)
		return o, false, false
	}
	o.staffID, o.familyPickID = staffID.String, familyPickID.String
	if needsDoula && staffID.Valid {
		if isDoula, err = lockDoulaRole(ctx, tx, c.PracticeID, o.staffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return o, false, false
		}
	}
	if _, err := lockEngagement(ctx, tx, o.engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return o, false, false
	}
	if err := tx.QueryRowContext(ctx,
		`SELECT offer_state_at(o.state, o.expires_at, $2)::text, o.shown_at IS NOT NULL, o.family_met_on::text,
		        fp.picked_offer_id IS NOT DISTINCT FROM o.id
		   FROM engagement_offers o JOIN family_picks fp ON fp.id = o.family_pick_id
		  WHERE o.id = $1`, o.id, clock.Now(ctx),
	).Scan(&o.state, &o.isShown, &o.familyMetOn, &o.isPicked); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return o, false, false
	}
	return o, isDoula, true
}

func internalError(w http.ResponseWriter) {
	// coverage:ignore reason: every caller is a DB failure, not exercised by unit tests
	apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
}

// requireAvailable refuses an act on a Doula who has not said yes, or who no
// longer can, saying what the Offer is now.
func (o practiceOffer) requireAvailable(w http.ResponseWriter, act string) bool {
	if o.state == StateAvailable {
		return true
	}
	refusal := Transition{Act: act}.refusal(o.state)
	if o.state == StateDeclined {
		refusal = "This Doula is not available, so you cannot " + act + "."
	}
	apierr.Write(w, http.StatusConflict, apierr.CodeConflict, refusal, nil)
	return false
}

// record writes one act on o, naming its Doula.
func (o practiceOffer) record(ctx context.Context, tx *sql.Tx, practiceID, actorStaffID string, action activity.EngagementAction, facts map[string]any) error {
	facts[activity.DiffKeyAttachedStaffID] = o.staffID
	diff, err := json.Marshal(facts)
	if err != nil {
		// coverage:ignore reason: a map of plain values always marshals
		return fmt.Errorf("offer: marshal %s: %w", action, err)
	}
	if err := activity.RecordOnEngagement(ctx, tx, practiceID, o.engagementID, activity.StaffActor(actorStaffID), action, diff, activity.About(activity.DiffKeyOfferID, o.id)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: record %s: %w", action, err)
	}
	return nil
}

// MsgDoulaRoleGone is what an Owner or an Admin is told on booking somebody
// who no longer holds the Doula role.
const MsgDoulaRoleGone = "This person no longer has the Doula role, so you cannot book them."

// BookHandler books a Doula who said they are available (#4289). It is what
// an acceptance is to the other kind of Offer: the Doula is attached with the
// fee and terms on the Offer, and every other live Offer for the work closes,
// each of those Doulas told by a notice that names nobody. The family's pick
// is not asked for and not required.
//
// The Engagement's lock settles two people booking at once and a Doula
// withdrawing as they are booked: the second reads what the first left.
func BookHandler(enq tasknudge.Enqueuer) apierr.Endpoint[DecisionResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[DecisionResponse], r *http.Request, c staffauth.Call) {
		ctx, tx := r.Context(), c.Tx
		o, isDoula, ok := lockPracticeOffer(w, r, c, true)
		if !ok || !o.requireAvailable(w, TransitionBook.Act) {
			return
		}
		if !isDoula {
			apierr.Write(w, http.StatusConflict, apierr.CodeDoulaRoleRequired, MsgDoulaRoleGone, nil)
			return
		}
		if !clientstanding.ActAttachDoula.RequireForEngagement(w, r, tx, o.engagementID) {
			return
		}
		diff, err := json.Marshal(map[string]any{activity.DiffKeyAttachedStaffID: o.staffID, "familyPick": o.isPicked})
		if err != nil {
			// coverage:ignore reason: a map of plain values always marshals
			internalError(w)
			return
		}
		resp, closed, status, code, msg := take(ctx, tx, TransitionBook, c.PracticeID, o.engagementID, o.id, c.StaffID, activity.ActionOfferBooked, diff)
		if status != http.StatusOK {
			// coverage:ignore reason: the state was read above under the same lock, so only a DB failure lands here
			apierr.Write(w, status, code, msg, nil)
			return
		}
		if err := tellDoulas(ctx, tx, c, o, closed); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		tasknudge.Register(ctx, tasknudge.Fire(enq, tasknudge.StaffNotice))
		tasknudge.Register(ctx, tasknudge.Fire(enq, tasknudge.EngagementOffer))
		apierr.WriteJSON(w, http.StatusOK, resp)
	}, staffauth.PathID("offer", "offerId"))
}

// tellDoulas queues the notice to the Doula booked and to each Doula whose
// Offer the booking closed: through the Staff notices to somebody at the
// Practice, and through the Offer mail to an address that never joined it.
func tellDoulas(ctx context.Context, tx *sql.Tx, c staffauth.Call, booked practiceOffer, closed []string) error {
	notices := []staffnotice.Notice{{Kind: staffnotice.KindPutOnEngagement, RecipientStaffID: booked.staffID, SubjectID: booked.engagementID}}
	for _, offerID := range closed {
		staffIDs, err := dbtx.Strings(ctx, tx,
			`SELECT staff_id::text FROM engagement_offers WHERE id = $1 AND staff_id IS NOT NULL`, offerID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("offer: read closed offer: %w", err)
		}
		if len(staffIDs) == 0 {
			if err := queueClosed(ctx, tx, offerID); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return err
			}
			continue
		}
		notices = append(notices, staffnotice.Notice{Kind: staffnotice.KindOfferClosed, RecipientStaffID: staffIDs[0], SubjectID: offerID})
	}
	for _, n := range notices {
		if n.RecipientStaffID == c.StaffID {
			continue
		}
		n.PracticeID, n.TriggeredBy = c.PracticeID, c.StaffID
		if err := staffnotice.Queue(ctx, tx, n); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("offer: tell a Doula: %w", err)
		}
	}
	return nil
}

// ShownRequest says whether the family sees this Doula in the portal.
type ShownRequest struct {
	Shown bool `json:"shown"`
}

// ShownHandler chooses whether the family sees an available Doula. Showing
// the first Doula of a set queues the Client's one email that there is
// somebody to pick. Hiding always works, so that somebody shown by mistake
// can be taken off the portal whatever has become of the Offer.
func ShownHandler() apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		ctx, tx := r.Context(), c.Tx
		var req ShownRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		o, _, ok := lockPracticeOffer(w, r, c, false)
		if !ok || (req.Shown && !o.requireAvailable(w, "show this Doula to the family")) {
			return
		}
		if req.Shown == o.isShown {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		action := activity.ActionOfferHiddenFromFamily
		var at *time.Time
		var by *string
		if req.Shown {
			now := clock.Now(ctx)
			action, at, by = activity.ActionOfferShownToFamily, &now, &c.StaffID
		}
		if _, err := tx.ExecContext(ctx, `UPDATE engagement_offers SET shown_at = $2, shown_by = $3 WHERE id = $1`, o.id, at, by); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if req.Shown {
			if err := tellClient(ctx, tx, c.PracticeID, o.familyPickID, o.id); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				internalError(w)
				return
			}
		}
		if err := o.record(ctx, tx, c.PracticeID, c.StaffID, action, map[string]any{}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}, staffauth.PathID("offer", "offerId"))
}

// tellClient queues the Client's email that there is a Doula to pick, once
// for each set (doula_pick_notice_outbox_one_per_set). It is recorded against
// whoever showed offerID's Doula. doulapick's worker sends it.
func tellClient(ctx context.Context, tx *sql.Tx, practiceID, familyPickID, offerID string) error {
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO doula_pick_notice_outbox (practice_id, family_pick_id, triggered_by_staff_id, next_attempt_at, created_at)
		 SELECT $1, $2, shown_by, $4, $4 FROM engagement_offers WHERE id = $3
		 ON CONFLICT (family_pick_id) WHERE status IN ('pending', 'sent') DO NOTHING`,
		practiceID, familyPickID, offerID, clock.Now(ctx),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: queue the Client's notice: %w", err)
	}
	return nil
}

// FamilyMetRequest is the date the family met a Doula. An empty date takes
// away one recorded by mistake.
type FamilyMetRequest struct {
	FamilyMetOn string `json:"familyMetOn"`
}

// FamilyMetHandler records the date the family met an available Doula.
func FamilyMetHandler() apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		ctx, tx := r.Context(), c.Tx
		var req FamilyMetRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		o, _, ok := lockPracticeOffer(w, r, c, false)
		if !ok || !o.requireAvailable(w, "record when the family met this Doula") {
			return
		}
		metOn := strings.TrimSpace(req.FamilyMetOn)
		if metOn != "" || !o.familyMetOn.Valid {
			day, ok := parseDay(metOn)
			if !ok {
				apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldFamilyMetOn, MsgEnterFamilyMetOn)
				return
			}
			today, err := practicetimezone.Today(ctx, tx, c.PracticeID)
			if err != nil {
				// coverage:ignore reason: DB query failure or a stored zone that will not load, not exercised by unit tests
				internalError(w)
				return
			}
			if day > today {
				apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldFamilyMetOn, MsgFamilyMetInFuture)
				return
			}
		}
		if metOn == o.familyMetOn.String {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if _, err := tx.ExecContext(ctx, `UPDATE engagement_offers SET family_met_on = NULLIF($2, '')::date WHERE id = $1`, o.id, metOn); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := o.record(ctx, tx, c.PracticeID, c.StaffID, activity.ActionFamilyMetDoula, map[string]any{
			"familyMetOnBefore": nullableString(o.familyMetOn), "familyMetOnAfter": nullableString(sql.NullString{String: metOn, Valid: metOn != ""}),
		}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}, staffauth.PathID("offer", "offerId"))
}

// NewDayRequest is the new day the family decides by.
type NewDayRequest struct {
	FamilyDecidesBy string `json:"familyDecidesBy"`
}

// MsgNoNewDay refuses a new day when the last one has not passed, or when
// nobody's Offer ran out on it.
const MsgNoNewDay = "You can set a new day once the last one has passed with nobody booked."

// NewDayHandler sets a new day once the last one has passed with nobody
// booked (#4289). A yes does not carry past the day it was given for, so
// each Doula whose Offer ran out that day is asked again: a fresh Offer with
// the same fee and terms, the date the family met them, and whether the
// family sees them. The old Offers stay as they ended.
func NewDayHandler(enq tasknudge.Enqueuer) apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		ctx, tx := r.Context(), c.Tx
		var req NewDayRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if err := requireOpenEngagement(ctx, tx, c.EngagementID); err != nil {
			writeEngagementErr(w, err)
			return
		}
		if !clientstanding.ActOfferWork.RequireForEngagement(w, r, tx, c.EngagementID) {
			return
		}
		if _, err := dbtx.Strings(ctx, tx,
			`SELECT staff_id::text FROM practice_memberships
			  WHERE practice_id = $1 AND staff_id IN (SELECT staff_id FROM engagement_offers WHERE engagement_id = $2)
			  ORDER BY staff_id FOR SHARE`, c.PracticeID, c.EngagementID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		isCompleted, err := lockEngagement(ctx, tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if isCompleted {
			writeEngagementErr(w, errEngagementCompleted)
			return
		}
		last, ok, err := readFamilyPick(ctx, tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if !ok || !last.CanSetNewDay {
			apierr.Write(w, http.StatusConflict, apierr.CodeConflict, MsgNoNewDay, nil)
			return
		}
		set, refused, err := newSet(ctx, tx, c.PracticeID, req.FamilyDecidesBy)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if refused != nil {
			apierr.WriteFieldError(w, refused.status, apierr.CodeForStatus(refused.status), refused.field, refused.msg)
			return
		}
		if err := askAgain(ctx, tx, c, last, set); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		tasknudge.Register(ctx, tasknudge.Fire(enq, tasknudge.StaffNotice))
		w.WriteHeader(http.StatusNoContent)
	}, staffauth.EngagementID())
}

func askAgain(ctx context.Context, tx *sql.Tx, c staffauth.Call, last FamilyPick, set offerSet) error {
	now := clock.Now(ctx)
	if err := set.write(ctx, tx, c.EngagementID, c.StaffID, now); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	diff, err := json.Marshal(map[string]string{"familyDecidesByBefore": last.FamilyDecidesBy, "familyDecidesByAfter": string(set.decidesBy)})
	if err != nil {
		// coverage:ignore reason: a map of strings always marshals
		return fmt.Errorf("offer: marshal new day: %w", err)
	}
	if err := activity.RecordOnEngagement(ctx, tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionFamilyPickNewDay, diff); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: record new day: %w", err)
	}
	again, err := dbtx.Strings(ctx, tx,
		`INSERT INTO engagement_offers
		     (engagement_id, staff_id, employment_type, amount_cents, terms, client_first_initial, client_area, due_date,
		      offered_by, offered_at, expires_at, family_pick_id, family_met_on, shown_at, shown_by)
		 SELECT o.engagement_id, o.staff_id, o.employment_type, o.amount_cents, o.terms, o.client_first_initial, o.client_area, o.due_date,
		        $3, $2, $4, $5, o.family_met_on, o.shown_at, o.shown_by
		   FROM engagement_offers o`+askedAgain+`
		 RETURNING id::text`,
		last.id, now, c.StaffID, set.expiresAt(now), set.familyPickID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: ask again: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE family_picks fp SET picked_offer_id = again.id, picked_at = last.picked_at
		   FROM family_picks last
		   JOIN engagement_offers was ON was.id = last.picked_offer_id
		   JOIN engagement_offers again ON again.staff_id = was.staff_id
		  WHERE last.id = $1 AND fp.id = $2 AND again.family_pick_id = fp.id`,
		last.id, set.familyPickID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: carry the pick: %w", err)
	}
	for _, offerID := range again {
		var staffID string
		if err := tx.QueryRowContext(ctx, `SELECT staff_id FROM engagement_offers WHERE id = $1`, offerID).Scan(&staffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("offer: read who is asked again: %w", err)
		}
		if err := tellAsked(ctx, tx, c, offerID, staffID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
	}
	return nil
}

// tellAsked records an Offer to somebody at the Practice as sent, and queues
// the notice of it.
func tellAsked(ctx context.Context, tx *sql.Tx, c staffauth.Call, offerID, staffID string) error {
	if err := activity.RecordOnEngagement(ctx, tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionOfferSent,
		offerSentDiff(staffID), activity.About(activity.DiffKeyOfferID, offerID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: record offer sent: %w", err)
	}
	if err := staffnotice.Queue(ctx, tx, staffnotice.Notice{
		PracticeID: c.PracticeID, RecipientStaffID: staffID, Kind: staffnotice.KindOfferReceived, SubjectID: offerID, TriggeredBy: c.StaffID,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("offer: tell the Doula: %w", err)
	}
	return nil
}

// askedAgain narrows engagement_offers o to the Offers of the set $1 that ran
// out with the family's day and are to somebody who is still a Doula here.
const askedAgain = `
		   JOIN family_picks was ON was.id = o.family_pick_id AND was.runs_out_at = o.expires_at
		   JOIN engagements e ON e.id = o.engagement_id
		   JOIN practice_memberships pm ON pm.practice_id = e.practice_id AND pm.staff_id = o.staff_id AND 'doula' = ANY(pm.roles::text[])
		  WHERE was.id = $1 AND offer_state_at(o.state, o.expires_at, $2) = 'expired'`

// FamilyPick is the latest set of Offers on an Engagement whose work goes to
// the Doula the family picks, for the Owner or the Admin reading them.
type FamilyPick struct {
	id              string
	FamilyDecidesBy string `json:"familyDecidesBy"`
	// DayPassed is the day passing with nobody booked and no Offer live
	// since. CanSetNewDay is that somebody's Offer ran out with it, so there
	// is somebody to ask again.
	DayPassed    bool `json:"dayPassed"`
	CanSetNewDay bool `json:"canSetNewDay"`
}

// readFamilyPick is the latest set on engagementID that still says something:
// one with an Offer live in it, or one whose day passed with nobody put on
// the work and no Offer live since. ok is false otherwise.
func readFamilyPick(ctx context.Context, tx *sql.Tx, engagementID string) (fp FamilyPick, ok bool, err error) {
	var isLive, isSettled bool
	err = tx.QueryRowContext(ctx,
		`SELECT fp.id, fp.family_decides_by::text, fp.runs_out_at <= $2,
		        EXISTS (SELECT 1 FROM engagement_offers o WHERE o.family_pick_id = fp.id AND offer_live_at(o.state, o.expires_at, $2)),
		        EXISTS (SELECT 1 FROM engagement_offers o WHERE o.engagement_id = fp.engagement_id
		                   AND (o.state = 'accepted' OR offer_live_at(o.state, o.expires_at, $2)) AND o.offered_at >= fp.opened_at)
		          OR EXISTS (SELECT 1 FROM engagement_attachments ea WHERE ea.engagement_id = fp.engagement_id
		                        AND ea.origin = 'granted' AND ea.attached_at >= fp.opened_at)
		          OR EXISTS (SELECT 1 FROM engagements e WHERE e.id = fp.engagement_id AND e.status = 'completed')
		   FROM family_picks fp
		  WHERE fp.engagement_id = $1
		  ORDER BY fp.opened_at DESC, fp.id DESC
		  LIMIT 1`, engagementID, clock.Now(ctx),
	).Scan(&fp.id, &fp.FamilyDecidesBy, &fp.DayPassed, &isLive, &isSettled)
	if errors.Is(err, sql.ErrNoRows) {
		return FamilyPick{}, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return FamilyPick{}, false, fmt.Errorf("offer: read family pick: %w", err)
	}
	if isLive {
		return fp, true, nil
	}
	if !fp.DayPassed || isSettled {
		return FamilyPick{}, false, nil
	}
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM engagement_offers o`+askedAgain+`)`, fp.id, clock.Now(ctx),
	).Scan(&fp.CanSetNewDay); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return FamilyPick{}, false, fmt.Errorf("offer: read who can be asked again: %w", err)
	}
	return fp, true, nil
}

// liveAnswer is who gets the work by the Offers live on engagementID, and
// empty when none is.
func liveAnswer(ctx context.Context, tx *sql.Tx, engagementID string) (GetsWork, error) {
	var familyPickID sql.NullString
	err := tx.QueryRowContext(ctx,
		`SELECT family_pick_id FROM engagement_offers
		  WHERE engagement_id = $1 AND offer_live_at(state, expires_at, $2) LIMIT 1`, engagementID, clock.Now(ctx),
	).Scan(&familyPickID)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("offer: read who gets the work: %w", err)
	}
	return getsWorkOf(familyPickID), nil
}
