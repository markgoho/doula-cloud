// Package carelength owns how long after a birth care usually runs: a
// Practice's own number of weeks for each kind of care, and one Engagement's
// where it differs (ADR-0090). It says when care is expected to end. Nothing
// ends, locks or costs a Credit by it.
package carelength

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
)

const actionPracticeChanged = string(activity.ActionPracticeCareLengthChanged)

// The bounds the columns' CHECKs hold. The most is the year in which care can
// be added for a birth (CareDaysAfterBirth).
const (
	minWeeks = 1
	maxWeeks = 52
)

// The refusals of a number of weeks outside the bounds, one for each field.
const (
	MsgBirthWeeksRange      = "Enter the weeks for birth care, from 1 to 52"
	MsgPostpartumWeeksRange = "Enter the weeks for postpartum care, from 1 to 52"
	MsgCareWeeksRange       = "Enter the weeks of care, from 1 to 52"
)

// WeeksExpr is the weeks of care after the birth an Engagement e at a
// Practice p has: its own number, or the Practice's for what was sold. Birth
// care with care the Client agreed to add runs for the longer of the two.
const WeeksExpr = `COALESCE(e.care_weeks, CASE
	WHEN e.kind = 'postpartum' THEN p.postpartum_care_weeks
	WHEN EXISTS (SELECT 1 FROM contract_added_hours h JOIN contracts hc ON hc.id = h.contract_id
	              WHERE hc.engagement_id = e.id AND hc.status <> 'voided' AND h.signed_at IS NOT NULL)
	THEN GREATEST(p.birth_care_weeks, p.postpartum_care_weeks)
	ELSE p.birth_care_weeks END)`

// Usual is a Practice's usual length of care, in weeks after the birth.
type Usual struct {
	BirthWeeks      int `json:"birthWeeks"`
	PostpartumWeeks int `json:"postpartumWeeks"`
}

// Response is the setting and who last changed it. LastChanged is absent
// while nobody has.
type Response struct {
	Usual
	LastChanged *activitypage.Stamp `json:"lastChanged,omitzero"`
}

type usualDiff struct {
	BirthWeeksBefore      int `json:"birthWeeksBefore"`
	BirthWeeksAfter       int `json:"birthWeeksAfter"`
	PostpartumWeeksBefore int `json:"postpartumWeeksBefore"`
	PostpartumWeeksAfter  int `json:"postpartumWeeksAfter"`
}

func inRange(weeks int) bool { return weeks >= minWeeks && weeks <= maxWeeks }

func read(ctx context.Context, tx *sql.Tx, practiceID string) (Usual, error) {
	var u Usual
	if err := tx.QueryRowContext(ctx,
		`SELECT birth_care_weeks, postpartum_care_weeks FROM practices WHERE id = $1`, practiceID,
	).Scan(&u.BirthWeeks, &u.PostpartumWeeks); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Usual{}, fmt.Errorf("carelength: read: %w", err)
	}
	return u, nil
}

