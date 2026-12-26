package payments

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"slices"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/invoicereminder"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/staffauth"
)

const (
	fieldReminders = "reminders"

	diffKeyReminders       = "reminders"
	diffKeyRemindersBefore = "remindersBefore"
	diffKeyRemindersAfter  = "remindersAfter"

	msgReminderUnknown   = "Choose a reminder before the due day, after it, or both."
	msgReminderDayPassed = "The day for this reminder has already come. You can send one by hand instead."
)

// InvoiceRemindersRequest is the body of a PUT to PutInvoiceRemindersHandler:
// which of the reminders still to come should be on. One left out is off.
type InvoiceRemindersRequest struct {
	Reminders []invoicereminder.Timing `json:"reminders"`
}

// PutInvoiceRemindersHandler turns an open Invoice's reminders on and off
// (#3299), and records invoice_reminders_set in the Staff member's name when
// that changed any. A reminder that has already gone out stays as it is,
// named or not. Turning on one whose day has come is refused 409: the Staff
// member sends it by hand.
func PutInvoiceRemindersHandler() apierr.Endpoint[InvoiceReminding] {
	return staffauth.HandlerOf(func(w apierr.Reply[InvoiceReminding], r *http.Request, c staffauth.Call) {
		ctx, invoiceID := r.Context(), c.ID("invoiceId")
		var req InvoiceRemindersRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if refusal := unknownReminder(req.Reminders); refusal != nil {
			refusal.write(w)
			return
		}
		engagementID, zone, ok := requireRemindable(w, r, c, invoiceID)
		if !ok {
			return
		}
		held, err := invoicereminder.Read(ctx, c.Tx, []string{invoiceID}, zone)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		change := reminderChangeOf(held[invoiceID], req.Reminders)
		if change.isTooLate {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, msgReminderDayPassed, nil)
			return
		}
		if len(change.on)+len(change.off) > 0 && !turnReminders(w, r, c, engagementID, invoiceID, change) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
			return
		}
		writeReminding(w, r, c, invoiceID, zone)
	}, staffauth.PathID("Invoice", "invoiceId"))
}

func unknownReminder(timings []invoicereminder.Timing) *invoiceRefusal {
	if invoicereminder.IsKnown(timings) {
		return nil
	}
	return badField(msgReminderUnknown, fieldReminders, msgReminderUnknown)
}

// reminderChange is what a request asks to turn on and off, and which of the
// reminders still to come were on before it.
type reminderChange struct {
	on, off, wasOn []invoicereminder.Timing
	isTooLate      bool
}

func reminderChangeOf(held []invoicereminder.Reminder, wanted []invoicereminder.Timing) reminderChange {
	var out reminderChange
	for _, t := range invoicereminder.Timings() {
		isWanted := slices.Contains(wanted, t)
		i := slices.IndexFunc(held, func(r invoicereminder.Reminder) bool { return r.Timing == t })
		switch {
		case i < 0:
			out.isTooLate = out.isTooLate || isWanted
		case held[i].State == invoicereminder.On:
			out.wasOn = append(out.wasOn, t)
			if !isWanted {
				out.off = append(out.off, t)
			}
		case isWanted && (held[i].State == invoicereminder.Off || held[i].State == invoicereminder.Stopped):
			out.on = append(out.on, t)
		}
	}
	return out
}

func turnReminders(w http.ResponseWriter, r *http.Request, c staffauth.Call, engagementID, invoiceID string, change reminderChange) bool {
	ctx := r.Context()
	nowOn := slices.DeleteFunc(slices.Concat(change.wasOn, change.on), func(t invoicereminder.Timing) bool { return slices.Contains(change.off, t) })
	if !recordEngagementActivity(w, r, c, engagementID, invoiceID, activity.ActionInvoiceRemindersSet, map[string]any{
		diffKeyRemindersBefore: invoicereminder.ChoiceOf(change.wasOn),
		diffKeyRemindersAfter:  invoicereminder.ChoiceOf(nowOn),
	}) {
		// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure, not exercised by unit tests
		return false
	}
	err := invoicereminder.Turn(ctx, c.Tx, c.PracticeID, invoiceID, c.StaffID, change.on, true)
	if err == nil {
		err = invoicereminder.Turn(ctx, c.Tx, c.PracticeID, invoiceID, c.StaffID, change.off, false)
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	return true
}

// chosenReminders is what the raise of an Invoice was asked to remind about.
// The zero value is a request that said nothing, which sets none and leaves
// the Practice's last choice alone.
type chosenReminders struct {
	isAsked bool
	chosen  []invoicereminder.Timing
	offered []invoicereminder.Timing
}

func (rs *invoiceRaising) choose(timings []invoicereminder.Timing) {
	rs.reminders = chosenReminders{isAsked: timings != nil, chosen: timings}
}

// setReminders turns on invoiceID's reminders, each one chosen whose day is
// still to come, and returns those. Where one Invoice of a payment schedule
// is due too soon for a reminder, the others still get theirs.
func (rs *invoiceRaising) setReminders(ctx context.Context, c staffauth.Call, invoiceID string, dueAt time.Time) ([]invoicereminder.Timing, error) {
	if !rs.reminders.isAsked {
		return nil, nil
	}
	due, today := practicetimezone.DayOf(dueAt, rs.zone), practicetimezone.DayOf(clock.Now(ctx), rs.zone)
	rs.reminders.offered = append(rs.reminders.offered, invoicereminder.ToCome(invoicereminder.Timings(), due, today)...)
	set := invoicereminder.ToCome(rs.reminders.chosen, due, today)
	if err := invoicereminder.Turn(ctx, c.Tx, c.PracticeID, invoiceID, c.StaffID, set, true); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("payments: set reminders: %w", err)
	}
	return set, nil
}

func (rs *invoiceRaising) rememberReminders(ctx context.Context, tx *sql.Tx, practiceID string) error {
	if !rs.reminders.isAsked {
		return nil
	}
	if err := invoicereminder.RememberChoice(ctx, tx, practiceID, rs.reminders.chosen, rs.reminders.offered); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: remember reminders: %w", err)
	}
	return nil
}
