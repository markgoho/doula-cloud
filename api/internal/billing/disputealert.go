package billing

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"doula-cloud/api/internal/ianazone"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/practicetimezone"
)

const disputeAlertSubject = "DoulaCloud: a Credit purchase is disputed"

const disputeAlertClaimQuery = `SELECT id, attempt_count, id
	 FROM dispute_alert_outbox
	 WHERE ` + outbox.ClaimDue + `
	 ORDER BY next_attempt_at
	 LIMIT $1
	 FOR UPDATE SKIP LOCKED`

// operatorZone is the zone the operator reads a date in, ops's own.
var operatorZone, _ = ianazone.Parse("America/New_York")

// NewDisputeAlertWorker sends due dispute_alert_outbox rows: the email to
// each Platform operator when a Practice disputes a Credit purchase. opsURL
// is ops's origin.
func NewDisputeAlertWorker(mailer outbox.Mailer, opsURL string) outbox.MailWorker[string] {
	return outbox.MailWorker[string]{
		Mailer:     mailer,
		Table:      "dispute_alert_outbox",
		ClaimQuery: disputeAlertClaimQuery,
		Scan: func(rows *sql.Rows) (outbox.RowMeta, string, error) {
			var id string
			meta, err := outbox.ScanMeta(rows, &id)
			return meta, id, wrapOutboxErr(err)
		},
		Compose: func(ctx context.Context, tx *sql.Tx, id string, _ time.Time) (string, string, string, error) {
			var to, practice string
			var cents int64
			var openedAt time.Time
			err := tx.QueryRowContext(ctx,
				`SELECT operator_email, practice_name, amount_cents, opened_at FROM dispute_alert($1)`, id,
			).Scan(&to, &practice, &cents, &openedAt)
			if errors.Is(err, sql.ErrNoRows) {
				return "", "", "", &outbox.SkippedError{Reason: outbox.SkipNoRecipients}
			}
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return "", "", "", fmt.Errorf("billing: read dispute alert: %w", err)
			}
			return to, disputeAlertSubject, disputeAlertText(practice, cents, practicetimezone.DayOf(openedAt, operatorZone).Time(), opsURL+"/disputes"), nil
		},
	}
}

func disputeAlertText(practice string, cents int64, openedAt time.Time, link string) string {
	return "Practice: " + practice + "\n" +
		fmt.Sprintf("Amount: $%d.%02d\n", cents/100, cents%100) +
		"Opened: " + openedAt.Format("January 2, 2006") + "\n\n" +
		"Open disputes:\n" + link + "\n\n" +
		"Answer the dispute in the Stripe Dashboard.\n"
}
