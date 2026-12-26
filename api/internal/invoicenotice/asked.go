package invoicenotice

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"doula-cloud/api/internal/reminder"
)

// LockClient holds clientID for the transaction, so two that would each email
// the Client a reminder go one after the other, and the second sees the first
// one's mail through AskedToPaySince.
func LockClient(ctx context.Context, tx *sql.Tx, clientID string) error {
	if _, err := tx.ExecContext(ctx,
		`SELECT pg_advisory_xact_lock(hashtextextended('invoice-remind:' || $1::uuid::text, 0))`, clientID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("invoicenotice: lock client for reminder: %w", err)
	}
	return nil
}

// AskedToPaySince is which of clientIDs have a mail about a new
// Invoice, or a reminder of one, queued or sent at or after since. A mail
// that was dead-lettered or skipped never reached the Client and frees the
// day; a receipt asks for nothing and does not count.
func AskedToPaySince(ctx context.Context, tx *sql.Tx, clientIDs []string, since time.Time) (map[string]reminder.Withheld, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT e.client_id::text, bool_or(o.kind = 'reminder')
		   FROM engagements e
		   JOIN contracts ct ON ct.engagement_id = e.id
		   JOIN invoices i ON i.contract_id = ct.id
		   JOIN invoice_notice_outbox o ON o.invoice_id = i.id
		  WHERE e.client_id = ANY($1::uuid[]) AND o.kind <> 'payment_received' AND o.status IN ('pending', 'sent') AND o.created_at >= $2
		  GROUP BY e.client_id`,
		clientIDs, since)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("invoicenotice: read invoice mail to clients: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := map[string]reminder.Withheld{}
	for rows.Next() {
		var clientID string
		var wasReminded bool
		if err := rows.Scan(&clientID, &wasReminded); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("invoicenotice: scan invoice mail to client: %w", err)
		}
		out[clientID] = reminder.TodayReason(wasReminded)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("invoicenotice: iterate invoice mail to clients: %w", err)
	}
	return out, nil
}
