package engagement

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/invoicereminder"
	"doula-cloud/api/internal/staffauth"
)

// ownerRole is the practice_role enum member (00002_practice_staff_tenancy.sql)
// this file cares about (helpers_test.go names it a second time, for
// the external test package): correcting a frozen birth outcome is the one
// act ADR-0015 gives to an Owner alone: not an Admin, not a Doula, because
// it is a hatch rather than an editing surface.
const ownerRole = "owner"

// The three birth_outcome enum members (00093_engagement_birth_outcome.sql),
// exported so a caller elsewhere in the BFF -- and #294's living-baby
// derivation in particular -- names the same values this file validates
// against rather than hand-copying string literals.
const (
	OutcomeLiveBirth = "live_birth"
	OutcomeLoss      = "loss"
	OutcomeUnknown   = "unknown"
)

// dateLayout is the only shape pregnancyEndedOn is accepted in: a plain
// calendar date, the same `date`-column text form every other date the
// BFF hands out (Detail.DueDate) already uses.
const dateLayout = "2006-01-02"

// birthOutcomes is ADR-0015's fixed three-value vocabulary, checked in
// the handler so a caller gets a clean 400 rather than the database's
// own enum-cast error.
var birthOutcomes = map[string]bool{
	OutcomeLiveBirth: true,
	OutcomeLoss:      true,
	OutcomeUnknown:   true,
}

// BirthOutcomeRequest records what happened to the pregnancy, and when.
// Correction is the caller's explicit acknowledgment that an already
// recorded outcome is being overwritten: a plain record onto a frozen
// row is refused rather than silently applied, so the one act that can
// rewrite a woman's record is always deliberate.
type BirthOutcomeRequest struct {
	// BirthOutcome is nullable on the way in as well as on the row: a
	// null outcome with correction: true un-records one, which is the
	// state ADR-0015's own motivating typo needs. A loss entered on the
	// wrong Engagement leaves that Engagement never having had an
	// outcome, and 'unknown' would not say so -- 'unknown' means the
	// Practice looked and never learned.
	BirthOutcome     *string `json:"birthOutcome,omitzero"`
	PregnancyEndedOn *string `json:"pregnancyEndedOn,omitempty"`
	// Babies is how many babies the birth had, 1 where it is left out.
	// BabiesBornAlive is needed only on a live birth of more than one.
	Babies          *int `json:"babies,omitempty"`
	BabiesBornAlive *int `json:"babiesBornAlive,omitempty"`
	Correction      bool `json:"correction,omitzero"`
}

// BabyCounts is how many babies a recorded birth had (#4255), as the Staff
// reads carry it. Staff-only, as the outcome is.
type BabyCounts struct {
	// Babies is left out for one baby.
	Babies *int `json:"babies,omitempty"`
	// BabiesBornAlive is there only when some babies were born alive and
	// some were not. Absent, the outcome is true of every baby.
	BabiesBornAlive *int `json:"babiesBornAlive,omitempty"`
}

// BabyCountsColumns selects what BabyCounts holds from an engagements row
// aliased e.
const BabyCountsColumns = `NULLIF(e.babies, 1), e.babies_born_alive`

// BirthOutcomeResponse confirms the facts the Engagement now holds.
type BirthOutcomeResponse struct {
	EngagementID     string  `json:"engagementId"`
	BirthOutcome     *string `json:"birthOutcome,omitzero"`
	PregnancyEndedOn *string `json:"pregnancyEndedOn,omitempty"`
	BabyCounts
	// RecordedBy and RecordedAt are who recorded the pair the Engagement
	// holds now, and when; see birthOutcomeRecord.
	RecordedBy *string    `json:"birthOutcomeRecordedBy,omitempty"`
	RecordedAt *time.Time `json:"birthOutcomeRecordedAt,omitzero"`
}

// birthOutcomeRecord is who recorded the birth outcome an Engagement holds
// now, and when (#3036): the newest birth_outcome_recorded activity row that
// set an outcome, so a correction names the person who made it. Both nil for
// an outcome with no such row, one set by a path that writes no activity.
type birthOutcomeRecord struct {
	by *string
	at *time.Time
}

