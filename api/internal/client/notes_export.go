package client

import (
	"context"
	"database/sql"
	"fmt"

	"doula-cloud/api/internal/sealedread"
)

// ExportedNote is one Staff-only note as the Practice export writes it, its
// times as Postgres writes them in every other file of the archive.
type ExportedNote struct {
	ID, ClientID, AuthorID, Body, CreatedAt, ChangedAt string
}

// ExportNotesQuery is what ExportNotes reads, exported so the Practice
// export's guard can see which columns it takes.
const ExportNotesQuery = `SELECT id::text, client_id::text, author_staff_id::text, created_at::text, coalesce(changed_at::text, ''),
	        sealed_under_client_id::text, body
	   FROM client_notes WHERE practice_id = $1
	  ORDER BY created_at, id`

// ExportNotes opens every note of the Practice. It reads what RLS shows the
// caller, which is every note for an Owner (client_notes_reach).
func ExportNotes(ctx context.Context, tx *sql.Tx, practiceID string) ([]ExportedNote, error) {
	rows, err := tx.QueryContext(ctx, ExportNotesQuery, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: export notes: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var notes []ExportedNote
	var sealed []sealedBody
	for rows.Next() {
		var n ExportedNote
		var s sealedBody
		if err := rows.Scan(&n.ID, &n.ClientID, &n.AuthorID, &n.CreatedAt, &n.ChangedAt, &s.under, &s.envelope); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan exported note: %w", err)
		}
		s.clientID = n.ClientID
		notes = append(notes, n)
		sealed = append(sealed, s)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate exported notes: %w", err)
	}
	_ = rows.Close()

	bodies, err := openNoteBodies(ctx, tx, sealedread.Archive, sealed)
	if err != nil {
		return nil, err
	}
	for i := range notes {
		notes[i].Body = bodies[i]
	}
	return notes, nil
}
