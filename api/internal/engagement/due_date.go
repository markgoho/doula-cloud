package engagement

import (
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
)

// fieldDueDate is the dueDate json tag, which this endpoint's one field
// refusal keys its Details under.
const fieldDueDate = "dueDate"

// DueDateChangeRequest carries an Engagement's new due date (#2013): a
// calendar day, YYYY-MM-DD, never an instant -- ADR-0036's rule that a
// day is the Practice's day applies to an instant turned into a day, and
// a due date is a day from the start.
type DueDateChangeRequest struct {
	DueDate string `json:"dueDate"`
	// Override saves a date more than 56 days from the first one (#4318),
	// an Owner's or an Admin's act, for a mistyped date.
	Override bool `json:"override,omitzero"`
}

// maxDueDateShiftDays is how far a due date moves from the first one the
// Engagement held before it reads as a later birth. 00093's sibling
// trigger, engagements_keep_history, holds the same number.
const maxDueDateShiftDays = 56

// DueDateChangeResponse confirms the due date the Engagement now holds.
type DueDateChangeResponse struct {
	EngagementID string `json:"engagementId"`
	DueDate      string `json:"dueDate"`
}

// ChangeDueDateHandler sets an Engagement's due date after its
// Engagement Request was approved (#2013). engagementrequest.Approve
// writes it once; a dating scan or a midwife's revised estimate moves it
// in real care, and ADR-0015 standing rule 2 ("an Engagement is editable
// in place") is why that is a change here rather than a new Engagement.
//
// Who may: refuseFactWrite, the gate every other ADR-0015 mutable fact
// uses (ChangeKindHandler, TransitionHandler, RecordBirthOutcomeHandler)
// -- an Owner, an Admin or an employee Doula; a contractor Doula is
// refused outright, and so is a member with none of the three roles.
//
// What it does not refuse: a date in the past (an overdue birth's
// revised estimate is real) and a change after the birth outcome is
// recorded. ADR-0015's freeze names client_id, birth_outcome and
// pregnancy_ended_on, and not the due date; once the pregnancy has ended
// the On-call window ends on pregnancy_ended_on, and the portal already
// hides a due date once any birth outcome is recorded
// (portal.DetailHandler, IsBabyStillExpected), so a later correction
// changes no Client surface that presumes a baby. It sets a date and never clears one:
// intake demands a due date on birth work, and nothing yet asks for a
// way to remove one.
//
// What follows the new date needs no write of its own. The On-call
// window is derived on every read (oncall.DeriveWindow), the portal and
// the Staff detail read the column on every request, and the Offer
// copies the date only when an Offer is sent.
//
// PUT and no Idempotency-Key, the same naturally-idempotent shape
// ChangeKindHandler's own PUT uses: re-sending the date the Engagement
// already holds writes nothing and raises no second Activity row. The
// write is compare-and-set on the date this handler just read (IS NOT
// DISTINCT FROM, because the column is nullable), so a concurrent change
// is never silently overwritten.
//
// The Activity row is due_date_changed, with both sides of the fact
// (dueDateBefore, null for a first date, and dueDateAfter) and the Staff
// member who acted. It is kept from a Client by the Activity catalog, beside
// kind_changed: the Practice's own record of how a mutable fact came to
// be.
//
// Must be mounted behind staffauth.Middleware.
func ChangeDueDateHandler() apierr.Endpoint[DueDateChangeResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[DueDateChangeResponse], r *http.Request, c staffauth.Call) {
		if refuseFactWrite(w, c.Reader, "A contractor Doula cannot change the due date of this care") {
			return
		}

		var req DueDateChangeRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		day, err := time.Parse(time.DateOnly, strings.TrimSpace(req.DueDate))
		if err != nil {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument,
				"The due date must be a calendar day, YYYY-MM-DD",
				map[string]string{fieldDueDate: MsgDueDateMalformed})
			return
		}
		target := day.Format(time.DateOnly)

		var current *string
		var first sql.NullTime
		err = c.Tx.QueryRowContext(r.Context(),
			`SELECT due_date::text, first_due_date FROM engagements WHERE id = $1 AND practice_id = $2`,
			c.EngagementID, c.PracticeID,
		).Scan(&current, &first)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, "Engagement not found", http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if current != nil && *current == target {
			w.JSON(http.StatusOK, DueDateChangeResponse{EngagementID: c.EngagementID, DueDate: target})
			return
		}

		tooFar := first.Valid && daysApart(first.Time, day) > maxDueDateShiftDays
		if tooFar && !req.Override {
			apierr.Write(w, http.StatusConflict, apierr.CodeDueDateTooFar, fmt.Sprintf(
				"More than 8 weeks from the first due date, %s. An Owner or Admin can save a date that was typed wrong.",
				first.Time.Format("January 2, 2006")), nil)
			return
		}
		if tooFar {
			if !c.Reader.IsOwnerOrAdmin() {
				apierr.WriteError(w, "Only a Practice Owner or Admin can save a due date this far from the first one", http.StatusForbidden)
				return
			}
			// The trigger's door, for this transaction only.
			if _, err := c.Tx.ExecContext(r.Context(),
				`SELECT set_config('app.allow_due_date_override', 'on', true)`); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}

		result, err := c.Tx.ExecContext(r.Context(),
			`UPDATE engagements SET due_date = $1::date
			  WHERE id = $2 AND practice_id = $3 AND due_date IS NOT DISTINCT FROM $4::date`,
			target, c.EngagementID, c.PracticeID, current,
		)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if n, err := result.RowsAffected(); err != nil || n != 1 {
			// coverage:ignore reason: driver RowsAffected failure or a concurrent writer already changed this Engagement's due date, neither exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		diff := map[string]any{"dueDateBefore": current, "dueDateAfter": target}
		if tooFar {
			diff["overridden"] = true
		}
		if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionDueDateChanged, diff); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		w.JSON(http.StatusOK, DueDateChangeResponse{EngagementID: c.EngagementID, DueDate: target})
	}, staffauth.EngagementID())
}

// daysApart is the number of calendar days between two dates, either way.
func daysApart(a, b time.Time) int {
	return int(a.Sub(b).Abs().Hours() / 24)
}
