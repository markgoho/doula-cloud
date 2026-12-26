package client

import (
	"context"
	"database/sql"
	"doula-cloud/api/internal/apierr"
	"fmt"
)

// DoulaCountsResponse is how many Clients each Doula holds the care of, for the
// Clients list's Doula filter. Counts only, keyed by Staff id: no Client name
// or id leaves here. A Doula with no Client is absent from Doulas, so an absent key reads as zero.
type DoulaCountsResponse struct {
	// Mine is the reader's own count.
	Mine int `json:"mine"`
	// Doulas is the count for each Staff member who holds at least one. An
	// ambient contractor is told only about herself.
	Doulas map[string]int `json:"doulas"`
}

// doulaCountsQuery counts, per Staff member, the Clients whose care that person
// is on, or was on when it ended: the rule ?doula= applies to everyone
// (doulaExpr), less the merged records the list never shows. An ambient
// contractor's reach ends with the care. DISTINCT because one Client can hold two such Engagements.
// $2 narrows to one Staff member, or is NULL for all of them.
//
//nolint:gosec // built from this file's own constants; every value rides args
var doulaCountsQuery = `SELECT da.staff_id, count(DISTINCT c.id)
	  FROM clients c
	  JOIN engagements de ON de.client_id = c.id
	  JOIN engagement_attachments da ON da.engagement_id = de.id
	 WHERE c.practice_id = $1 AND c.standing IN ('live', 'erased')
	   AND ((de.status <> 'completed' AND da.state = 'granted') OR ($2::uuid IS NULL AND ` + finishedExpr("da") + `))
	   AND ($2::uuid IS NULL OR da.staff_id = $2::uuid)
	 GROUP BY da.staff_id`

// mineCountQuery is the reader's own count: the Clients doulaCountsQuery
// counts for her, and the Clients she has a Request waiting for (#3157),
// the two kinds "Mine" lists. Counted apart from the per-Doula map because
// a waiting Request names no Doula the "Doula" filter could match.
var mineCountQuery = `SELECT count(DISTINCT id) FROM (
	SELECT c.id FROM clients c
	  JOIN engagements de ON de.client_id = c.id
	  JOIN engagement_attachments da ON da.engagement_id = de.id
	 WHERE c.practice_id = $1 AND c.standing IN ('live', 'erased')
	   AND ((de.status <> 'completed' AND da.state = 'granted') OR (NOT $3 AND ` + finishedExpr("da") + `)) AND da.staff_id = $2
	UNION ALL
	SELECT c.id FROM clients c
	  JOIN engagement_requests wr ON wr.client_id = c.id
	 WHERE c.practice_id = $1 AND c.standing IN ('live', 'erased')
	   AND wr.state = 'pending' AND wr.requested_by = $2
) own`

// DoulaCountsHandler serves DoulaCountsResponse. Any Staff member, as the
// list is: an ambient contractor is narrowed inside, to her own count, since
// she does not see another Doula's list. Must be mounted behind
// staffauth.Middleware.
func DoulaCountsHandler() apierr.Endpoint[DoulaCountsResponse] {
	return countHandler(countDoulaClients)
}

func countDoulaClients(ctx context.Context, tx *sql.Tx, practiceID, staffID string, onlyHers bool) (DoulaCountsResponse, error) {
	var only any
	if onlyHers {
		only = staffID
	}
	rows, err := tx.QueryContext(ctx, doulaCountsQuery, practiceID, only)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return DoulaCountsResponse{}, fmt.Errorf("client: count doula clients: %w", err)
	}
	defer func() { _ = rows.Close() }()
	resp := DoulaCountsResponse{Doulas: map[string]int{}}
	for rows.Next() {
		var id string
		var n int
		if err := rows.Scan(&id, &n); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return DoulaCountsResponse{}, fmt.Errorf("client: scan doula clients: %w", err)
		}
		resp.Doulas[id] = n
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return DoulaCountsResponse{}, fmt.Errorf("client: read doula clients: %w", err)
	}
	if err := tx.QueryRowContext(ctx, mineCountQuery, practiceID, staffID, onlyHers).Scan(&resp.Mine); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return DoulaCountsResponse{}, fmt.Errorf("client: count own clients: %w", err)
	}
	return resp, nil
}
