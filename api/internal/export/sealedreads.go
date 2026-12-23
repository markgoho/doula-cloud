package export

import (
	"context"
	"database/sql"
	"fmt"
	"strings"

	"doula-cloud/api/internal/sealedread"
)

// sealedInArchiveQuery is each Client whose sealed values the archive's files
// carry, with the fields. client.ExportNotes records the notes itself.
const sealedInArchiveQuery = `SELECT client_id::text, string_agg(DISTINCT field, ',') FROM (
	SELECT e.client_id, f.field
	  FROM payer_periods p
	  JOIN engagements e ON e.id = p.engagement_id
	  JOIN clients cl ON cl.id = e.client_id AND cl.standing NOT IN ('erased', 'merged_then_erased')
	 CROSS JOIN LATERAL (VALUES ('member_id', p.member_id IS NOT NULL), ('sex', p.sex IS NOT NULL)) f(field, held)
	 WHERE p.practice_id = $1 AND f.held
	UNION ALL
	SELECT e.client_id, 'payer_spelling'
	  FROM eligibility_checks k
	  JOIN engagements e ON e.id = k.engagement_id
	  JOIN clients cl ON cl.id = e.client_id AND cl.standing NOT IN ('erased', 'merged_then_erased')
	 WHERE k.practice_id = $1 AND k.reported_last_name IS NOT NULL
	UNION ALL
	SELECT h.client_id, unnest(ARRAY['name', 'date_of_birth', 'address', 'member_id', 'sex', 'payer_spelling'])
	  FROM client_erasure_holds h
	 WHERE h.practice_id = $1 AND h.finished_at IS NULL
	UNION ALL
	SELECT e.client_id, 'claim_file'
	  FROM claim_files f
	  JOIN claim_versions v ON v.practice_id = f.practice_id AND v.patient_control_number = ANY (claim_file_control_numbers(f.contents))
	  JOIN claims c ON c.id = v.claim_id
	  JOIN engagements e ON e.id = c.engagement_id
	 WHERE f.practice_id = $1 AND ` + claimFileIsExported + `) sealed
 GROUP BY client_id`

// recordSealedReads records that the Owner took each Client's sealed values
// away in the archive: the practice_data_exported entry names the files, not
// whose values they hold (#3995).
func recordSealedReads(ctx context.Context, tx *sql.Tx, practiceID string) error {
	rows, err := tx.QueryContext(ctx, sealedInArchiveQuery, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("export: sealed values: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var reads []sealedread.Read
	for rows.Next() {
		var clientID, fields string
		if err := rows.Scan(&clientID, &fields); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return fmt.Errorf("export: sealed values: %w", err)
		}
		read := sealedread.Read{ClientID: clientID, Source: sealedread.Archive}
		for name := range strings.SplitSeq(fields, ",") {
			read.Fields = append(read.Fields, sealedread.Field(name))
		}
		reads = append(reads, read)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return fmt.Errorf("export: sealed values: %w", err)
	}
	_ = rows.Close()
	if err := sealedread.Record(ctx, tx, reads...); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("export: %w", err)
	}
	return nil
}
