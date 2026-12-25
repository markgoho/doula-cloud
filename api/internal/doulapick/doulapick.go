// Package doulapick is the family's side of the Doula the family picks
// (ADR-0008's 2026-12-23 amendment, #4289): what the portal shows a Client of
// the Doulas Staff chose to show, the pick itself, and the one email that
// there is somebody to pick. A pick books nobody; offer.BookHandler does.
package doulapick

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/doulacolor"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffnotice"
)

// Choice is one Doula the Client can pick or has picked: a name and a
// picture. It never says what the Doula is paid, what they agreed to, or why
// they are not available.
type Choice struct {
	ID          string           `json:"id"`
	Name        string           `json:"name"`
	Picture     string           `json:"picture,omitempty"`
	Color       doulacolor.Color `json:"color,omitempty"`
	IsPicked    bool             `json:"isPicked"`
	IsAvailable bool             `json:"isAvailable"`

	staffID string
}

// Pick is "Pick your doula" in the portal.
type Pick struct {
	Doulas []Choice `json:"doulas"`

	familyPickID string
}

// PictureHolder is the Doula in p whose picture is version, or empty.
func (p Pick) PictureHolder(version string) string {
	for _, d := range p.Doulas {
		if d.Picture == version {
			return d.staffID
		}
	}
	return ""
}

func (p Pick) canPick() bool {
	for _, d := range p.Doulas {
		if d.IsAvailable {
			return true
		}
	}
	return false
}

// ForClient is the pick engagementID's Client is being asked for, and one with
// no Doula in it when there is none. The Offers it reads carry the fee, and no policy opens
// them to a Client, so it reads two columns of them in the Practice's scope
// and hands the scope back. Never called for a Support Person.
func ForClient(ctx context.Context, tx *sql.Tx, engagementID string) (Pick, error) {
	if _, err := widen(ctx, tx, engagementID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Pick{}, err
	}
	pick, err := read(ctx, tx, engagementID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Pick{}, err
	}
	if _, err := tx.ExecContext(ctx, `SELECT set_config('app.current_practice_id', '', true)`); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Pick{}, fmt.Errorf("doulapick: clear scope: %w", err)
	}
	return pick, nil
}

func widen(ctx context.Context, tx *sql.Tx, engagementID string) (practiceID string, err error) {
	if err := tx.QueryRowContext(ctx,
		`SELECT practice_id, set_config('app.current_practice_id', practice_id::text, true) FROM engagements WHERE id = $1`, engagementID,
	).Scan(&practiceID, new(string)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", fmt.Errorf("doulapick: scope to practice: %w", err)
	}
	return practiceID, nil
}

// read is the latest set of Offers whose work goes to the Doula the family
// picks, while there is something to ask: its day has not passed, nobody in
// it is booked, no Offer to the first yes has replaced it, the care has not
// ended, and the pregnancy has not ended in a loss (ADR-0015). A Doula who
// was picked and can no longer do it, or is no longer shown, stays as not
// available; anybody else who drops out is gone.
func read(ctx context.Context, tx *sql.Tx, engagementID string) (Pick, error) {
	now := clock.Now(ctx)
	var pick Pick
	var birthOutcome *string
	err := tx.QueryRowContext(ctx,
		`SELECT fp.id, e.birth_outcome::text
		   FROM family_picks fp JOIN engagements e ON e.id = fp.engagement_id
		  WHERE fp.id = (SELECT l.id FROM family_picks l WHERE l.engagement_id = $1 ORDER BY l.opened_at DESC, l.id DESC LIMIT 1)
		    AND fp.runs_out_at > $2 AND e.status <> 'completed'
		    AND NOT EXISTS (SELECT 1 FROM engagement_offers o WHERE o.family_pick_id = fp.id AND o.state = 'accepted')
		    AND NOT EXISTS (SELECT 1 FROM engagement_offers o WHERE o.engagement_id = e.id AND o.family_pick_id IS NULL
		                       AND o.offered_at > fp.opened_at)`,
		engagementID, now,
	).Scan(&pick.familyPickID, &birthOutcome)
	if errors.Is(err, sql.ErrNoRows) {
		return Pick{}, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Pick{}, fmt.Errorf("doulapick: read set: %w", err)
	}
	if !engagement.HasLivingOrExpectedBaby(birthOutcome) {
		return Pick{}, nil
	}

	rows, err := tx.QueryContext(ctx,
		`SELECT * FROM (
		    SELECT o.id::text, s.id::text AS staff_id, s.name, COALESCE(s.picture_version::text, ''), doula_color_on_engagement(s.id, o.engagement_id) AS color,
		           fp.picked_offer_id IS NOT DISTINCT FROM o.id AS is_picked,
		           o.shown_at IS NOT NULL AND s.deleted_at IS NULL
		             AND offer_state_at(o.state, o.expires_at, $2) = 'available' AS is_available,
		           offer_state_at(o.state, o.expires_at, $2) = 'offered' AS is_asked
		      FROM engagement_offers o
		      JOIN family_picks fp ON fp.id = o.family_pick_id
		      JOIN staff s ON s.id = o.staff_id
		     WHERE fp.id = $1) c
		  WHERE is_available OR (is_picked AND NOT is_asked)
		  ORDER BY lower(name), staff_id`, pick.familyPickID, now)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Pick{}, fmt.Errorf("doulapick: read doulas: %w", err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var d Choice
		if err := rows.Scan(&d.ID, &d.staffID, &d.Name, &d.Picture, &d.Color, &d.IsPicked, &d.IsAvailable, new(bool)); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return Pick{}, fmt.Errorf("doulapick: scan doula: %w", err)
		}
		pick.Doulas = append(pick.Doulas, d)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB row iteration failure, not exercised by unit tests
		return Pick{}, fmt.Errorf("doulapick: iterate doulas: %w", err)
	}
	return pick, nil
}