// readBirthOutcomeRecord reads the audit row behind the held outcome. A
// Staff member who has left the Practice reads as activity.DepartedStaffName,
// the word the ledger uses for her.
func readBirthOutcomeRecord(ctx context.Context, tx *sql.Tx, practiceID, engagementID string) (birthOutcomeRecord, error) {
	var name string
	var at time.Time
	err := tx.QueryRowContext(ctx,
		`SELECT COALESCE(s.name, $3), a.created_at
		   FROM activity a
		   LEFT JOIN staff s ON s.id = a.actor_staff_id
		  WHERE a.practice_id = $1 AND a.subject_kind = 'engagement' AND a.subject_id = $2
		    AND a.action = 'birth_outcome_recorded' AND a.actor_staff_id IS NOT NULL
		    AND a.diff ->> 'birthOutcomeAfter' IS NOT NULL
		  ORDER BY a.created_at DESC, a.id DESC
		  LIMIT 1`,
		practiceID, engagementID, activity.DepartedStaffName,
	).Scan(&name, &at)
	if errors.Is(err, sql.ErrNoRows) {
		return birthOutcomeRecord{}, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return birthOutcomeRecord{}, fmt.Errorf("engagement: read birth outcome record: %w", err)
	}
	return birthOutcomeRecord{by: &name, at: &at}, nil
}

// birthOutcomeFacts is everything one recording of the birth outcome sets,
// and everything the freeze covers.
type birthOutcomeFacts struct {
	outcome *string
	endedOn *string
	babies  BabyCounts
}

// birthOutcomeRow is the frozen side of the Engagement this handler
// reads before it writes: what the row holds now, which decides whether
// this request is a first recording, a no-op, or a correction.
type birthOutcomeRow struct {
	birthOutcomeFacts
	// everCompleted is read only so a clear can be refused by name.
	everCompleted bool
}

