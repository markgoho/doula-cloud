package suggestion

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/templatefield"
)

// Question is a suggested question of a plan, as the plan's own template
// holds one.
type Question struct {
	ID      string             `json:"id"`
	Type    templatefield.Type `json:"type"`
	Label   string             `json:"label"`
	Options []string           `json:"options,omitempty"`
}

// Waiting is one suggestion waiting for a person. Terms is set for the
// Contract terms and Questions for a plan.
type Waiting struct {
	ID          string     `json:"id"`
	Target      Target     `json:"target"`
	Assistant   string     `json:"assistant"`
	SuggestedBy string     `json:"suggestedBy"`
	SuggestedAt time.Time  `json:"suggestedAt"`
	Terms       string     `json:"terms,omitempty"`
	Questions   []Question `json:"questions,omitempty"`
}

// ListResponse is every suggestion waiting at the Practice.
type ListResponse struct {
	Items []Waiting `json:"items"`
}

// Mount registers the reads and the discard. Saving one is the PUT of the
// wording it changes, by whoever may make that PUT.
func Mount(g *staffauth.GatedRouter, ir *idempotency.Router) {
	g.Get("/api/practices/{practiceId}/suggestions", staffauth.OwnerAndAdmin, listHandler())
	ir.ExemptGated("DELETE /api/practices/{practiceId}/suggestions/{target}/{suggestionId}",
		"deletes one row; a retry finds it gone and says so",
		false, staffauth.OwnerAndAdmin, discardHandler())
}

// MayChange is the roles that may save, and so suggest or discard, wording
// for target. It is the same rule as the PUT of that wording.
func MayChange(target Target) []string {
	if target == ContractTerms {
		return staffauth.OwnerOnly
	}
	return staffauth.OwnerAndAdmin
}

func listHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		items, err := list(r.Context(), c.Tx, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, ListResponse{Items: items})
	})
}

func list(ctx context.Context, tx *sql.Tx, practiceID string) ([]Waiting, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT g.id, g.target, g.assistant, COALESCE(s.name, $2), g.suggested_at, g.wording
		   FROM assistant_suggestions g LEFT JOIN staff s ON s.id = g.staff_id
		  WHERE g.practice_id = $1 ORDER BY g.suggested_at DESC, g.id`, practiceID, activity.DepartedStaffName)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("suggestion: list: %w", err)
	}
	defer func() { _ = rows.Close() }()
	items := []Waiting{}
	for rows.Next() {
		var item Waiting
		var wording jsontext.Value
		if err := rows.Scan(&item.ID, &item.Target, &item.Assistant, &item.SuggestedBy, &item.SuggestedAt, &wording); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return nil, fmt.Errorf("suggestion: scan: %w", err)
		}
		into := any(&item.Questions)
		if item.Target == ContractTerms {
			into = &item.Terms
		}
		if err := json.Unmarshal(wording, into); err != nil {
			// coverage:ignore reason: Leave marshaled this wording from the same types
			return nil, fmt.Errorf("suggestion: read wording: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("suggestion: list: %w", err)
	}
	return items, nil
}

func discardHandler() apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		target := Target(c.ID("target"))
		if !staffauth.HoldsAny(c.Reader, MayChange(target)) {
			apierr.WriteError(w, "Only an Owner can discard wording for the Contract terms", http.StatusForbidden)
			return
		}
		assistant, found, err := remove(r.Context(), c.Tx, c.PracticeID, c.ID("suggestionId"), target)
		if !answered(w, found, err) {
			return
		}
		if err := record(r.Context(), c.Tx, c.PracticeID, c.StaffID, activity.ActionAssistantSuggestionDiscarded, assistant, target); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}, staffauth.PathValue("target", isTarget, func(string) string { return "Unknown target" }),
		staffauth.PathID("suggestion", "suggestionId"))
}

func isTarget(v string) bool {
	switch Target(v) {
	case ContractTerms, CarePlan, BirthPlan:
		return true
	}
	return false
}
