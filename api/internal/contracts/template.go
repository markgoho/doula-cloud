// Package contracts holds the Staff-side BFF handlers for a Practice's
// Contract Template -- the legal prose, carrying merge-field placeholders
// (client name, price, engagement dates, scope of service), that a later
// ticket fills in per Engagement. All handlers rely on
// staffauth.Middleware having already resolved the caller's Staff/Practice
// ids and opened a request-scoped *sql.Tx with app.current_practice_id
// set, the same way plans does.
package contracts

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/suggestion"
)

// TemplateRequest is a Practice's Contract Template prose, as the PUT takes it.
type TemplateRequest struct {
	Prose string `json:"prose"`
	// SuggestionID is the assistant's suggestion this save is made from
	// (ADR-0086), left out when a person wrote the terms.
	SuggestionID string `json:"suggestionId,omitempty"`
}

// TemplateResponse is the body of the GET and the PUT response. IsStarting
// says the terms are still the ones every Practice is given at signup.
type TemplateResponse struct {
	Prose      string `json:"prose"`
	IsStarting bool   `json:"isStarting"`
}

func templateResponse(prose string) TemplateResponse {
	return TemplateResponse{Prose: prose, IsStarting: prose == staffauth.DefaultContractTemplateProse}
}

// GetTemplateHandler lets any Staff member at the current Practice read
// its Contract Template. Must be mounted behind staffauth.Middleware.
func GetTemplateHandler() apierr.Endpoint[TemplateResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[TemplateResponse], r *http.Request, c staffauth.Call) {
		prose, ok := requireTemplateProse(w, r, c)
		if !ok {
			return
		}

		w.JSON(http.StatusOK, templateResponse(prose))
	})
}

// PutTemplateHandler lets a Practice Owner replace its Contract Template's
// prose. Owner-only is enforced at the mount (contracts.Mount,
// staffauth.OwnerOnly), not here -- #970 moved this handler's own
// reader.Has("owner") check to that declaration, so a forgotten
// declaration fails the binary at startup rather than silently admitting
// every Staff member. Must be mounted through
// idempotency.Router.ExemptGated.
func PutTemplateHandler() apierr.Endpoint[TemplateResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[TemplateResponse], r *http.Request, c staffauth.Call) {
		var req TemplateRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		prose, refusal := CheckTerms(req.Prose)
		if refusal != "" {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, proseField, refusal)
			return
		}
		assistant, ok := suggestion.Take(w, r, c.Tx, c.PracticeID, req.SuggestionID, suggestion.ContractTerms)
		if !ok {
			return
		}

		if err := saveTemplateProse(r.Context(), c.Tx, c.PracticeID, c.StaffID, assistant, prose); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		w.JSON(http.StatusOK, templateResponse(prose))
	})
}

// CheckTerms trims prose and says what stops it from being a Practice's
// terms, or "" when nothing does.
func CheckTerms(prose string) (trimmed, refusal string) {
	trimmed = strings.TrimSpace(prose)
	if trimmed == "" {
		return "", "Write your terms"
	}
	if blank, section, found := firstBlank(trimmed); found {
		refusal = "Fill in " + blank
		if section != "" {
			refusal += " under " + section
		}
	}
	return trimmed, refusal
}

// Terms is the Practice's terms as they stand, empty when it has none.
func Terms(ctx context.Context, tx *sql.Tx, practiceID string) (TemplateResponse, error) {
	prose, _, err := fetchProse(ctx, tx, practiceID)
	return templateResponse(prose), err
}

// proseField is the one field a refusal of the terms names.
const proseField = "prose"

// saveTemplateProse upserts the Practice's terms and, when they differ
// from what was stored, records who changed them, and the assistant they
// came through when there was one.
func saveTemplateProse(ctx context.Context, tx *sql.Tx, practiceID, staffID, assistant, prose string) error {
	previous, found, err := fetchProse(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if found && previous == prose && assistant == "" {
		return nil
	}

	if _, err := tx.ExecContext(ctx,
		`INSERT INTO contract_templates (practice_id, prose) VALUES ($1, $2)
		 ON CONFLICT (practice_id) DO UPDATE SET prose = EXCLUDED.prose`,
		practiceID, prose,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("contracts: save prose: %w", err)
	}

	change := map[string]string{"before": previous, "after": prose}
	if assistant != "" {
		change[activity.DiffKeyAssistant] = assistant
	}
	diff, err := json.Marshal(change)
	if err != nil {
		// coverage:ignore reason: two strings always marshal cleanly, not exercised by unit tests
		return fmt.Errorf("contracts: marshal terms diff: %w", err)
	}
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID:  practiceID,
		SubjectKind: activity.SubjectPractice,
		SubjectID:   practiceID,
		Action:      string(activity.ActionPracticeContractTermsChanged),
		Diff:        diff,
		Actor:       activity.StaffActor(staffID),
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("contracts: record terms change: %w", err)
	}
	return nil
}

// requireTemplateProse reads the Practice's Contract Template prose,
// writing the 404 when it has none and the 500 when the read fails.
func requireTemplateProse(w http.ResponseWriter, r *http.Request, c staffauth.Call) (string, bool) {
	prose, found, err := fetchProse(r.Context(), c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return "", false
	}
	if !found {
		apierr.WriteError(w, "no contract template found for this practice", http.StatusNotFound)
		return "", false
	}
	return prose, true
}

// fetchProse reads the prose stored for practiceID, reporting found=false
// if no row exists (e.g. a Practice created before this feature landed --
// seeding is not backfilled).
func fetchProse(ctx context.Context, tx *sql.Tx, practiceID string) (string, bool, error) {
	var prose string
	err := tx.QueryRowContext(ctx,
		`SELECT prose FROM contract_templates WHERE practice_id = $1`,
		practiceID,
	).Scan(&prose)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, nil
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return "", false, fmt.Errorf("contracts: fetch prose: %w", err)
	}
	return prose, true, nil
}
