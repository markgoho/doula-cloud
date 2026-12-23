package export

import (
	"archive/zip"
	"database/sql"
	"fmt"
	"net/http"
)

// claimFileDirectory is where a payer's returned files sit in the archive, as
// received, each named by the id claim_file.csv gives it.
const claimFileDirectory = "claim-files/"

// claimFileIsExported admits a returned file (claim_files f) that is still
// held as received. One that names an erased Client is admitted only while an
// open hold keeps it for the Practice (ADR-0031, #3907).
const claimFileIsExported = `f.raw IS NOT NULL AND NOT EXISTS (
	SELECT 1 FROM claim_versions v
	  JOIN claims c ON c.id = v.claim_id
	  JOIN engagements e ON e.id = c.engagement_id
	  JOIN clients cl ON cl.id = e.client_id
	 WHERE v.patient_control_number = ANY (claim_file_control_numbers(f.contents)) AND cl.standing IN ('erased', 'merged_then_erased')
	   AND NOT EXISTS (SELECT 1 FROM client_erasure_holds h WHERE h.client_id = cl.id AND h.finished_at IS NULL))`

const claimFilesQuery = `SELECT f.id::text, f.raw FROM claim_files f WHERE f.practice_id = $1 AND ` + claimFileIsExported + ` ORDER BY f.received_at, f.id`

func writeClaimFiles(r *http.Request, tx *sql.Tx, zw *zip.Writer, practiceID string) error {
	rows, err := tx.QueryContext(r.Context(), claimFilesQuery, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("query: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id string
		var raw sql.RawBytes
		if err := rows.Scan(&id, &raw); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return fmt.Errorf("scan: %w", err)
		}
		fw, err := zw.Create(claimFileDirectory + id + ".json")
		if err != nil {
			// coverage:ignore reason: response streaming failure, not exercised by unit tests
			return fmt.Errorf("create: %w", err)
		}
		if _, err := fw.Write(raw); err != nil {
			// coverage:ignore reason: response streaming failure, not exercised by unit tests
			return fmt.Errorf("write: %w", err)
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return fmt.Errorf("rows: %w", err)
	}
	return nil
}
