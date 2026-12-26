// Package invoicereminder is the reminders a person sets with an Invoice
// (#3299): an email to the Client 3 days before the due day, and one 3 days
// after it while the Invoice is still unpaid. invoice_reminders holds what was
// chosen; Sender queues each one's mail on its day, through invoicenotice.
// A reminder sent by hand is package payments'.
package invoicereminder

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/reminder"
)

// Timing is which of an Invoice's two reminders one is.
type Timing string

// The two timings.
const (
	Before Timing = "before"
	After  Timing = "after"
)

// LeadDays is how many days before or after the due day a reminder goes.
const LeadDays = 3

// Timings is both, in the order they go out.
func Timings() []Timing { return []Timing{Before, After} }

// IsKnown is whether every one of timings is one of the two.
func IsKnown(timings []Timing) bool {
	return !slices.ContainsFunc(timings, func(t Timing) bool { return t != Before && t != After })
}

// DayFor is the day the reminder goes for an Invoice due on due.
func (t Timing) DayFor(due practicetimezone.Day) practicetimezone.Day {
	if t == Before {
		return due.AddDays(-LeadDays)
	}
	return due.AddDays(LeadDays)
}

// State is where one reminder stands.
type State string

// A reminder's states. NotSent is one whose day came when there was nothing
// to remind about, or when the Client had already been emailed about an
// Invoice that day. Stopped is one that recording a birth turned off. The last
// three are reminder.Delivery's, what became of its mail.
const (
	On           State = "on"
	Off          State = "off"
	Stopped      State = "stopped"
	NotSent      State = "not_sent"
	Queued       State = "queued"
	Sent         State = "sent"
	NotDelivered State = "not_delivered"
)

// Reminder is one of an Invoice's reminders: the Practice-zone day it goes
// or went, where it stands, and who last turned it on or off, empty where
// nobody has.
type Reminder struct {
	Timing Timing `json:"timing"`
	On     string `json:"on"`
	State  State  `json:"state"`
	By     string `json:"by,omitempty"`
}

// Choice is which reminders were chosen, as the Activity ledger words it.
type Choice string

// The four choices.
const (
	Neither    Choice = "none"
	OnlyBefore Choice = "before"
	OnlyAfter  Choice = "after"
	Both       Choice = "both"
)

// ChoiceOf words timings.
func ChoiceOf(timings []Timing) Choice {
	hasBefore, hasAfter := slices.Contains(timings, Before), slices.Contains(timings, After)
	switch {
	case hasBefore && hasAfter:
		return Both
	case hasBefore:
		return OnlyBefore
	case hasAfter:
		return OnlyAfter
	default:
		return Neither
	}
}

// ToCome is the ones of timings whose day is still ahead of today for an
// Invoice due on due. A reminder whose day has come is never offered.
func ToCome(timings []Timing, due, today practicetimezone.Day) []Timing {
	return slices.DeleteFunc(slices.Clone(timings), func(t Timing) bool { return t.DayFor(due) <= today })
}

// Turn sets the named reminders of an Invoice on or off in staffID's name.
// The caller has checked that each one's day is still to come.
func Turn(ctx context.Context, tx *sql.Tx, practiceID, invoiceID, staffID string, timings []Timing, isOn bool) error {
	for _, t := range timings {
		if _, err := tx.ExecContext(ctx,
			`INSERT INTO invoice_reminders (invoice_id, timing, practice_id, is_on, set_by_staff_id, set_at)
			 VALUES ($1, $2::invoice_reminder_timing, $3, $4, $5, $6)
			 ON CONFLICT (invoice_id, timing) DO UPDATE
			    SET is_on = EXCLUDED.is_on, set_by_staff_id = EXCLUDED.set_by_staff_id, set_at = EXCLUDED.set_at, stopped_at = NULL
			  WHERE invoice_reminders.handled_at IS NULL`,
			invoiceID, string(t), practiceID, isOn, staffID, clock.Now(ctx),
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("invoicereminder: turn %s: %w", t, err)
		}
	}
	return nil
}

// LastChoice is what the Practice chose the last time it sent an Invoice,
// none before it has sent one.
func LastChoice(ctx context.Context, tx *sql.Tx, practiceID string) ([]Timing, error) {
	var isBefore, isAfter bool
	if err := tx.QueryRowContext(ctx,
		`SELECT invoice_reminds_before, invoice_reminds_after FROM practices WHERE id = $1`, practiceID,
	).Scan(&isBefore, &isAfter); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("invoicereminder: read last choice: %w", err)
	}
	out := []Timing{}
	if isBefore {
		out = append(out, Before)
	}
	if isAfter {
		out = append(out, After)
	}
	return out, nil
}

