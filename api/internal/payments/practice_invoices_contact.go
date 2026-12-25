package payments

import (
	"context"
	"database/sql"
	"fmt"
)

// setClientContacts gives each row its Client's phone number and email
// address, for the whole page in one read. Its caller has checked that the
// reader is an Owner or an Admin.
func setClientContacts(ctx context.Context, tx *sql.Tx, practiceID string, items []PracticeInvoiceView) error {
	clients := make([]string, len(items))
	for i := range items {
		clients[i] = items[i].ClientID
	}
	rows, err := tx.QueryContext(ctx,
		`SELECT id, COALESCE(phone, ''), COALESCE(email, '') FROM clients WHERE practice_id = $1 AND id = ANY($2::uuid[])`,
		practiceID, clients)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("payments: read client contacts: %w", err)
	}
	defer func() { _ = rows.Close() }()

	type contact struct{ phone, email string }
	held := map[string]contact{}
	for rows.Next() {
		var id string
		var c contact
		if err := rows.Scan(&id, &c.phone, &c.email); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return fmt.Errorf("payments: scan client contact: %w", err)
		}
		held[id] = c
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return fmt.Errorf("payments: iterate client contacts: %w", err)
	}
	for i := range items {
		c := held[items[i].ClientID]
		items[i].ClientPhone, items[i].ClientEmail = c.phone, c.email
	}
	return nil
}
