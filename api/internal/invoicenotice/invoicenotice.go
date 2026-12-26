// Package invoicenotice is the Practice Notification (ADR-0009) a Client gets
// from DoulaCloud about an Invoice (#3427, spec #3417): that she has a new
// invoice, when one is raised in either billing mode, or several, in one mail
// for a whole payment schedule (#4010), that her card payment arrived, and
// that an Invoice is still to pay (#3299), when a Staff member asks for it or
// on a day they set (package invoicereminder). One outbox,
// invoice_notice_outbox, with one kind per message; the mail is content-free (no Client name, no amount, no Practice
// name) and carries one link. A Client with no way into the portal is
// dead-lettered at send time. Each send is recorded on the Engagement's
// Activity, once for each Invoice it told her about.
package invoicenotice

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"strings"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/invoicestatus"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/portalinvite"
)

const table = "invoice_notice_outbox"

// Kind is which message a row sends.
type Kind string

// The three messages.
const (
	Raised          Kind = "raised"
	PaymentReceived Kind = "payment_received"
	Reminder        Kind = "reminder"
)

// QueueRaised writes a pending "you have a new invoice" row for invoiceID in
// tx, the transaction that raised it, so the mail survives exactly when the
// Invoice does. staffID is the Staff member who raised it.
func QueueRaised(ctx context.Context, tx *sql.Tx, practiceID, invoiceID, staffID string) error {
	return queue(ctx, tx, practiceID, invoiceID, Raised, nil, sql.NullString{}, sql.NullString{String: staffID, Valid: staffID != ""})
}

// QueueScheduleRaised writes one pending "you have new invoices" row for all
// of a payment schedule's Invoices, in the transaction that raised them.
func QueueScheduleRaised(ctx context.Context, tx *sql.Tx, practiceID string, invoiceIDs []string, staffID string) error {
	return queue(ctx, tx, practiceID, invoiceIDs[0], Raised, invoiceIDs, sql.NullString{}, sql.NullString{String: staffID, Valid: staffID != ""})
}

// QueuePaymentReceived writes a pending "your payment was received" row for
// paymentID, a card Payment on invoiceID, in the transaction that recorded it.
func QueuePaymentReceived(ctx context.Context, tx *sql.Tx, practiceID, invoiceID, paymentID string) error {
	return queue(ctx, tx, practiceID, invoiceID, PaymentReceived, nil, sql.NullString{String: paymentID, Valid: true}, sql.NullString{})
}

// QueueReminder writes a pending "you have an invoice to pay" row for
// invoiceID, in the transaction that recorded staffID asking for it.
func QueueReminder(ctx context.Context, tx *sql.Tx, practiceID, invoiceID, staffID string) error {
	return queue(ctx, tx, practiceID, invoiceID, Reminder, nil, sql.NullString{}, sql.NullString{String: staffID, Valid: true})
}

// QueueSetReminder writes a pending reminder about invoiceIDs, one Client's,
// on the day it was set for, and returns its id. No Staff member asked for it
// just now, so the row names none; that is how a reminder set with an Invoice
// is told from one sent by hand. It writes nothing, and returns no id, while
// an earlier reminder about the first Invoice is still waiting to go.
func QueueSetReminder(ctx context.Context, tx *sql.Tx, practiceID string, invoiceIDs []string) (string, error) {
	var several []string
	if len(invoiceIDs) > 1 {
		several = invoiceIDs
	}
	var id string
	err := tx.QueryRowContext(ctx, insertRow+` RETURNING id`,
		practiceID, invoiceIDs[0], nil, string(Reminder), nil, several, clock.Now(ctx)).Scan(&id)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("invoicenotice: queue set reminder: %w", err)
	}
	return id, nil
}

const insertRow = `INSERT INTO invoice_notice_outbox (practice_id, invoice_id, payment_id, kind, triggered_by_staff_id, schedule_invoice_ids, next_attempt_at, created_at)
		 VALUES ($1, $2, $3::uuid, $4::invoice_notice_kind, $5::uuid, $6::uuid[], $7, $7)
		 ON CONFLICT (kind, invoice_id) WHERE status = 'pending' DO NOTHING`

// queue always writes the row, as the Contract notice's does: a Client who
// cannot sign in is told so on the row itself, dead-lettered at send time,
// rather than by a mail that never existed. A second queue while one of the
// same kind is pending for the Invoice writes nothing.
func queue(ctx context.Context, tx *sql.Tx, practiceID, invoiceID string, kind Kind, scheduleInvoiceIDs []string, paymentID, staffID sql.NullString) error {
	now := clock.Now(ctx)
	if _, err := tx.ExecContext(ctx, insertRow,
		practiceID, invoiceID, paymentID, string(kind), staffID, scheduleInvoiceIDs, now,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("invoicenotice: queue %s: %w", kind, err)
	}
	return nil
}

// Worker sends due invoice_notice_outbox rows through outbox.MailWorker.
type Worker = outbox.MailWorker[pendingRow]

// NewWorker builds the Invoice-notice worker around mailer.
func NewWorker(mailer outbox.Mailer) Worker {
	return Worker{
		Mailer:     mailer,
		Table:      table,
		ClaimQuery: claimQuery,
		Scan:       scanRow,
		Compose:    compose(mailer),
		AfterSent:  recordSent,
	}
}

type pendingRow struct {
	id           string
	kind         Kind
	invoiceID    string
	isSchedule   bool
	openIDs      string
	isSet        bool
	practiceID   string
	engagementID string
	email        sql.NullString
	state        sql.NullString
	expiresAt    sql.NullTime
	delivery     sql.NullString
}

// jscpd:ignore-start -- the claim's access join and compose's send-time guard are superbillnotice's, over this package's own table and row