// RememberChoice keeps chosen as the Practice's last choice. A timing that
// was not offered, because its day had come, keeps what it was.
func RememberChoice(ctx context.Context, tx *sql.Tx, practiceID string, chosen, offered []Timing) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE practices
		    SET invoice_reminds_before = CASE WHEN $2 THEN $3 ELSE invoice_reminds_before END,
		        invoice_reminds_after = CASE WHEN $4 THEN $5 ELSE invoice_reminds_after END
		  WHERE id = $1`,
		practiceID, slices.Contains(offered, Before), slices.Contains(chosen, Before), slices.Contains(offered, After), slices.Contains(chosen, After),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("invoicereminder: remember choice: %w", err)
	}
	return nil
}

// readQuery is each Invoice among $1 with its two timings and what is stored
// for each; $2 stands in for the name of a person who has left.
const readQuery = `SELECT i.id::text, i.due_at, t.timing::text, COALESCE(r.is_on, false), r.stopped_at IS NOT NULL, r.handled_at IS NOT NULL,
	       o.status::text, CASE WHEN r.invoice_id IS NOT NULL THEN COALESCE(s.name, $2) ELSE '' END
	  FROM invoices i
	 CROSS JOIN unnest(enum_range(NULL::invoice_reminder_timing)) AS t(timing)
	  LEFT JOIN invoice_reminders r ON r.invoice_id = i.id AND r.timing = t.timing
	  LEFT JOIN invoice_notice_outbox o ON o.id = r.outbox_id
	  LEFT JOIN staff s ON s.id = r.set_by_staff_id AND s.deleted_at IS NULL
	 WHERE i.id = ANY($1::uuid[])
	 ORDER BY i.id, t.timing`

// Read is each Invoice's reminders, by its id: those still to come, on or
// off, and those whose day came while they were on.
func Read(ctx context.Context, tx *sql.Tx, invoiceIDs []string, zone *time.Location) (map[string][]Reminder, error) {
	rows, err := tx.QueryContext(ctx, readQuery, invoiceIDs, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("invoicereminder: read: %w", err)
	}
	defer func() { _ = rows.Close() }()
	today := practicetimezone.DayOf(clock.Now(ctx), zone)
	out := map[string][]Reminder{}
	for rows.Next() {
		var (
			invoiceID                  string
			dueAt                      time.Time
			one                        Reminder
			isOn, isStopped, isHandled bool
			mail                       sql.NullString
		)
		if err := rows.Scan(&invoiceID, &dueAt, &one.Timing, &isOn, &isStopped, &isHandled, &mail, &one.By); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("invoicereminder: scan: %w", err)
		}
		day := one.Timing.DayFor(practicetimezone.DayOf(dueAt, zone))
		if !isOn && day <= today {
			continue
		}
		one.On, one.State = string(day), stateOf(isOn, isStopped, isHandled, mail)
		out[invoiceID] = append(out[invoiceID], one)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("invoicereminder: iterate: %w", err)
	}
	return out, nil
}

func stateOf(isOn, isStopped, isHandled bool, mail sql.NullString) State {
	switch {
	case isStopped:
		return Stopped
	case !isOn:
		return Off
	case !isHandled:
		return On
	case !mail.Valid:
		return NotSent
	default:
		return State(reminder.DeliveryOf(mail.String))
	}
}

// stopQuery turns off what has not gone out, a mail still waiting to be sent
// included. $4 is whether the Client's postpartum care is stopped with it.
const stopQuery = `UPDATE invoice_reminders r
	   SET is_on = false, stopped_at = $3, set_by_staff_id = $2, set_at = $3
	  FROM invoices i
	  JOIN contracts ct ON ct.id = i.contract_id
	  JOIN engagements e ON e.id = ct.engagement_id
	 WHERE i.id = r.invoice_id AND i.status = 'open' AND r.is_on
	   AND (r.handled_at IS NULL OR EXISTS (SELECT 1 FROM invoice_notice_outbox o WHERE o.id = r.outbox_id AND o.status = 'pending'))
	   AND (e.id = $1 OR ($4 AND e.kind = 'postpartum' AND e.client_id = (SELECT client_id FROM engagements WHERE id = $1)))
	RETURNING i.id::text, e.id::text`

// StopForBirth turns off every reminder still to come on engagementID's
// Invoices, because a birth outcome was just recorded on it by staffID: an
// email about money is a person's to send from then on. A loss stops those on
// the Client's postpartum care too. A person can turn one on again.
func StopForBirth(ctx context.Context, tx *sql.Tx, practiceID, engagementID, staffID string, isLoss bool) error {
	stopped, err := stop(ctx, tx, engagementID, staffID, isLoss)
	if err != nil {
		// coverage:ignore reason: DB failure inside stop, not exercised by unit tests
		return err
	}
	for _, s := range stopped {
		if err := activity.RecordOnEngagement(ctx, tx, practiceID, s.engagementID, activity.StaffActor(staffID), activity.ActionInvoiceRemindersStopped, nil,
			activity.About(activity.DiffKeyInvoiceID, s.invoiceID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("invoicereminder: record stop: %w", err)
		}
	}
	return nil
}

type stoppedOn struct{ invoiceID, engagementID string }

// stop is each Invoice stopQuery turned a reminder off on, once.
func stop(ctx context.Context, tx *sql.Tx, engagementID, staffID string, isLoss bool) ([]stoppedOn, error) {
	rows, err := tx.QueryContext(ctx, stopQuery, engagementID, staffID, clock.Now(ctx), isLoss)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("invoicereminder: stop: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []stoppedOn
	for rows.Next() {
		var s stoppedOn
		if err := rows.Scan(&s.invoiceID, &s.engagementID); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("invoicereminder: scan stopped: %w", err)
		}
		if !slices.Contains(out, s) {
			out = append(out, s)
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("invoicereminder: iterate stopped: %w", err)
	}
	return out, nil
}
