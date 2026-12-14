// Package superbillnotice is the Practice Notification (ADR-0009) a Client
// gets when a Superbill is issued for her (#3395): that something new is in
// her portal. One outbox, superbill_notice_outbox; the mail is content-free
// (no name, no Practice, no Engagement detail, and nothing about what is new)
// and carries one link. A Client with no Portal Account is never queued.
package superbillnotice

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/portalinvite"
)

const table = "superbill_notice_outbox"

// Queue writes a pending row for superbillID in tx, the transaction that
// issued it, so the mail survives exactly when the issue does. triggeredBy is
// the Staff member who issued. A Client who cannot yet sign in has no
// Portal Account to find the news in, so nothing is queued; Staff hand her
// the PDF. A second Queue while one is pending writes nothing.
func Queue(ctx context.Context, tx *sql.Tx, practiceID, engagementID, superbillID, triggeredBy string) error {
	now := clock.Now(ctx)
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO superbill_notice_outbox (practice_id, superbill_id, kind, triggered_by_staff_id, next_attempt_at, created_at)
		 SELECT $1, $2, 'issued', $4, $5, $5
		  WHERE EXISTS (SELECT 1 FROM client_portal_users pu JOIN engagements e ON e.client_id = pu.client_id
		                 WHERE e.id = $3 AND pu.state = 'accepted')
		 ON CONFLICT (kind, superbill_id) WHERE status = 'pending' DO NOTHING`,
		practiceID, superbillID, engagementID, triggeredBy, now,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("superbillnotice: queue: %w", err)
	}
	return nil
}

// Worker sends due superbill_notice_outbox rows through outbox.MailWorker.
type Worker = outbox.MailWorker[pendingRow]

// NewWorker builds the Superbill-notice worker around mailer.
func NewWorker(mailer outbox.Mailer) Worker {
	return Worker{
		Mailer:     mailer,
		Table:      table,
		ClaimQuery: claimQuery,
		Scan:       scanRow,
		Compose:    compose(mailer),
	}
}

type pendingRow struct {
	id           string
	status       string
	engagementID string
	email        sql.NullString
	state        sql.NullString
	expiresAt    sql.NullTime
	delivery     sql.NullString
}

// The claim reads the Superbill, her Engagement and her access through the
// worker door (00202 for superbills, 00182 for engagements, 00032 for clients
// and client_portal_users), joined by the same projection the Engagement
// page's readout uses.
const claimQuery = `SELECT o.id, o.attempt_count, o.id, sb.status::text, e.id, c.email,
	        ` + portalinvite.HerAccessColumns + `
	   FROM superbill_notice_outbox o
	   JOIN superbills sb ON sb.id = o.superbill_id
	   JOIN engagements e ON e.id = sb.engagement_id
	   JOIN clients c ON c.id = e.client_id
	   ` + portalinvite.HerAccessJoin + `
	  ` + outbox.ClaimNextAliasO

func scanRow(rows *sql.Rows) (outbox.RowMeta, pendingRow, error) {
	var p pendingRow
	meta, err := outbox.ScanMeta(rows, &p.id, &p.status, &p.engagementID, &p.email, &p.state, &p.expiresAt, &p.delivery)
	if err != nil {
		// coverage:ignore reason: DB scan failure, not exercised by unit tests
		return meta, p, fmt.Errorf("superbillnotice: scan outbox row: %w", err)
	}
	return meta, p, nil
}

// compose rechecks the row at send time. A Superbill no longer issued
// (voided), or a Client who can no longer sign in, has nothing left to say
// and is skipped. A Client with no address on file is dead-lettered: nothing
// about waiting fixes it. The address it goes to is written on the row before
// the send, so the row says whom it reached; a retry overwrites it.
func compose(mailer outbox.Mailer) func(context.Context, *sql.Tx, pendingRow, time.Time) (string, string, string, error) {
	return func(ctx context.Context, tx *sql.Tx, p pendingRow, now time.Time) (string, string, string, error) {
		access := portalinvite.Derive(p.state, p.expiresAt, p.delivery, now)
		if p.status != "issued" || access == nil || access.State != portalinvite.StateAccepted {
			return "", "", "", outbox.ErrAlreadyDone
		}
		if !p.email.Valid || p.email.String == "" {
			return "", "", "", &outbox.DeadLetterError{Reason: "client has no email on file"}
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE superbill_notice_outbox SET sent_to_address = $2 WHERE id = $1`, p.id, p.email.String,
		); err != nil {
			// coverage:ignore reason: DB update failure, not exercised by unit tests
			return "", "", "", fmt.Errorf("superbillnotice: record address: %w", err)
		}
		link := mailer.AppBaseURL + "/portal/engagements/" + p.engagementID + "/invoices"
		return p.email.String, subject, body(link), nil
	}
}