// RecordBirthOutcomeHandler records ADR-0015's birth outcome and the
// date the pregnancy ended (#293). Staff-only and never Client-facing:
// nothing in this file reaches a portal session, and neither column is
// read by package portal.
//
// Recorded whenever the fact becomes known, not only at completion -- a
// postpartum-only Engagement records live_birth at intake, because the
// baby was born before the Practice was hired. Any role that may move a
// status may record it (ADR-0006 as ADR-0015's role table applies it);
// once recorded, the pair is frozen by 00093's BEFORE UPDATE trigger and
// only an Owner may correct it, by sending correction: true. The
// database cannot know roles, so the trigger's door
// (app.allow_outcome_correction) is opened here and only here, after the
// Owner check has already passed.
//
// Re-sending the values the Engagement already holds is a no-op: no
// write, no audit row, 200 -- which is what lets this endpoint be PUT
// and carry no Idempotency-Key. Must be mounted behind
// staffauth.Middleware.
func RecordBirthOutcomeHandler() apierr.Endpoint[BirthOutcomeResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[BirthOutcomeResponse], r *http.Request, c staffauth.Call) {
		if refuseFactWrite(w, c.Reader, "A contractor Doula can't record a birth outcome on this care") {
			return
		}

		var req BirthOutcomeRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		next, valid := validateOutcome(w, req)
		if !valid {
			return
		}

		var current birthOutcomeRow
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT e.birth_outcome::text, e.pregnancy_ended_on::text, `+BabyCountsColumns+`, e.ever_completed
			   FROM engagements e WHERE e.id = $1 AND e.practice_id = $2`,
			c.EngagementID, c.PracticeID,
		).Scan(&current.outcome, &current.endedOn, &current.babies.Babies, &current.babies.BabiesBornAlive, &current.everCompleted)
		if !engagementRead(w, err) {
			return
		}

		if unchanged(current.birthOutcomeFacts, next) {
			writeBirthOutcome(r.Context(), w, c, next)
			return
		}
		if refuseFrozenWrite(w, c.Reader, current.outcome != nil, req.Correction) {
			return
		}
		if refuseClearOnCompleted(w, current, next.outcome) {
			return
		}
		if req.Correction {
			// The trigger's door, opened for this transaction only, after
			// the Owner check above -- 00093's own comment names this
			// handler as its single caller.
			if _, err := c.Tx.ExecContext(r.Context(),
				`SELECT set_config('app.allow_outcome_correction', 'on', true)`); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		if _, err := c.Tx.ExecContext(r.Context(),
			`UPDATE engagements SET birth_outcome = $1, pregnancy_ended_on = $2::date,
			        babies = COALESCE($3::smallint, 1), babies_born_alive = $4::smallint
			  WHERE id = $5`,
			next.outcome, next.endedOn, next.babies.Babies, next.babies.BabiesBornAlive, c.EngagementID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionBirthOutcomeRecorded, map[string]any{
			"birthOutcomeBefore":     current.outcome,
			"birthOutcomeAfter":      next.outcome,
			"pregnancyEndedOnBefore": current.endedOn,
			"pregnancyEndedOnAfter":  next.endedOn,
			"babiesBefore":           current.babies.Babies,
			"babiesAfter":            next.babies.Babies,
			"babiesBornAliveBefore":  current.babies.BabiesBornAlive,
			"babiesBornAliveAfter":   next.babies.BabiesBornAlive,
		}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if next.outcome != nil && !same(current.outcome, next.outcome) {
			if err := invoicereminder.StopForBirth(r.Context(), c.Tx, c.PracticeID, c.EngagementID, c.StaffID, *next.outcome == OutcomeLoss); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		writeBirthOutcome(r.Context(), w, c, next)
	}, staffauth.EngagementID())
}

// writeBirthOutcome answers with the pair the Engagement holds and who
// recorded it, read after any write above so a correction names its maker.
func writeBirthOutcome(ctx context.Context, w apierr.Reply[BirthOutcomeResponse], c staffauth.Call, held birthOutcomeFacts) {
	resp := BirthOutcomeResponse{EngagementID: c.EngagementID, BirthOutcome: held.outcome, PregnancyEndedOn: held.endedOn, BabyCounts: held.babies}
	if held.outcome != nil {
		record, err := readBirthOutcomeRecord(ctx, c.Tx, c.PracticeID, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		resp.RecordedBy, resp.RecordedAt = record.by, record.at
	}
	w.JSON(http.StatusOK, resp)
}

// validateOutcome checks req against ADR-0015's vocabulary and its
// engagements_outcome_is_dated rule before the database does, so a
// caller gets a named 400 rather than a constraint violation. It reports
// the facts to write, with no date for an un-recording and for an 'unknown'
// outcome the Practice has no date for.
func validateOutcome(w http.ResponseWriter, req BirthOutcomeRequest) (birthOutcomeFacts, bool) {
	endedOn, valid := validateOutcomeDate(w, req)
	if !valid {
		return birthOutcomeFacts{}, false
	}
	babies, valid := validateBabies(w, req)
	return birthOutcomeFacts{outcome: req.BirthOutcome, endedOn: endedOn, babies: babies}, valid
}

// maxBabies is the engagements_babies_follow_the_outcome constraint's own
// upper bound.
const maxBabies = 9

// validateBabies checks the two counts against the outcome and normalizes
// them to the one way each fact is stored: nil for one baby, and nil for a
// count alive that is every baby.
func validateBabies(w http.ResponseWriter, req BirthOutcomeRequest) (BabyCounts, bool) {
	refuse := func(field, message string) (BabyCounts, bool) {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, message, map[string]string{field: message})
		return BabyCounts{}, false
	}
	babies := 1
	if req.Babies != nil {
		babies = *req.Babies
	}
	if babies < 1 || babies > maxBabies {
		return refuse("babies", MsgBabiesOutOfRange)
	}
	isEnded := req.BirthOutcome != nil && *req.BirthOutcome != OutcomeUnknown
	if babies > 1 && !isEnded {
		return refuse("babies", MsgBabiesUnwanted)
	}
	isLive := isEnded && *req.BirthOutcome == OutcomeLiveBirth
	alive := req.BabiesBornAlive
	switch {
	case alive != nil && !isLive:
		return refuse("babiesBornAlive", MsgBornAliveUnwanted)
	case isLive && alive == nil && babies > 1:
		return refuse("babiesBornAlive", MsgBornAliveNeeded)
	case alive != nil && (*alive < 1 || *alive > babies):
		return refuse("babiesBornAlive", MsgBornAliveOutOfRange)
	}
	var counts BabyCounts
	if babies > 1 {
		counts.Babies = &babies
	}
	if alive != nil && *alive < babies {
		counts.BabiesBornAlive = alive
	}
	return counts, true
}

func validateOutcomeDate(w http.ResponseWriter, req BirthOutcomeRequest) (endedOn *string, valid bool) {
	if req.BirthOutcome == nil {
		if !req.Correction {
			apierr.WriteError(w,
				"A birth outcome can only be cleared as a correction", http.StatusBadRequest)
			return nil, false
		}
		if req.PregnancyEndedOn != nil && *req.PregnancyEndedOn != "" {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldPregnancyEndedOn, MsgEndedOnUnwanted)
			return nil, false
		}
		return nil, true
	}
	if !birthOutcomes[*req.BirthOutcome] {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "birthOutcome", MsgBirthOutcomeUnknown)
		return nil, false
	}
	if req.PregnancyEndedOn == nil || *req.PregnancyEndedOn == "" {
		if *req.BirthOutcome != OutcomeUnknown {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldPregnancyEndedOn, MsgEndedOnNeeded)
			return nil, false
		}
		return nil, true
	}
	if _, err := time.Parse(dateLayout, *req.PregnancyEndedOn); err != nil {
		apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldPregnancyEndedOn, MsgEndedOnMalformed)
		return nil, false
	}
	return req.PregnancyEndedOn, true
}

// unchanged reports whether the request asks for exactly what the row
// already holds -- the no-op that makes this endpoint safe to retry.
func unchanged(current, next birthOutcomeFacts) bool {
	return same(current.outcome, next.outcome) && same(current.endedOn, next.endedOn) &&
		same(current.babies.Babies, next.babies.Babies) && same(current.babies.BabiesBornAlive, next.babies.BabiesBornAlive)
}

// same compares two nullable values, treating null as a value of
// its own -- "not recorded" is a state this endpoint both reads and
// writes, so it has to compare equal to itself.
func same[T comparable](a, b *T) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

// refuseFrozenWrite guards ADR-0015's correction hatch, writing the
// refusal itself and reporting whether the request was refused -- the
// same polarity refuseFactWrite uses, so both gates read the same way at
// their call sites. A frozen outcome refuses a plain record with a 409
// whoever is asking -- an
// Owner included, because block-over-warn means the overwrite is always
// a deliberate act -- and refuses a correction from anyone but an Owner
// with a 403. A correction offered where nothing is recorded is refused
// too: there is nothing to correct, and accepting it would let the
// deliberate act be the caller's default.
func refuseFrozenWrite(w http.ResponseWriter, reader staffauth.Reader, frozen, correction bool) bool {
	switch {
	case frozen && !correction:
		apierr.Write(w, http.StatusConflict, apierr.CodeBirthOutcomeFrozen,
			"This care already has a birth outcome. Only an Owner can correct it.", nil)
		return true
	case frozen && !reader.Has(ownerRole):
		apierr.WriteError(w, "Only an Owner can correct a birth outcome", http.StatusForbidden)
		return true
	case !frozen && correction:
		apierr.WriteError(w, "This care has no birth outcome to correct", http.StatusConflict)
		return true
	}
	return false
}

// refuseClearOnCompleted refuses to clear the outcome off an Engagement
// that has ever been completed (#4318): a clear is the way to a second
// birth on one Credit, and reopening does not change that. The database
// holds the same rule (engagements_ever_completed_keeps_outcome). A
// correction to another value stays open. An Engagement never completed
// keeps the clear, for an outcome recorded on the wrong one.
//
// It carries CodeBirthOutcomeRequired, as TransitionHandler's own refusal
// does, so it is told apart from this endpoint's other 409 by its code.
func refuseClearOnCompleted(w http.ResponseWriter, current birthOutcomeRow, outcome *string) bool {
	if outcome != nil || !current.everCompleted {
		return false
	}
	apierr.Write(w, http.StatusConflict, apierr.CodeBirthOutcomeRequired, MsgOutcomeKeptOnCompleted, nil)
	return true
}

// MsgOutcomeKeptOnCompleted is refuseClearOnCompleted's message. The
// Engagement's Birth outcome section offers no clear on such work, so this
// is met only by a page whose reading went stale.
const MsgOutcomeKeptOnCompleted = "Once care has ended, its birth outcome can't be removed, even if the care is reopened. Correct what was recorded instead."
