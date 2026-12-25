package export

import (
	"archive/zip"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"

	"doula-cloud/api/internal/objectstore"
)

// The directories the archive keeps stored files in. Each file is named by
// the id of the row it belongs to, and that row names it in its own CSV.
const (
	pictureDirectory    = "staff-pictures/"
	contractDirectory   = "signed-contracts/"
	addedHoursDirectory = "signed-added-hours/"
	attachmentDirectory = "message-attachments/"
	signedCopyDirectory = "payer-enrollment-copies/"
)

// clientNotErased admits a file of a Client (clients cl) who is not erased.
// Erasure cannot redact her name inside a signed PDF or a picture she sent,
// so the archive leaves the file out and its CSV cell empty.
const clientNotErased = `cl.standing NOT IN ('erased', 'merged_then_erased')`

// Each of these is a file's name in the archive, or NULL where the row has no
// file to give. The CSV and storedFilesQuery both read it, so the name a row
// carries is the name its file has.
const (
	pictureFile    = `CASE WHEN s.picture_version IS NOT NULL THEN '` + pictureDirectory + `' || s.id || '.jpg' END`
	contractFile   = `CASE WHEN c.signed_pdf_object_path IS NOT NULL AND ` + clientNotErased + ` THEN '` + contractDirectory + `' || c.id || '.pdf' END`
	addedHoursFile = `CASE WHEN h.signed_pdf_object_path IS NOT NULL AND ` + clientNotErased + ` THEN '` + addedHoursDirectory + `' || h.id || '.pdf' END`
	// The sender's own filename is only in message.csv: two Messages may share
	// one, and it is typed text that an unzipping program would read as a path.
	attachmentFile = `CASE WHEN m.attachment_object_path IS NOT NULL AND ` + clientNotErased + ` THEN '` + attachmentDirectory + `' || m.id || '.' ||
		replace(split_part(m.attachment_content_type, '/', 2), 'jpeg', 'jpg') END`
	signedCopyFile = `CASE WHEN t.signed_copy_path IS NOT NULL THEN '` + signedCopyDirectory + `' || t.id || '.pdf' END`
)

const storedFilesQuery = `SELECT name, path FROM (
	SELECT ` + pictureFile + ` AS name, 'staff-pictures/' || s.id || '/' || s.picture_version || '.jpg' AS path
	  FROM practice_memberships pm JOIN staff s ON s.id = pm.staff_id
	 WHERE pm.practice_id = $1
	UNION ALL
	SELECT ` + contractFile + `, c.signed_pdf_object_path
	  FROM contracts c JOIN engagements e ON e.id = c.engagement_id JOIN clients cl ON cl.id = e.client_id
	 WHERE e.practice_id = $1
	UNION ALL
	SELECT ` + addedHoursFile + `, h.signed_pdf_object_path
	  FROM contract_added_hours h JOIN engagements e ON e.id = h.engagement_id JOIN clients cl ON cl.id = e.client_id
	 WHERE e.practice_id = $1
	UNION ALL
	SELECT ` + attachmentFile + `, m.attachment_object_path
	  FROM messages m JOIN engagements e ON e.id = m.engagement_id JOIN clients cl ON cl.id = e.client_id
	 WHERE e.practice_id = $1
	UNION ALL
	SELECT ` + signedCopyFile + `, t.signed_copy_path
	  FROM payer_enrollment_tasks t
	 WHERE t.practice_id = $1 AND t.responsible_party = 'provider'
) files WHERE name IS NOT NULL ORDER BY name`

// storedFile is one object the archive carries: its name there, and the path
// it is stored at.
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
		// coverage:ignore reason: DB read failure, not exercised by unit tests
		return nil, fmt.Errorf("rows: %w", err)
	}
	return files, nil
}

// writeStoredFiles copies each file into the archive, one at a time and never
// whole in memory. A file the store no longer has is passed over.
func writeStoredFiles(ctx context.Context, zw *zip.Writer, store objectstore.ObjectStore, files []storedFile) error {
	for _, f := range files {
		if err := writeStoredFile(ctx, zw, store, f); err != nil {
			return fmt.Errorf("%s: %w", f.name, err)
		}
	}
	return nil
}

func writeStoredFile(ctx context.Context, zw *zip.Writer, store objectstore.ObjectStore, f storedFile) error {
	obj, err := store.Get(ctx, f.path)
	if errors.Is(err, objectstore.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("get: %w", err)
	}
	defer func() { _ = obj.Close() }()
	// Stored, not deflated: a PDF or a picture is compressed already.
	fw, err := zw.CreateHeader(&zip.FileHeader{Name: f.name, Method: zip.Store})
	if err != nil {
		// coverage:ignore reason: response streaming failure, not exercised by unit tests
		return fmt.Errorf("create: %w", err)
	}
	if _, err := io.Copy(fw, obj); err != nil {
		// coverage:ignore reason: object store or response streaming failure, not exercised by unit tests
		return fmt.Errorf("copy: %w", err)
	}
	return nil
}