func write(ctx context.Context, tx *sql.Tx, practiceID, actorStaffID string, before, after Usual) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE practices SET birth_care_weeks = $1, postpartum_care_weeks = $2 WHERE id = $3`,
		after.BirthWeeks, after.PostpartumWeeks, practiceID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("carelength: write: %w", err)
	}
	if err := activity.RecordPracticeChange(ctx, tx, practiceID, actorStaffID, actionPracticeChanged, usualDiff{
		BirthWeeksBefore: before.BirthWeeks, BirthWeeksAfter: after.BirthWeeks,
		PostpartumWeeksBefore: before.PostpartumWeeks, PostpartumWeeksAfter: after.PostpartumWeeks,
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("carelength: record change: %w", err)
	}
	return nil
}

func respond(w apierr.Reply[Response], r *http.Request, c staffauth.Call, u Usual) {
	changed, err := activitypage.Latest(r.Context(), c.Tx, activitypage.LatestQuery{
		PracticeID: c.PracticeID, SubjectKind: activity.SubjectPractice, SubjectID: c.PracticeID, Action: actionPracticeChanged,
	})
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return
	}
	w.JSON(http.StatusOK, Response{Usual: u, LastChanged: changed})
}

// GetHandler reads the Practice's usual length of care. Owner and Admin only,
// declared at the mount.
//
// Must be mounted behind staffauth.Middleware.
func GetHandler() apierr.Endpoint[Response] {
	return staffauth.HandlerOf(func(w apierr.Reply[Response], r *http.Request, c staffauth.Call) {
		u, err := read(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		respond(w, r, c, u)
	})
}

// PutHandler states both lengths together. Owner and Admin only, declared at
// the mount. Idempotent by construction: a retry with the same body writes
// nothing and records nothing new.
//
// Must be mounted behind staffauth.Middleware.
func PutHandler() apierr.Endpoint[Response] {
	return staffauth.HandlerOf(func(w apierr.Reply[Response], r *http.Request, c staffauth.Call) {
		var after Usual
		if !apierr.DecodeJSON(w, r, &after) {
			return
		}
		refusal := map[string]string{}
		if !inRange(after.BirthWeeks) {
			refusal["birthWeeks"] = MsgBirthWeeksRange
		}
		if !inRange(after.PostpartumWeeks) {
			refusal["postpartumWeeks"] = MsgPostpartumWeeksRange
		}
		if len(refusal) > 0 {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
				"We couldn't save the length of care", refusal)
			return
		}
		// jscpd:ignore-start -- the full-replace write's shape, as each settings package writes it
		before, err := read(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if before != after {
			if err := write(r.Context(), c.Tx, c.PracticeID, c.StaffID, before, after); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		respond(w, r, c, after)
	})
	// jscpd:ignore-end
}

// EngagementLength is one Engagement's weeks of care after the birth.
type EngagementLength struct {
	CareWeeks int `json:"careWeeks"`
}

// PutEngagementHandler states one Engagement's own length of care. Owner and
// Admin only, declared at the mount. Idempotent: the length it already has,
// its own or the Practice's, writes nothing.
//
// Must be mounted behind staffauth.Middleware.
func PutEngagementHandler() apierr.Endpoint[EngagementLength] {
	return staffauth.HandlerOf(func(w apierr.Reply[EngagementLength], r *http.Request, c staffauth.Call) {
		var after EngagementLength
		if !apierr.DecodeJSON(w, r, &after) {
			return
		}
		if !inRange(after.CareWeeks) {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
				"We couldn't save the length of care", map[string]string{"careWeeks": MsgCareWeeksRange})
			return
		}
		var before int
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT `+WeeksExpr+` FROM engagements e JOIN practices p ON p.id = e.practice_id
			  WHERE e.id = $1 AND e.practice_id = $2 FOR UPDATE OF e`,
			c.EngagementID, c.PracticeID,
		).Scan(&before)
		// jscpd:ignore-start -- the answer to a read of one Engagement, as each write on one gives it
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, "Engagement not found", http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		// jscpd:ignore-end
		if before != after.CareWeeks {
			if err := writeEngagement(r.Context(), c, before, after.CareWeeks); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		w.JSON(http.StatusOK, after)
	}, staffauth.EngagementID())
}

func writeEngagement(ctx context.Context, c staffauth.Call, before, after int) error {
	if _, err := c.Tx.ExecContext(ctx,
		`UPDATE engagements SET care_weeks = $1 WHERE id = $2 AND practice_id = $3`,
		after, c.EngagementID, c.PracticeID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("carelength: write engagement: %w", err)
	}
	//nolint:wrapcheck // RecordOnEngagement names its own failures
	return activity.RecordOnEngagement(ctx, c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID),
		activity.ActionCareLengthChanged, map[string]int{"careWeeksBefore": before, "careWeeksAfter": after})
}
