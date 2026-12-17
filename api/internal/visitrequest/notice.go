package visitrequest

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/portalinvite"
)

const table = "visit_request_notice_outbox"

// The mail is content-free (ADR-0009, ADR-0011): no Client name, no day or
// time, no Practice name. It speaks to her in her own register with "you".
// The link is the only variable.
const (
	subjectAdded = "A visit was added for you"
	lineAdded    = "A visit was added for you."
)

func message(link string) (subject, text string) {
	return subjectAdded, "Hello,\n\n" +
		lineAdded + "\n\n" +
		link + "\n\n" +
		"If you weren't expecting this, you can safely ignore this email.\n"
}

// Worker sends due visit_request_notice_outbox rows through outbox.MailWorker.
type Worker = outbox.MailWorker[pendingRow]

// NewWorker builds the Visit Request notice worker around mailer.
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
	engagementID string
	email        sql.NullString
	state        sql.NullString
	expiresAt    sql.NullTime
	delivery     sql.NullString
}

// jscpd:ignore-start -- the claim's access join and compose's send-time guard are invoicenotice's, over this package's own table and row

// The claim reads the request through the worker door 00271 opened, her
// Engagement through 00182's, and the Client and her access through 00032's.
const claimQuery = `SELECT o.id, o.attempt_count, o.id, vr.engagement_id, c.email,
	        ` + portalinvite.HerAccessColumns + `
	   FROM visit_request_notice_outbox o
	   JOIN visit_requests vr ON vr.id = o.request_id
	   JOIN engagements e ON e.id = vr.engagement_id
	   JOIN clients c ON c.id = e.client_id
	   ` + portalinvite.HerAccessJoin + `
	  ` + outbox.ClaimNextAliasO

func scanRow(rows *sql.Rows) (outbox.RowMeta, pendingRow, error) {
	var p pendingRow
	meta, err := outbox.ScanMeta(rows, &p.id, &p.engagementID, &p.email, &p.state, &p.expiresAt, &p.delivery)
	if err != nil {
		// coverage:ignore reason: DB scan failure, not exercised by unit tests
		return meta, p, fmt.Errorf("visitrequest: scan outbox row: %w", err)
	}
	return meta, p, nil
}

// compose has nothing to recheck: the Visit was added in the transaction
// that queued this row, and a Visit once added is not taken back by this
// package. A Client with no way into the portal, or no address on file, is
// dead-lettered: nothing about waiting fixes it. The address it goes to is
// written on the row before the send, so the row says whom it reached.
func compose(mailer outbox.Mailer) func(context.Context, *sql.Tx, pendingRow, time.Time) (string, string, string, error) {
	return func(ctx context.Context, tx *sql.Tx, p pendingRow, now time.Time) (string, string, string, error) {
		access := portalinvite.Derive(p.state, p.expiresAt, p.delivery, now)
		if access == nil || access.State != portalinvite.StateAccepted {
			return "", "", "", &outbox.DeadLetterError{Reason: "client has no way into the portal"}
		}
		if !p.email.Valid || p.email.String == "" {
			return "", "", "", &outbox.DeadLetterError{Reason: "client has no email on file"}
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE visit_request_notice_outbox SET sent_to_address = $2 WHERE id = $1`, p.id, p.email.String,
		); err != nil {
			// coverage:ignore reason: DB update failure, not exercised by unit tests
			return "", "", "", fmt.Errorf("visitrequest: record address: %w", err)
		}
		link := mailer.AppBaseURL + "/portal/engagements/" + p.engagementID
		subject, text := message(link)
		return p.email.String, subject, text, nil
	}
}

// jscpd:ignore-end