// The claim reads the Invoice through the worker door 00209 opened, her
// Contract and Engagement through 00182's, and the Client and her access
// through 00032's, joined by the same projection the Engagement page's
// readout uses. openIDs is the row's Invoices still open, comma-separated,
// read with the claim so the mail and its Activity entries name the same ones.
// A reminder's leave out an Invoice with a bank payment on its way, and one
// whose set reminder was turned off after this row was queued.
const claimQuery = `SELECT o.id, o.attempt_count, o.id, o.kind::text, i.id, o.schedule_invoice_ids IS NOT NULL,
	        COALESCE((SELECT string_agg(i.id::text, ',' ORDER BY i.created_at) FROM invoices i
	                   WHERE i.id = ANY (COALESCE(o.schedule_invoice_ids, ARRAY[o.invoice_id])) AND i.status = 'open'
	                     AND (o.kind <> 'reminder' OR NOT (` + invoicestatus.PaymentOnItsWayExpr + `
	                          OR EXISTS (SELECT 1 FROM invoice_reminders r WHERE r.outbox_id = o.id AND r.invoice_id = i.id AND NOT r.is_on)))), ''),
	        o.kind = 'reminder' AND o.triggered_by_staff_id IS NULL,
	        o.practice_id, e.id, c.email,
	        ` + portalinvite.HerAccessColumns + `
	   FROM invoice_notice_outbox o
	   JOIN invoices i ON i.id = o.invoice_id
	   JOIN contracts ct ON ct.id = i.contract_id
	   JOIN engagements e ON e.id = ct.engagement_id
	   JOIN clients c ON c.id = e.client_id
	   ` + portalinvite.HerAccessJoin + `
	  ` + outbox.ClaimNextAliasO

func scanRow(rows *sql.Rows) (outbox.RowMeta, pendingRow, error) {
	var p pendingRow
	meta, err := outbox.ScanMeta(rows, &p.id, &p.kind, &p.invoiceID, &p.isSchedule, &p.openIDs, &p.isSet, &p.practiceID, &p.engagementID, &p.email, &p.state, &p.expiresAt, &p.delivery)
	if err != nil {
		// coverage:ignore reason: DB scan failure, not exercised by unit tests
		return meta, p, fmt.Errorf("invoicenotice: scan outbox row: %w", err)
	}
	return meta, p, nil
}

// compose rechecks the row at send time. A new-invoice mail for an Invoice no
// longer open (paid by hand, voided, written off since) has nothing left to
// say and is skipped; a schedule's is skipped once none of its Invoices is
// open. A reminder is skipped too while a bank payment is on its way, or once
// it is turned off. A receipt is sent whatever became of the Invoice, since
// the money moved. A Client with no way into the portal, or no address on
// file, is dead-lettered: nothing about waiting fixes it. The
// address it goes to is written on the row before the send, so the row says
// whom it reached; a retry overwrites it.
func compose(mailer outbox.Mailer) func(context.Context, *sql.Tx, pendingRow, time.Time) (string, string, string, error) {
	return func(ctx context.Context, tx *sql.Tx, p pendingRow, now time.Time) (string, string, string, error) {
		access := portalinvite.Derive(p.state, p.expiresAt, p.delivery, now)
		if p.kind != PaymentReceived && p.openIDs == "" {
			return "", "", "", outbox.ErrAlreadyDone
		}
		if access == nil || access.State != portalinvite.StateAccepted {
			return "", "", "", &outbox.DeadLetterError{Reason: "client has no way into the portal"}
		}
		if !p.email.Valid || p.email.String == "" {
			return "", "", "", &outbox.DeadLetterError{Reason: "client has no email on file"}
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE invoice_notice_outbox SET sent_to_address = $2 WHERE id = $1`, p.id, p.email.String,
		); err != nil {
			// coverage:ignore reason: DB update failure, not exercised by unit tests
			return "", "", "", fmt.Errorf("invoicenotice: record address: %w", err)
		}
		link := mailer.AppBaseURL + "/portal/engagements/" + p.engagementID + "/invoices"
		if !p.isSchedule {
			link += "/" + p.invoiceID
		}
		subject, text := message(p.kind, strings.Contains(p.openIDs, ","), link)
		return p.email.String, subject, text, nil
	}
}

// jscpd:ignore-end

// recordSent writes the Engagement's Activity entry for a mail that went out:
// DoulaCloud sent it, and the diff says which one. A new-invoice mail gets an
// entry for each Invoice it announced, so each one's history says when the
// Client was told, and so does a reminder set with an Invoice. One sent by hand
// gets none: the Staff member asking for it is already the entry,
// activity.ActionInvoiceReminded.
func recordSent(ctx context.Context, tx *sql.Tx, p pendingRow, _ time.Time) error {
	if p.kind == Reminder && !p.isSet {
		return nil
	}
	diff, err := json.Marshal(map[string]string{"notice": string(p.kind)})
	if err != nil {
		// coverage:ignore reason: a map of plain strings always marshals
		return fmt.Errorf("invoicenotice: marshal diff: %w", err)
	}
	invoiceIDs := []string{p.invoiceID}
	if p.kind != PaymentReceived {
		invoiceIDs = strings.Split(p.openIDs, ",")
	}
	for _, invoiceID := range invoiceIDs {
		if err := activity.RecordOnEngagement(ctx, tx, p.practiceID, p.engagementID, activity.SystemActor(), activity.ActionInvoiceNoticeSent, diff, activity.ScopedTo(p.practiceID), activity.About(activity.DiffKeyInvoiceID, invoiceID)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("invoicenotice: record activity: %w", err)
		}
	}
	return nil
}
