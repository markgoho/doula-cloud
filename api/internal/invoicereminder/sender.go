package invoicereminder

import (
	"context"
	"database/sql"
	"fmt"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/invoicenotice"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/practicetimezone"
)

// SendHour is the hour of the Practice's day from which a reminder goes.
const SendHour = 10

// Sender is the drain's scan for reminders whose day has come (#3299): each
// tick it takes every one that is on and not yet dealt with, from 10 in the
// morning in the Practice's zone, and queues one mail for each Client. It is
// an outbox.Processor, so the drain's one Cloud Scheduler tick runs it.
//
// A reminder is dropped, and never sent later, where its Invoice is no longer
// open or has a payment on its way, where the Client was already emailed about
// an Invoice that day, and where its day went by with no tick.
type Sender struct{}

// dueQuery takes each reminder whose time has come as of $1, with $2 the lead
// days and $3 the hour, and holds it until the tick commits.
const dueQuery = `SELECT d.invoice_id::text, d.timing::text, d.practice_id::text, d.client_id::text, d.is_today AND d.is_to_pay
	  FROM (
	       SELECT r.invoice_id, r.timing, r.practice_id, e.client_id, i.due_at,
	              i.status = 'open' AND NOT ` + invoicestatus.PaymentOnItsWayExpr + ` AS is_to_pay,
	              day.goes_on = timezone(p.timezone, $1::timestamptz)::date AS is_today,
	              day.goes_on + make_interval(hours => $3::int) <= timezone(p.timezone, $1::timestamptz) AS is_due
	         FROM invoice_reminders r
	         JOIN invoices i ON i.id = r.invoice_id
	         JOIN contracts ct ON ct.id = i.contract_id
	         JOIN engagements e ON e.id = ct.engagement_id
	         JOIN practices p ON p.id = r.practice_id
	        CROSS JOIN LATERAL (
	              SELECT (i.due_at AT TIME ZONE p.timezone)::date + CASE r.timing WHEN 'before' THEN -$2::int ELSE $2::int END AS goes_on
	             ) day
	        WHERE r.is_on AND r.handled_at IS NULL
	          FOR UPDATE OF r SKIP LOCKED
	       ) d
	 WHERE d.is_due
	 ORDER BY d.client_id, d.due_at, d.invoice_id`

type dueReminder struct {
	invoiceID, timing, practiceID, clientID string
	isToSend                                bool
}

// ProcessPending deals with every reminder due as of clock.Now(ctx), behind
// the worker door 00209 opens on Invoices. A mail and the reminders it is for
// commit together or not at all.
func (Sender) ProcessPending(ctx context.Context, tx *sql.Tx) error {
	due, err := readDue(ctx, tx)
	if err != nil {
		// coverage:ignore reason: DB failure inside readDue, not exercised by unit tests
		return err
	}
	for start := 0; start < len(due); {
		end := start + 1
		for end < len(due) && due[end].clientID == due[start].clientID {
			end++
		}
		if err := remindClient(ctx, tx, due[start:end]); err != nil {
			// coverage:ignore reason: DB failure inside remindClient, not exercised by unit tests
			return err
		}
		start = end
	}
	return nil
}

func readDue(ctx context.Context, tx *sql.Tx) ([]dueReminder, error) {
	rows, err := tx.QueryContext(ctx, dueQuery, clock.Now(ctx), LeadDays, SendHour)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("invoicereminder: find due: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var due []dueReminder
	for rows.Next() {
		var d dueReminder
		if err := rows.Scan(&d.invoiceID, &d.timing, &d.practiceID, &d.clientID, &d.isToSend); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("invoicereminder: scan due: %w", err)
		}
		due = append(due, d)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("invoicereminder: iterate due: %w", err)
	}
	return due, nil
}

// remindClient deals with one Client's due reminders: one mail for all of
// the Invoices still to pay, and none if today already had one.
func remindClient(ctx context.Context, tx *sql.Tx, due []dueReminder) error {
	var invoiceIDs []string
	for _, d := range due {
		if d.isToSend {
			invoiceIDs = append(invoiceIDs, d.invoiceID)
		}
	}
	outboxID, err := queueOne(ctx, tx, due[0].practiceID, due[0].clientID, invoiceIDs)
	if err != nil {
		// coverage:ignore reason: DB failure inside queueOne, not exercised by unit tests
		return err
	}
	for _, d := range due {
		if _, err := tx.ExecContext(ctx,
			`UPDATE invoice_reminders SET handled_at = $3, outbox_id = $4 WHERE invoice_id = $1 AND timing = $2::invoice_reminder_timing`,
			d.invoiceID, d.timing, clock.Now(ctx), sql.NullString{String: outboxID, Valid: d.isToSend && outboxID != ""},
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("invoicereminder: mark handled: %w", err)
		}
	}
	return nil
}

// queueOne is the id of the mail it queued about invoiceIDs, empty where it
// queued none.
func queueOne(ctx context.Context, tx *sql.Tx, practiceID, clientID string, invoiceIDs []string) (string, error) {
	if len(invoiceIDs) == 0 {
		return "", nil
	}
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: dueQuery already read this zone, so a failure here is the database's, not exercised by unit tests
		return "", fmt.Errorf("invoicereminder: %w", err)
	}
	if err := invoicenotice.LockClient(ctx, tx, clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("invoicereminder: %w", err)
	}
	asked, err := invoicenotice.AskedToPaySince(ctx, tx, []string{clientID}, practicetimezone.DayOf(clock.Now(ctx), zone).Start(zone))
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("invoicereminder: %w", err)
	}
	if asked[clientID] != "" {
		return "", nil
	}
	id, err := invoicenotice.QueueSetReminder(ctx, tx, practiceID, invoiceIDs)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("invoicereminder: %w", err)
	}
	return id, nil
}
