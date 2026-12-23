package doulapick

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/portalinvite"
)

const table = "doula_pick_notice_outbox"

// The mail is content-free (ADR-0009, ADR-0011): no Client, no Doula, no
// Practice and nothing of the care. The link is the only variable.
const subject = "You can pick your doula"

func text(link string) string {
	return "Hello,\n\n" +
		subject + ".\n\n" +
		link + "\n\n" +
		"If you weren't expecting this, you can safely ignore this email.\n"
}

// Worker sends due doula_pick_notice_outbox rows through outbox.MailWorker.
type Worker = outbox.MailWorker[pendingRow]

// NewWorker builds the worker around mailer.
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

// jscpd:ignore-start -- the claim's access join and compose's send-time guard are visitrequest's, over this package's own table and row
const claimQuery = `SELECT o.id, o.attempt_count, o.id, e.id, c.email,
	        ` + portalinvite.HerAccessColumns + `
	   FROM doula_pick_notice_outbox o
	   JOIN family_picks fp ON fp.id = o.family_pick_id
	   JOIN engagements e ON e.id = fp.engagement_id
	   JOIN clients c ON c.id = e.client_id
	   ` + portalinvite.HerAccessJoin + `
	  ` + outbox.ClaimNextAliasO

func scanRow(rows *sql.Rows) (outbox.RowMeta, pendingRow, error) {
	var p pendingRow
	meta, err := outbox.ScanMeta(rows, &p.id, &p.engagementID, &p.email, &p.state, &p.expiresAt, &p.delivery)
	if err != nil {
		// coverage:ignore reason: DB scan failure, not exercised by unit tests
		return meta, p, fmt.Errorf("doulapick: scan outbox row: %w", err)
	}
	return meta, p, nil
}

// compose rechecks at send time that the portal still has somebody to pick: a
// loss recorded, a Doula booked or the last one dropping out since mails
// nobody. A Client with no way into the portal, or no address on file, is
// dead-lettered: nothing about waiting fixes it.
func compose(mailer outbox.Mailer) func(context.Context, *sql.Tx, pendingRow, time.Time) (string, string, string, error) {
	return func(ctx context.Context, tx *sql.Tx, p pendingRow, now time.Time) (string, string, string, error) {
		pick, err := read(ctx, tx, p.engagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return "", "", "", err
		}
		if !pick.canPick() {
			return "", "", "", outbox.ErrAlreadyDone
		}
		access := portalinvite.Derive(p.state, p.expiresAt, p.delivery, now)
		if access == nil || access.State != portalinvite.StateAccepted {
			return "", "", "", &outbox.DeadLetterError{Reason: "client has no way into the portal"}
		}
		if !p.email.Valid || p.email.String == "" {
			return "", "", "", &outbox.DeadLetterError{Reason: "client has no email on file"}
		}
		if _, err := tx.ExecContext(ctx,
			`UPDATE doula_pick_notice_outbox SET sent_to_address = $2 WHERE id = $1`, p.id, p.email.String,
		); err != nil {
			// coverage:ignore reason: DB update failure, not exercised by unit tests
			return "", "", "", fmt.Errorf("doulapick: record address: %w", err)
		}
		return p.email.String, subject, text(mailer.AppBaseURL + "/portal/engagements/" + p.engagementID), nil
	}
}

// jscpd:ignore-end
