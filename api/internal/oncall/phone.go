package oncall

import (
	"context"
	"fmt"

	"doula-cloud/api/internal/staffauth"
)

// phonesInReach returns, of staffIDs, the phone numbers the caller may read at
// the Practice (ADR-0008, the #2933 amendment), by Staff id. An Owner or an
// Admin reads everyone who holds a Membership there. Anyone else reads only a
// colleague who holds a granted Attachment on an Engagement they hold one on
// themselves: an employed Doula's reach over the whole Practice does not give
// a number. A person with no number, one out of reach, and the reader's own
// row are all left out the same way.
func phonesInReach(ctx context.Context, c staffauth.Call, staffIDs []string) (map[string]string, error) {
	phones := map[string]string{}
	if len(staffIDs) == 0 {
		return phones, nil
	}
	rows, err := c.Tx.QueryContext(ctx,
		`SELECT s.id, s.phone
		   FROM staff s
		   JOIN practice_memberships pm ON pm.staff_id = s.id AND pm.practice_id = $1
		  WHERE s.id = ANY($2::uuid[]) AND s.id <> $3 AND s.phone IS NOT NULL
		    AND ($4 OR EXISTS (
		          SELECT 1 FROM engagement_attachments mine
		            JOIN engagement_attachments theirs ON theirs.engagement_id = mine.engagement_id
		            JOIN engagements e ON e.id = mine.engagement_id
		           WHERE e.practice_id = $1
		             AND mine.staff_id = $3 AND mine.state = 'granted'
		             AND theirs.staff_id = s.id AND theirs.state = 'granted'))`,
		c.PracticeID, staffIDs, c.StaffID, c.Reader.IsOwnerOrAdmin(),
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("oncall: read staff phones: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var id, phone string
		if err := rows.Scan(&id, &phone); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("oncall: scan staff phone: %w", err)
		}
		phones[id] = phone
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("oncall: iterate staff phones: %w", err)
	}
	return phones, nil
}

// addTonightPhones puts the number on each Doula holding a birth tonight whose
// number this reader may read.
func addTonightPhones(ctx context.Context, c staffauth.Call, windows []RosterWindow) error {
	var ids []string
	for _, row := range windows {
		if row.Tonight != nil {
			for _, h := range row.Tonight.Holders {
				ids = append(ids, h.StaffID)
			}
		}
	}
	phones, err := phonesInReach(ctx, c, ids)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	for _, row := range windows {
		if row.Tonight != nil {
			for i := range row.Tonight.Holders {
				row.Tonight.Holders[i].Phone = phones[row.Tonight.Holders[i].StaffID]
			}
		}
	}
	return nil
}
