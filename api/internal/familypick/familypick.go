// Package familypick is the one place that says a family's pick of a Doula
// needs somebody at the Practice (#4367, ADR-0008's 2026-12-23 amendment).
// The Overview lists it and staffnotice asks it before it mails. It imports
// neither offer nor doulapick, so that both can reach it.
package familypick

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/dbtx"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/personname"
)

// State is why the pick needs somebody.
type State string

// The three states, most pressing first.
const (
	StateDayPassed    State = "day_passed"
	StateNotAvailable State = "not_available"
	StatePicked       State = "picked"
)

// Waiting is one Client whose pick needs an Owner or an Admin.
type Waiting struct {
	EngagementID string              `json:"engagementId"`
	ClientID     string              `json:"clientId"`
	ClientName   string              `json:"clientName"`
	Kind         engagementkind.Kind `json:"kind"`
	// DueDate is a birth still to come, and empty otherwise.
	DueDate string `json:"dueDate,omitempty"`
	State   State  `json:"state"`
	// DoulaName is the Doula the family picked, and empty when the day passed
	// with no pick.
	DoulaName string `json:"doulaName,omitempty"`
	// OfferID is the Offer to book while the pick stands, and empty otherwise.
	OfferID         string `json:"offerId,omitempty"`
	FamilyDecidesBy string `json:"familyDecidesBy"`

	ID       string    `json:"-"`
	OpenedAt time.Time `json:"-"`
}

// SettledSQL is true once the work of the family_picks row fp has gone to
// somebody or is over: an Offer of it accepted, an Offer outside the set live
// in its place, a Doula put on since the family last had their say, or the
// care completed. $1 is the instant.
const SettledSQL = `(EXISTS (SELECT 1 FROM engagement_offers so WHERE so.engagement_id = fp.engagement_id AND so.offered_at >= fp.opened_at
	           AND (so.state = 'accepted'
	             OR (so.family_pick_id IS DISTINCT FROM fp.id AND offer_live_at(so.state, so.expires_at, $1))))
	  OR EXISTS (SELECT 1 FROM engagement_attachments sa WHERE sa.engagement_id = fp.engagement_id AND sa.origin = 'granted'
	           AND sa.attached_at >= GREATEST(fp.opened_at, fp.picked_at))
	  OR EXISTS (SELECT 1 FROM engagements se WHERE se.id = fp.engagement_id AND se.status = 'completed'))`

// waiting is every pick that needs somebody at $1. A loss asks nothing of
// anybody (ADR-0015), and the outcomes admitted are the ones
// engagement.HasLivingOrExpectedBaby answers yes to. A pick carried to a new
// day whose Doula has not said yes again waits on that Doula, so its state is
// NULL.
const waiting = `FROM (
	SELECT fp.id, fp.opened_at, fp.family_decides_by::text AS family_decides_by, e.id AS engagement_id, e.practice_id,
	       e.kind::text AS kind, CASE WHEN e.kind = 'birth' AND e.birth_outcome IS NULL THEN e.due_date::text END AS due_date,
	       c.id AS client_id, c.given_name, c.preferred_name, c.family_name, s.name AS doula_name, fp.picked_offer_id,
	       CASE WHEN fp.runs_out_at <= $1 THEN 'day_passed'
	            WHEN offer_state_at(o.state, o.expires_at, $1) = 'available' THEN 'picked'
	            WHEN offer_state_at(o.state, o.expires_at, $1) <> 'offered' THEN 'not_available' END AS state,
	       COALESCE(o.available_at IS NOT NULL AND o.state IN ('available', 'expired'), false) AS stands,
	       CASE WHEN o.state = 'declined' THEN o.decided_by::text END AS dropped_by
	  FROM family_picks fp
	  JOIN engagements e ON e.id = fp.engagement_id
	  JOIN clients c ON c.id = e.client_id
	  LEFT JOIN engagement_offers o ON o.id = fp.picked_offer_id
	  LEFT JOIN staff s ON s.id = o.staff_id
	 WHERE NOT EXISTS (SELECT 1 FROM family_picks later
	                    WHERE later.engagement_id = fp.engagement_id AND (later.opened_at, later.id) > (fp.opened_at, fp.id))
	   AND c.standing = 'live'
	   AND (e.birth_outcome IS NULL OR e.birth_outcome = 'live_birth')
	   AND NOT ` + SettledSQL + `
) w WHERE state IS NOT NULL`

// List is a page of the Clients at practiceID whose pick needs somebody, the
// one asked longest ago first, in one query. A Client with two such picks is
// here once, for the more pressing.
func List(ctx context.Context, tx *sql.Tx, practiceID string, afterAt *time.Time, afterID *string, limit int) ([]Waiting, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT id, opened_at, family_decides_by, engagement_id, kind, COALESCE(due_date, ''), client_id,
		        given_name, preferred_name, family_name, COALESCE(doula_name, ''), state, CASE WHEN state = 'picked' THEN picked_offer_id::text ELSE '' END
		   FROM (SELECT DISTINCT ON (client_id) * `+waiting+` AND practice_id = $2
		          ORDER BY client_id, array_position(ARRAY['day_passed', 'not_available', 'picked'], state), opened_at, id) one
		  WHERE $3::timestamptz IS NULL OR (opened_at, id) > ($3::timestamptz, $4::uuid)
		  ORDER BY opened_at, id
		  LIMIT $5`, clock.Now(ctx), practiceID, afterAt, afterID, limit)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("familypick: list: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := []Waiting{}
	for rows.Next() {
		var w Waiting
		var given string
		var preferred, family sql.NullString
		if err := rows.Scan(&w.ID, &w.OpenedAt, &w.FamilyDecidesBy, &w.EngagementID, &w.Kind, &w.DueDate, &w.ClientID,
			&given, &preferred, &family, &w.DoulaName, &w.State, &w.OfferID); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("familypick: scan: %w", err)
		}
		w.ClientName = personname.Full(given, preferred.String, family.String)
		items = append(items, w)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("familypick: iterate: %w", err)
	}
	return items, nil
}

// News is what one pick is worth telling an Owner or an Admin of.
type News struct {
	EngagementID string
	// DroppedBy is the Doula who was picked and then said no, and empty while
	// the pick stands.
	DroppedBy string
}

// NewsOf is what there is to tell of familyPickID now. ok is false when it
// needs nobody, and when the picked Offer was taken back by the Practice,
// which knows. A pick made just before the family's day ended is still news.
func NewsOf(ctx context.Context, tx *sql.Tx, familyPickID string, now time.Time) (n News, ok bool, err error) {
	err = tx.QueryRowContext(ctx,
		`SELECT engagement_id, COALESCE(dropped_by, '') `+waiting+` AND id = $2 AND (stands OR dropped_by IS NOT NULL)`, now, familyPickID,
	).Scan(&n.EngagementID, &n.DroppedBy)
	if errors.Is(err, sql.ErrNoRows) {
		return News{}, false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return News{}, false, fmt.Errorf("familypick: read news: %w", err)
	}
	return n, true, nil
}

// PickedOn is the family_picks row whose pick is offerID, or empty.
func PickedOn(ctx context.Context, tx *sql.Tx, offerID string) (string, error) {
	ids, err := dbtx.Strings(ctx, tx, `SELECT id::text FROM family_picks WHERE picked_offer_id = $1`, offerID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("familypick: read pick: %w", err)
	}
	if len(ids) == 0 {
		return "", nil
	}
	return ids[0], nil
}
