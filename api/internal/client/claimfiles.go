package client

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

// eraseClaimFiles empties every returned claim file, as received, that names a
// Claim of the Client's (#3491). With keepHeld, a file naming a submitted
// Claim of the Client's stays under the hold. A file that also names other
// Clients is emptied for all of them: what the payer answered about each stays
// in contents and in claim_payments.
func eraseClaimFiles(ctx context.Context, tx *sql.Tx, clientID string, now time.Time, keepHeld bool) (int, error) {
	query := `UPDATE claim_files f SET raw = NULL, raw_erased_at = $2
		 WHERE f.raw IS NOT NULL
		   AND claim_file_control_numbers(f.contents) && ARRAY(
		       SELECT n.patient_control_number FROM claim_versions n
		         JOIN claims nc ON nc.id = n.claim_id
		         JOIN engagements ne ON ne.id = nc.engagement_id
		        WHERE ne.client_id = $1)`
	if keepHeld {
		query += ` AND NOT claim_file_control_numbers(f.contents) && ARRAY(
		       SELECT n.patient_control_number FROM claim_versions n WHERE n.claim_id IN (SELECT c.id` + submittedClaimLines + `))`
	}
	return countErased(tx.ExecContext(ctx, query, clientID, now))
}

// EraseArrivedClaimFile empties a file a payer returned after a Client it
// names was erased with nothing held, or whose hold is finished. It reports
// whether the file has been emptied.
func EraseArrivedClaimFile(ctx context.Context, tx *sql.Tx, fileID string, now time.Time) (bool, error) {
	if _, err := tx.ExecContext(ctx,
		`UPDATE claim_files f SET raw = NULL, raw_erased_at = $2
		  WHERE f.id = $1 AND f.raw IS NOT NULL AND EXISTS (
		        SELECT 1 FROM claim_versions v
		          JOIN claims c ON c.id = v.claim_id
		          JOIN engagements e ON e.id = c.engagement_id
		          JOIN clients cl ON cl.id = e.client_id
		         WHERE v.patient_control_number = ANY (claim_file_control_numbers(f.contents))
		           AND cl.standing IN ('erased', 'merged_then_erased')
		           AND NOT EXISTS (SELECT 1 FROM client_erasure_holds h WHERE h.client_id = cl.id AND h.finished_at IS NULL))`,
		fileID, now); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("client: erase arrived claim file: %w", err)
	}
	var erased bool
	if err := tx.QueryRowContext(ctx, `SELECT raw_erased_at IS NOT NULL FROM claim_files WHERE id = $1`, fileID).Scan(&erased); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return false, fmt.Errorf("client: read arrived claim file: %w", err)
	}
	return erased, nil
}

// EraseClaimFilesOfPractice empties every returned claim file of a Practice
// whose Deletion is being finalized, held or not.
func EraseClaimFilesOfPractice(ctx context.Context, tx *sql.Tx, practiceID string, now time.Time) (int, error) {
	return countErased(tx.ExecContext(ctx,
		`UPDATE claim_files SET raw = NULL, raw_erased_at = $2 WHERE practice_id = $1 AND raw IS NOT NULL`, practiceID, now))
}

func countErased(res sql.Result, err error) (int, error) {
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return 0, fmt.Errorf("client: erase claim files: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		// coverage:ignore reason: pgx always reports a row count for an UPDATE, not exercised by unit tests
		return 0, fmt.Errorf("client: count erased claim files: %w", err)
	}
	return int(n), nil
}
