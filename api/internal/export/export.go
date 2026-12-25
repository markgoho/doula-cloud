package export

import (
	"archive/zip"
	"context"
	"database/sql"
	"doula-cloud/api/internal/practicetimezone"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/csvsafe"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/pgerr"
	"doula-cloud/api/internal/staffauth"
)

// pictureDirectory is where a Member's picture sits in the archive, one
// JPEG per Member named by staff id, which staff.csv's picture_file column
// names.
const pictureDirectory = "staff-pictures/"

// exportScope is the plaintext diff the one Activity row this act writes
// carries -- what the export covered, mirroring erasureScope's own
// reasoning (client/erase.go): the row's own created_at already answers
// "when", so the diff only needs to answer "what".
type exportScope struct {
	Entities []string `json:"entities"`
}

// Handler writes a ZIP of one UTF-8 CSV per entity() row back to the
// calling Owner. Mounted with staffauth.OwnerOnly, the one place the role
// is enforced.
//
// staffauth.Middleware holds the archive until its transaction has
// committed, so the Owner never receives a file whose Activity row did not
// land (#3456). The documents in the object store are streamed in after that,
// one at a time, since together they can be larger than the memory there is.
//
// The Activity row is written first, in the same transaction as every
// read that follows. A DB failure partway through (any entity's own
// query) leaves that transaction aborted, so staffauth.Middleware's own
// tx.Commit() reports sql.ErrTxCommitRollback, the audit row never lands,
// and the Owner gets a 500 instead of the half-written archive.
//
// Must be mounted behind staffauth.Middleware.
func Handler(store objectstore.ObjectStore) apierr.Endpoint[apierr.Blob] {
	return apierr.Bind[apierr.Blob](staffauth.Handler(func(w http.ResponseWriter, r *http.Request, c staffauth.Call) {
		tx, practiceID, staffID := c.Tx, c.PracticeID, c.StaffID

		var practiceName string
		if err := tx.QueryRowContext(r.Context(),
			`SELECT name FROM practices WHERE id = $1`, practiceID,
		).Scan(&practiceName); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		// A 500 still commits, so the day is read before anything is written.
		day, err := practicetimezone.Today(r.Context(), tx, practiceID)
		if err != nil {
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		entities := entities()
		opened := map[string][][]string{}
		for _, e := range entities {
			if e.read == nil {
				continue
			}
			rows, err := e.read(r.Context(), tx, practiceID)
			if err != nil {
				log.Printf("export: %s: %v", e.file, pgerr.Loggable(err))
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
			opened[e.file] = rows
		}
		names := make([]string, len(entities))
		for i, e := range entities {
			names[i] = e.file
		}
		diff, _ := json.Marshal(exportScope{Entities: names})
		if err := activity.Record(r.Context(), tx, activity.Entry{
			PracticeID:  practiceID,
			SubjectKind: activity.SubjectPractice,
			SubjectID:   practiceID,
			Action:      actionPracticeDataExported,
			Diff:        diff,
			Actor:       activity.StaffActor(staffID),
		}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		if err := recordSealedReads(r.Context(), tx, practiceID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			log.Printf("export: %v", pgerr.Loggable(err))
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		now := clock.Now(r.Context()).UTC()
		filename := fmt.Sprintf("%s export %s.zip", practiceName, day)
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", filename))

		zw := zip.NewWriter(w)
		if err := writeReadme(r.Context(), tx, zw, practiceName, staffID, now, entities); err != nil {
			// coverage:ignore reason: DB query failure or response streaming failure, not exercised by unit tests
			log.Printf("export: readme: %v", pgerr.Loggable(err))
			return
		}
		for _, e := range entities {
			write := func() error { return writeEntity(r, tx, zw, practiceID, e) }
			if e.read != nil {
				write = func() error { return writeRows(zw, e, opened[e.file]) }
			}
			if err := write(); err != nil {
				// The archive is already partway written, so there is no
				// refusal left to send. Logging and stopping leaves the
				// client an honestly truncated archive rather than one that
				// silently claims to be whole.
				//
				// coverage:ignore reason: DB query failure or response streaming failure, not exercised by unit tests
				log.Printf("export: %s: %v", e.file, pgerr.Loggable(err))
				return
			}
		}
		if err := writePictures(r, tx, zw, practiceID, store); err != nil {
			// coverage:ignore reason: DB query, object store or response streaming failure, not exercised by unit tests
			log.Printf("export: pictures: %v", pgerr.Loggable(err))
			return
		}
		if err := writeClaimFiles(r, tx, zw, practiceID); err != nil {
			// coverage:ignore reason: DB query or response streaming failure, not exercised by unit tests
			log.Printf("export: claim files: %v", pgerr.Loggable(err))
			return
		}
		stored, err := storedFiles(r.Context(), tx, practiceID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			log.Printf("export: stored files: %v", pgerr.Loggable(err))
			return
		}
		authn.AfterRelease(w, func() {
			if err := writeStoredFiles(r, zw, store, stored); err != nil {
				log.Printf("export: stored files: %v", err)
				// The 200 is sent, so cutting the connection is what tells the
				// browser that the download failed.
				panic(http.ErrAbortHandler)
			}
			if err := zw.Close(); err != nil {
				// coverage:ignore reason: response streaming failure, not exercised by unit tests
				log.Printf("export: close: %v", err)
			}
		})
	}))
}

// writeEntity writes one entity's rows as a CSV file inside zw. e.query
// must select exactly len(e.header) columns, each already cast to text
// (::text, array_to_string(...), or a jsonb column, which is already
// valid text) -- so this function never needs to know what any column
// means, only how many there are. A NULL column reads back as an empty
// cell, the same rule every reader of this archive can rely on for
// every one of entities()'s 20-odd queries at once.
func writeEntity(r *http.Request, tx *sql.Tx, zw *zip.Writer, practiceID string, e entity) error {
	fw, err := zw.Create(e.file)
	if err != nil {
		// coverage:ignore reason: response streaming failure, not exercised by unit tests
		return fmt.Errorf("create %s: %w", e.file, err)
	}
	cw := csvsafe.NewWriter(fw)
	if err := cw.Write(e.header); err != nil {
		// coverage:ignore reason: response streaming failure, not exercised by unit tests
		return fmt.Errorf("write header: %w", err)
	}

	rows, err := tx.QueryContext(r.Context(), e.query, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("query: %w", err)
	}
	defer func() { _ = rows.Close() }()

	n := len(e.header)
	raw := make([]sql.NullString, n)
	dest := make([]any, n)
	for i := range raw {
		dest[i] = &raw[i]
	}
	record := make([]string, n)
	for rows.Next() {
		if err := rows.Scan(dest...); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("scan: %w", err)
		}
		for i := range raw {
			record[i] = raw[i].String
		}
		if err := cw.Write(record); err != nil {
			// coverage:ignore reason: response streaming failure, not exercised by unit tests
			return fmt.Errorf("write row: %w", err)
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("rows: %w", err)
	}

	cw.Flush()
	if err := cw.Error(); err != nil {
		// coverage:ignore reason: response streaming failure, not exercised by unit tests
		return fmt.Errorf("flush csv: %w", err)
	}
	return nil
}

func writeRows(zw *zip.Writer, e entity, records [][]string) error {
	fw, err := zw.Create(e.file)
	if err != nil {
		// coverage:ignore reason: response streaming failure, not exercised by unit tests
		return fmt.Errorf("create %s: %w", e.file, err)
	}
	cw := csvsafe.NewWriter(fw)
	for _, record := range append([][]string{e.header}, records...) {
		if err := cw.Write(record); err != nil {
			// coverage:ignore reason: response streaming failure, not exercised by unit tests
			return fmt.Errorf("write row: %w", err)
		}
	}
	cw.Flush()
	if err := cw.Error(); err != nil {
		// coverage:ignore reason: response streaming failure, not exercised by unit tests
		return fmt.Errorf("flush csv: %w", err)
	}
	return nil
}

// writePictures adds each Member's picture to the archive as the file
// staff.csv's picture_file names. A person's picture is theirs and follows
// them to every Practice, and a Practice that exports its Staff list gets
// what it draws beside each name.
func writePictures(r *http.Request, tx *sql.Tx, zw *zip.Writer, practiceID string, store objectstore.ObjectStore) error {
	pictures, err := memberPictures(r.Context(), tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}

	for _, p := range pictures {
		obj, err := store.Get(r.Context(), staffauth.PictureObjectPath(p.staffID, p.version))
		if errors.Is(err, objectstore.ErrNotFound) {
			continue
		}
		if err != nil {
			// coverage:ignore reason: object store failure, not exercised by unit tests
			return fmt.Errorf("get %s: %w", p.staffID, err)
		}
		fw, err := zw.Create(pictureDirectory + p.staffID + ".jpg")
		if err != nil {
			_ = obj.Close()
			// coverage:ignore reason: response streaming failure, not exercised by unit tests
			return fmt.Errorf("create picture: %w", err)
		}
		_, copyErr := io.Copy(fw, obj)
		_ = obj.Close()
		if copyErr != nil {
			// coverage:ignore reason: response streaming failure, not exercised by unit tests
			return fmt.Errorf("copy picture: %w", copyErr)
		}
	}
	return nil
}

const memberPicturesQuery = `SELECT s.id::text, s.picture_version::text
	  FROM practice_memberships pm
	  JOIN staff s ON s.id = pm.staff_id
	 WHERE pm.practice_id = $1 AND s.picture_version IS NOT NULL
	 ORDER BY pm.created_at`

type memberPicture struct{ staffID, version string }

func memberPictures(ctx context.Context, tx *sql.Tx, practiceID string) ([]memberPicture, error) {
	rows, err := tx.QueryContext(ctx, memberPicturesQuery, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("query: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var pictures []memberPicture
	for rows.Next() {
		var p memberPicture
		if err := rows.Scan(&p.staffID, &p.version); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("scan: %w", err)
		}
		pictures = append(pictures, p)
	}
	// coverage:ignore reason: DB read failure, not exercised by unit tests
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("rows: %w", err)
	}
	return pictures, nil
}
