package export

import (
	"archive/zip"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"net/http"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/objectstore"
)

// Where the archive keeps the documents that live in the object store, each
// named by the id of the row whose CSV column names it.
const (
	signedContractDirectory = "signed-contracts/"
	messageFileDirectory    = "message-files/"
	enrollmentFormDirectory = "payer-enrollment-forms/"
)

const clientNotErased = `cl.standing NOT IN ('erased', 'merged_then_erased')`

// The archive's name for the document of a contracts c, contract_added_hours
// a, messages m or payer_enrollment_tasks t row, NULL when the archive holds
// none. The first three need the row's Client as cl.
const (
	contractFileName   = `CASE WHEN c.signed_pdf_object_path IS NOT NULL AND ` + clientNotErased + ` THEN '` + signedContractDirectory + `' || c.id::text || '.pdf' END`
	addedHoursFileName = `CASE WHEN a.signed_pdf_object_path IS NOT NULL AND ` + clientNotErased + ` THEN '` + signedContractDirectory + `' || a.id::text || '.pdf' END`
	// Every accepted attachment type's subtype is also its file extension.
	messageFileName    = `CASE WHEN m.attachment_object_path IS NOT NULL AND ` + clientNotErased + ` THEN '` + messageFileDirectory + `' || m.id::text || '.' || split_part(m.attachment_content_type, '/', 2) END`
	enrollmentFormName = `CASE WHEN t.signed_copy_path IS NOT NULL THEN '` + enrollmentFormDirectory + `' || t.id::text || '.pdf' END`
)

const storedFilesQuery = `SELECT file, path FROM (
	SELECT ` + contractFileName + ` AS file, c.signed_pdf_object_path AS path
	  FROM contracts c JOIN engagements e ON e.id = c.engagement_id JOIN clients cl ON cl.id = e.client_id
	 WHERE e.practice_id = $1
	UNION ALL
	SELECT ` + addedHoursFileName + `, a.signed_pdf_object_path
	  FROM contract_added_hours a JOIN engagements e ON e.id = a.engagement_id JOIN clients cl ON cl.id = e.client_id
	 WHERE e.practice_id = $1
	UNION ALL
	SELECT ` + messageFileName + `, m.attachment_object_path
	  FROM messages m JOIN engagements e ON e.id = m.engagement_id JOIN clients cl ON cl.id = e.client_id
	 WHERE e.practice_id = $1
	UNION ALL
	SELECT ` + enrollmentFormName + `, t.signed_copy_path
	  FROM payer_enrollment_tasks t
	 WHERE t.practice_id = $1 AND t.responsible_party = 'provider'
	) stored WHERE file IS NOT NULL ORDER BY file`

type storedFile struct{ name, path string }

func storedFiles(ctx context.Context, tx *sql.Tx, practiceID string) ([]storedFile, error) {
	rows, err := tx.QueryContext(ctx, storedFilesQuery, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("query: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var files []storedFile
	for rows.Next() {
		var f storedFile
		if err := rows.Scan(&f.name, &f.path); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("scan: %w", err)
		}
		files = append(files, f)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("rows: %w", err)
	}
	return files, nil
}

// writeStoredFiles copies each document from the store into the archive. They
// go in stored, not deflated: a PDF or a picture is already compressed. One
// deleted since the list was read is skipped.
func writeStoredFiles(r *http.Request, zw *zip.Writer, store objectstore.ObjectStore, files []storedFile) error {
	for _, f := range files {
		obj, err := store.Get(r.Context(), f.path)
		if errors.Is(err, objectstore.ErrNotFound) {
			continue
		}
		if err != nil {
			return fmt.Errorf("get %s: %w", f.name, err)
		}
		fw, err := zw.CreateHeader(&zip.FileHeader{Name: f.name, Method: zip.Store, Modified: clock.Now(r.Context()).UTC()})
		if err != nil {
			_ = obj.Close()
			// coverage:ignore reason: response streaming failure, not exercised by unit tests
			return fmt.Errorf("create %s: %w", f.name, err)
		}
		_, err = io.Copy(fw, obj)
		_ = obj.Close()
		if err != nil {
			// coverage:ignore reason: object store or response streaming failure, not exercised by unit tests
			return fmt.Errorf("copy %s: %w", f.name, err)
		}
	}
	return nil
}
