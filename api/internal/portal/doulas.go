package portal

import (
	"context"
	"database/sql"
	"fmt"

	"doula-cloud/api/internal/doulacolor"
)

// Doula is one person on the Client's care: a name, and the version of a
// picture where there is one. It carries nothing the Client is never told:
// no staff id, no day the Attachment opened and no on-call day, any of which
// would say who is primary (GLOSSARY.md's Narrowing entry).
type Doula struct {
	Name string `json:"name"`
	// Picture is read the way Visit.DoulaPicture is, at
	// /api/portal/engagements/{engagementId}/doula-pictures/{version}.
	Picture string `json:"picture,omitempty"`
	// Color is the one the Practice picked, empty for automatic (#4589).
	Color doulacolor.Color `json:"color,omitempty"`
}

type attachedDoula struct {
	Doula
	staffID string
}

// attachedDoulas reads every Doula with an open, granted Attachment on
// engagementID, by name. The order is the alphabet's on purpose: the order
// they were put on the Engagement usually has the primary first.
//
// engagement_attachments answers only to app.current_practice_id, which a
// Client transaction never sets, so it is set for this one read and cleared
// at once, as payments.clientPracticeViewOf does.
func attachedDoulas(ctx context.Context, tx *sql.Tx, engagementID string) ([]attachedDoula, error) {
	if _, err := tx.ExecContext(ctx,
		`SELECT set_config('app.current_practice_id', practice_id::text, true) FROM engagements WHERE id = $1`, engagementID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("portal: scope doulas read: %w", err)
	}
	doulas, err := scanAttachedDoulas(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', '', true)`); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("portal: clear doulas scope: %w", err)
	}
	return doulas, nil
}

func scanAttachedDoulas(ctx context.Context, tx *sql.Tx, engagementID string) ([]attachedDoula, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT s.id::text, s.name, coalesce(s.picture_version::text, ''), doula_color_on_engagement(s.id, ea.engagement_id)
		   FROM engagement_attachments ea
		   JOIN staff s ON s.id = ea.staff_id
		  WHERE ea.engagement_id = $1 AND ea.state = 'granted' AND s.deleted_at IS NULL
		  ORDER BY lower(s.name), s.id`, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("portal: read doulas: %w", err)
	}
	defer func() { _ = rows.Close() }()

	doulas := []attachedDoula{}
	for rows.Next() {
		var d attachedDoula
		if err := rows.Scan(&d.staffID, &d.Name, &d.Picture, &d.Color); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("portal: scan doula: %w", err)
		}
		doulas = append(doulas, d)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("portal: iterate doulas: %w", err)
	}
	return doulas, nil
}

// readablePictureHolder is the staff id whose picture the Client may read at
// version: a Doula her Visits name (portalpicture's rule), or one on her care
// today. It is sql.ErrNoRows when it is neither.
func readablePictureHolder(ctx context.Context, tx *sql.Tx, engagementID, version string) (string, error) {
	doulas, err := attachedDoulas(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", err
	}
	for _, d := range doulas {
		if d.Picture == version {
			return d.staffID, nil
		}
	}
	return visitPictureHolder(ctx, tx, engagementID, version)
}