// Request is the Doula a Client picks, by the id the portal gave.
type Request struct {
	ID string `json:"id"`
}

// What a Client is told when a pick cannot be made. Neither says why.
const (
	MsgNotAvailable  = "This doula is not available."
	MsgNothingToPick = "There is nobody to pick right now."
)

// PickHandler keeps the Client's pick, and changes it, until somebody is
// booked. It holds the Engagement, so that a pick and a Doula dropping out or
// being booked are one after the other: the pick is refused if it is second.
func PickHandler() apierr.Endpoint[apierr.NoBody] {
	return clientauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c clientauth.Call) {
		ctx, tx := r.Context(), c.Tx
		var req Request
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if !clientstanding.ActPickDoula.RequireForEngagement(w, r, tx, c.EngagementID) {
			return
		}
		practiceID, err := widen(ctx, tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := tx.QueryRowContext(ctx, `SELECT id FROM engagements WHERE id = $1 FOR UPDATE`, c.EngagementID).Scan(new(string)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		pick, err := read(ctx, tx, c.EngagementID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if !pick.canPick() {
			apierr.Write(w, http.StatusConflict, apierr.CodeFailedPrecondition, MsgNothingToPick, nil)
			return
		}
		for _, d := range pick.Doulas {
			if d.ID != req.ID || !d.IsAvailable {
				continue
			}
			if !d.IsPicked {
				if err := keep(ctx, tx, practiceID, c, pick.familyPickID, d); err != nil {
					// coverage:ignore reason: DB query failure, not exercised by unit tests
					internalError(w)
					return
				}
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		apierr.Write(w, http.StatusConflict, apierr.CodeConflict, MsgNotAvailable, nil)
	})
}

func keep(ctx context.Context, tx *sql.Tx, practiceID string, c clientauth.Call, familyPickID string, d Choice) error {
	if _, err := tx.ExecContext(ctx,
		`UPDATE family_picks SET picked_offer_id = $2, picked_at = $3 WHERE id = $1`, familyPickID, d.ID, clock.Now(ctx),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("doulapick: keep pick: %w", err)
	}
	diff, err := json.Marshal(map[string]string{activity.DiffKeyAttachedStaffID: d.staffID})
	if err != nil {
		// coverage:ignore reason: a map of strings always marshals
		return fmt.Errorf("doulapick: marshal pick: %w", err)
	}
	if err := activity.RecordOnEngagement(ctx, tx, practiceID, c.EngagementID, activity.ClientActor(c.ClientID), activity.ActionDoulaPicked, diff,
		activity.About(activity.DiffKeyOfferID, d.ID)); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("doulapick: record pick: %w", err)
	}
	if err := staffnotice.QueueFamilyPick(ctx, tx, practiceID, familyPickID, ""); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("doulapick: tell the Practice: %w", err)
	}
	return nil
}

func internalError(w http.ResponseWriter) {
	// coverage:ignore reason: every caller is a DB failure, not exercised by unit tests
	apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
}

// Mount registers the pick. It is behind clientauth.Middleware, which
// refuses a Support Person (ADR-0083); the read is portal.DetailHandler's.
func Mount(ir *idempotency.Router, db *sql.DB) {
	ir.PortalExempt("PUT /api/portal/engagements/{engagementId}/doula-pick",
		"sets one value; a repeat finds it already picked and writes nothing",
		PickHandler().Through(clientauth.Middleware(db)))
}
