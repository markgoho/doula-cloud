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
	Correction       bool    `json:"correction,omitzero"`
}

// BirthOutcomeResponse confirms the two facts the Engagement now holds.
type BirthOutcomeResponse struct {
	EngagementID     string  `json:"engagementId"`
	BirthOutcome     *string `json:"birthOutcome,omitzero"`
	PregnancyEndedOn *string `json:"pregnancyEndedOn,omitempty"`
	// RecordedBy and RecordedAt are who recorded the pair the Engagement
	// holds now, and when; see birthOutcomeRecord.
	RecordedBy *string    `json:"birthOutcomeRecordedBy,omitempty"`
	RecordedAt *time.Time `json:"birthOutcomeRecordedAt,omitempty"`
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

// birthOutcomeRow is the frozen side of the Engagement this handler
// reads before it writes: what the row holds now, which decides whether
// this request is a first recording, a no-op, or a correction.
type birthOutcomeRow struct {
	outcome *string
	endedOn *string
	// status is read only so a clear can be refused by name on a
	// 'completed' Engagement, which 00094's
	// engagements_completed_is_explained forbids -- see
	// refuseClearOnCompleted.
	status Status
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
		if refuseFactWrite(w, c.Reader, "a contractor Doula cannot record a birth outcome on this work") {
			return
		}

		var req BirthOutcomeRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		endedOn, valid := validateOutcome(w, req)
		if !valid {
			return
		}

		var current birthOutcomeRow
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT birth_outcome::text, pregnancy_ended_on::text, status
			   FROM engagements WHERE id = $1 AND practice_id = $2`,
			c.EngagementID, c.PracticeID,
		).Scan(&current.outcome, &current.endedOn, &current.status)
		if !engagementRead(w, err) {
			return
		}

		if unchanged(current, req.BirthOutcome, endedOn) {
			writeBirthOutcome(r.Context(), w, c, req.BirthOutcome, endedOn)
			return
		}
		if refuseFrozenWrite(w, c.Reader, current.outcome != nil, req.Correction) {
			return
		}
		if refuseClearOnCompleted(w, current, req.BirthOutcome) {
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
			`UPDATE engagements SET birth_outcome = $1, pregnancy_ended_on = $2::date WHERE id = $3`,
			req.BirthOutcome, endedOn, c.EngagementID,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionBirthOutcomeRecorded, map[string]any{
			"birthOutcomeBefore":     current.outcome,
			"birthOutcomeAfter":      req.BirthOutcome,
			"pregnancyEndedOnBefore": current.endedOn,
			"pregnancyEndedOnAfter":  endedOn,
		}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		writeBirthOutcome(r.Context(), w, c, req.BirthOutcome, endedOn)
	}, staffauth.EngagementID())
}

// writeBirthOutcome answers with the pair the Engagement holds and who
// recorded it, read after any write above so a correction names its maker.
func writeBirthOutcome(ctx context.Context, w apierr.Reply[BirthOutcomeResponse], c staffauth.Call, outcome, endedOn *string) {
	resp := BirthOutcomeResponse{EngagementID: c.EngagementID, BirthOutcome: outcome, PregnancyEndedOn: endedOn}
	if outcome != nil {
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
// the normalized date to write, which is nil for an un-recording, and for
// an 'unknown' outcome the Practice has no date for.
func validateOutcome(w http.ResponseWriter, req BirthOutcomeRequest) (endedOn *string, valid bool) {
	if req.BirthOutcome == nil {
		if !req.Correction {
			apierr.WriteError(w,
				"birthOutcome may only be cleared as a correction", http.StatusBadRequest)
			return nil, false
		}
		if req.PregnancyEndedOn != nil && *req.PregnancyEndedOn != "" {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
				"work with no birth outcome carries no date either",
				map[string]string{fieldPregnancyEndedOn: MsgEndedOnUnwanted})
			return nil, false
		}
		return nil, true
	}
	if !birthOutcomes[*req.BirthOutcome] {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
			"birthOutcome must be 'live_birth', 'loss' or 'unknown'",
			map[string]string{"birthOutcome": MsgBirthOutcomeUnknown})
		return nil, false
	}
	if req.PregnancyEndedOn == nil || *req.PregnancyEndedOn == "" {
		if *req.BirthOutcome != OutcomeUnknown {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
				"pregnancyEndedOn is required unless the birth outcome is 'unknown'",
				map[string]string{fieldPregnancyEndedOn: MsgEndedOnNeeded})
			return nil, false
		}
		return nil, true
	}
	if _, err := time.Parse(dateLayout, *req.PregnancyEndedOn); err != nil {
		apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
			"pregnancyEndedOn must be a date, as YYYY-MM-DD",
			map[string]string{fieldPregnancyEndedOn: MsgEndedOnMalformed})
		return nil, false
	}
	return req.PregnancyEndedOn, true
}

// unchanged reports whether the request asks for exactly what the row
// already holds -- the no-op that makes this endpoint safe to retry.
func unchanged(current birthOutcomeRow, outcome, endedOn *string) bool {
	return sameString(current.outcome, outcome) && sameString(current.endedOn, endedOn)
}

// sameString compares two nullable strings, treating null as a value of
// its own -- "not recorded" is a state this endpoint both reads and
// writes, so it has to compare equal to itself.
func sameString(a, b *string) bool {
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
			"this work already has a birth outcome; only a Practice Owner can correct it", nil)
		return true
	case frozen && !reader.Has(ownerRole):
		apierr.WriteError(w, "only a Practice Owner can correct a recorded birth outcome", http.StatusForbidden)
		return true
	case !frozen && correction:
		apierr.WriteError(w, "this work has no birth outcome to correct", http.StatusConflict)
		return true
	}
	return false
}

// refuseClearOnCompleted guards the one write on this endpoint that
// 00094's engagements_completed_is_explained forbids outright: clearing
// the outcome off an Engagement that has already reached 'completed'.
// The correction hatch stays open on a completed Engagement for every
// other move it makes -- a 'loss' recorded where a 'live_birth' belongs
// is still correctable in place -- because only the null case can leave
// a 'completed' row with no outcome at all.
//
// Named here rather than left to the database, because the constraint
// would surface as a raw violation and a 500. It carries
// CodeBirthOutcomeRequired, the same code TransitionHandler's own
// refusal does, because both say the one thing: a 'completed'
// Engagement carries a birth outcome. Sharing it is what keeps this 409
// tellable from the endpoint's other one (a correction offered where
// nothing is recorded) by its code rather than its prose, which is what
// #692 requires.
//
// The reader is told the order that works: reopening (completed ->
// active, Owner/Admin) frees the row, and it can be completed again
// afterwards. That order is safe for the reason ADR-0015 gives --
// reopening unfreezes nothing, so the clear still costs a deliberate
// Owner-only correction.
//
// It takes the row rather than the one column it reads, matching
// refuseUnexplainedCompletion's own shape: both guards ask a question
// about the Engagement as it stands, not about a field.
func refuseClearOnCompleted(w http.ResponseWriter, current birthOutcomeRow, outcome *string) bool {
	if outcome != nil || current.status != StatusCompleted {
		return false
	}
	apierr.Write(w, http.StatusConflict, apierr.CodeBirthOutcomeRequired, MsgOutcomeKeptOnCompleted, nil)
	return true
}

// MsgOutcomeKeptOnCompleted is refuseClearOnCompleted's message, written
// for the Engagement hub's Birth outcome section that shows it as it
// stands (#2308): why the record stays, and the order that frees it. The
// section says the same words, with a link to the care phase, before it
// sends a clear on a completed Engagement (engagementDetail.ts's
// OUTCOME_KEPT_ON_COMPLETED), so this is met only by a page whose reading
// went stale.
const MsgOutcomeKeptOnCompleted = "Completed work keeps its birth outcome. Reopen it first, then remove the record."
