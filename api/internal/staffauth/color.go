package staffauth

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"slices"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/doulacolor"
)

// ColorReference is one Member's chosen color as the Practice session
// carries it.
type ColorReference struct {
	StaffID string           `json:"staffId"`
	Color   doulacolor.Color `json:"color"`
}

// ColorRequest is the color a Doula has after the call; empty puts it back
// to automatic.
type ColorRequest struct {
	Color doulacolor.Color `json:"color"`
}

// ColorResponse confirms it.
type ColorResponse struct {
	StaffID string           `json:"staffId"`
	Color   doulacolor.Color `json:"color,omitempty"`
}

// UpdateColorHandler sets a Doula's color at this Practice, or puts it back
// to automatic (#4589). Two Doulas may share one. Unlike the other changes to
// a Membership, an Admin may make it to an Owner's: it moves nobody's reach,
// so requireRosterAuthority has nothing to keep. Owner and Admin is declared
// at the mount.
func UpdateColorHandler() apierr.Endpoint[ColorResponse] {
	return HandlerOf(func(w apierr.Reply[ColorResponse], r *http.Request, c Call) {
		staffID := c.ID("staffId")
		var req ColorRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		if req.Color != "" && !req.Color.IsKnown() {
			apierr.Write(w, http.StatusBadRequest, apierr.CodeInvalidArgument, "unknown color",
				map[string]string{"color": MsgColorNeeded})
			return
		}

		var roles string
		var previous doulacolor.Color
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT array_to_string(roles, ','), COALESCE(color::text, '')
			   FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2 FOR UPDATE`,
			c.PracticeID, staffID,
		).Scan(&roles, &previous)
		if errors.Is(err, sql.ErrNoRows) {
			apierr.WriteError(w, "no membership found for that staff member at this practice", http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		if !slices.Contains(splitRoles(roles), roleDoula) {
			apierr.WriteError(w, "Only a Doula has a color.", http.StatusConflict)
			return
		}

		if previous != req.Color {
			if err := saveColor(r.Context(), c, staffID, previous, req.Color); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		w.JSON(http.StatusOK, ColorResponse{StaffID: staffID, Color: req.Color})
	}, PathID("staff", "staffId"))
}

func saveColor(ctx context.Context, c Call, staffID string, from, to doulacolor.Color) error {
	if _, err := c.Tx.ExecContext(ctx,
		`UPDATE practice_memberships SET color = NULLIF($1, '')::doula_color WHERE practice_id = $2 AND staff_id = $3`,
		string(to), c.PracticeID, staffID,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: save color: %w", err)
	}
	diff, err := json.Marshal(membershipDiff{Color: fromTo{From: string(from), To: string(to)}})
	if err != nil {
		// coverage:ignore reason: a struct of plain strings always marshals cleanly, not exercised by unit tests
		return fmt.Errorf("staffauth: marshal color diff: %w", err)
	}
	if err := activity.Record(ctx, c.Tx, activity.Entry{
		PracticeID:  c.PracticeID,
		SubjectKind: activity.SubjectMembership,
		SubjectID:   staffID,
		Action:      string(activity.ActionColorChanged),
		Diff:        diff,
		Actor:       activity.StaffActor(c.StaffID),
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: record color: %w", err)
	}
	return nil
}

func practiceColors(ctx context.Context, tx *sql.Tx, practiceID string) ([]ColorReference, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT staff_id::text, color::text FROM practice_memberships
		  WHERE practice_id = $1 AND color IS NOT NULL ORDER BY created_at, staff_id`, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("staffauth: list colors: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var refs []ColorReference
	for rows.Next() {
		var ref ColorReference
		if err := rows.Scan(&ref.StaffID, &ref.Color); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("staffauth: scan color: %w", err)
		}
		refs = append(refs, ref)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("staffauth: iterate colors: %w", err)
	}
	return refs, nil
}
