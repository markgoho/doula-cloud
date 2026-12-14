// Package invoicenotice is the Practice Notification (ADR-0009) a Client gets
// from DoulaCloud about an Invoice (#3427, spec #3417): that she has a new
// invoice, when one is raised in either billing mode, and that her card
// payment arrived. One outbox, invoice_notice_outbox, with one kind per
// message; the mail is content-free (no Client name, no amount, no Practice
// name) and carries one link. A Client with no Portal Account is never
// queued. Each send is recorded on the Engagement's Activity.
package invoicenotice

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/portalinvite"
)

const table = "invoice_notice_outbox"

// Kind is which message a row sends.
type Kind string

// The two messages.
const (
	Raised          Kind = "raised"
	PaymentReceived Kind = "payment_received"
)

// QueueRaised writes a pending "you have a new invoice" row for invoiceID in
// tx, the transaction that raised it, so the mail survives exactly when the
// Invoice does. staffID is the Staff member who raised it.
func QueueRaised(ctx context.Context, tx *sql.Tx, practiceID, invoiceID, staffID string) error {
	return queue(ctx, tx, practiceID, invoiceID, Raised, sql.NullString{}, sql.NullString{String: staffID, Valid: staffID != ""})
}

// QueuePaymentReceived writes a pending "your payment was received" row for
// paymentID, a card Payment on invoiceID, in the transaction that recorded it.
func QueuePaymentReceived(ctx context.Context, tx *sql.Tx, practiceID, invoiceID, paymentID string) error {
	return queue(ctx, tx, practiceID, invoiceID, PaymentReceived, sql.NullString{String: paymentID, Valid: true}, sql.NullString{})
}

// queue writes nothing for a Client who cannot yet sign in: she has no Portal
// Account to find the Invoice in. A second queue while one of the same kind is
// pending for the Invoice writes nothing.
func queue(ctx context.Context, tx *sql.Tx, practiceID, invoiceID string, kind Kind, paymentID, staffID sql.NullString) error {
	now := clock.Now(ctx)
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO invoice_notice_outbox (practice_id, invoice_id, payment_id, kind, triggered_by_staff_id, next_attempt_at, created_at)
		 SELECT $1, $2, $3::uuid, $4::invoice_notice_kind, $5::uuid, $6, $6
		  WHERE EXISTS (SELECT 1 FROM invoices i
		                  JOIN contracts ct ON ct.id = i.contract_id
		                  JOIN engagements e ON e.id = ct.engagement_id
		                  JOIN client_portal_users pu ON pu.client_id = e.client_id
		                 WHERE i.id = $2 AND pu.state = 'accepted')
		 ON CONFLICT (kind, invoice_id) WHERE status = 'pending' DO NOTHING`,
		practiceID, invoiceID, paymentID, string(kind), staffID, now,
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
	status       string
	practiceID   string
	engagementID string
	email        sql.NullString
	state        sql.NullString
	expiresAt    sql.NullTime
	delivery     sql.NullString
}

// jscpd:ignore-start -- the claim's access join and compose's send-time guard are superbillnotice's, over this package's own table and row

// The claim reads the Invoice through the worker door 00208 opened, her
// Contract and Engagement through 00182's, and the Client and her access
// through 00032's, joined by the same projection the Engagement page's
// readout uses.
const claimQuery = `SELECT o.id, o.attempt_count, o.id, o.kind::text, i.id, i.status::text, o.practice_id, e.id, c.email,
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
	meta, err := outbox.ScanMeta(rows, &p.id, &p.kind, &p.invoiceID, &p.status, &p.practiceID, &p.engagementID, &p.email, &p.state, &p.expiresAt, &p.delivery)
	if err != nil {
		// coverage:ignore reason: DB scan failure, not exercised by unit tests
		return meta, p, fmt.Errorf("invoicenotice: scan outbox row: %w", err)
	}
	return meta, p, nil
}

// compose rechecks the row at send time. A new-invoice mail for an Invoice no
// longer open (paid by hand, voided, written off since), or to a Client who
// can no longer sign in, has nothing left to say and is skipped. A receipt is
// sent whatever became of the Invoice, since the money moved. A Client with
// no address on file is dead-lettered: nothing about waiting fixes it. The
// address it goes to is written on the row before the send, so the row says
// whom it reached; a retry overwrites it.
func compose(mailer outbox.Mailer) func(context.Context, *sql.Tx, pendingRow, time.Time) (string, string, string, error) {
	return func(ctx context.Context, tx *sql.Tx, p pendingRow, now time.Time) (string, string, string, error) {
		access := portalinvite.Derive(p.state, p.expiresAt, p.delivery, now)
		if access == nil || access.State != portalinvite.StateAccepted || (p.kind == Raised && p.status != "open") {
			return "", "", "", outbox.ErrAlreadyDone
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
		link := mailer.AppBaseURL + "/portal/engagements/" + p.engagementID + "/invoices/" + p.invoiceID
		subject, text := message(p.kind, link)
		return p.email.String, subject, text, nil
	}
}

// jscpd:ignore-end

// recordSent writes the Engagement's Activity entry for a mail that went out:
// DoulaCloud sent it, and the diff says which one.
func recordSent(ctx context.Context, tx *sql.Tx, p pendingRow, _ time.Time) error {
	diff, err := json.Marshal(map[string]string{"notice": string(p.kind)})
	if err != nil {
		// coverage:ignore reason: a map of plain strings always marshals
		return fmt.Errorf("invoicenotice: marshal diff: %w", err)
	}
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID:  p.practiceID,
		SubjectKind: activity.SubjectEngagement,
		SubjectID:   p.engagementID,
		Action:      string(activity.ActionInvoiceNoticeSent),
		Diff:        diff,
		Actor:       activity.SystemActor(),
	}, activity.ScopedTo(p.practiceID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("invoicenotice: record activity: %w", err)
	}
	return nil
}
