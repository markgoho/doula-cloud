package client

import (
	"context"
	"database/sql"
	"fmt"
)

func eraseNotes(ctx context.Context, tx *sql.Tx, clientID string) (int, error) {
	res, err := tx.ExecContext(ctx, `DELETE FROM client_notes WHERE client_id = $1`, clientID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, fmt.Errorf("client: erase notes: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		// coverage:ignore reason: lib/pq always reports RowsAffected, not exercised by unit tests
		return 0, fmt.Errorf("client: count erased notes: %w", err)
	}
	return int(n), nil
}
