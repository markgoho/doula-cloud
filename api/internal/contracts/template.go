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
)

// TemplateResponse is the body of both the GET response and the PUT
// request/response: a Practice's Contract Template prose.
type TemplateResponse struct {
	Prose string `json:"prose"`
}

// GetTemplateHandler lets any Staff member at the current Practice read
// its Contract Template. Must be mounted behind staffauth.Middleware.
func GetTemplateHandler() apierr.Endpoint[TemplateResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[TemplateResponse], r *http.Request, c staffauth.Call) {
		prose, ok := requireTemplateProse(w, r, c)
		if !ok {
			return
		}

		w.JSON(http.StatusOK, TemplateResponse{Prose: prose})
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
		var req TemplateResponse
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		req.Prose = strings.TrimSpace(req.Prose)
		if req.Prose == "" {
			apierr.WriteError(w, "prose is required", http.StatusBadRequest)
			return
		}

		if err := saveTemplateProse(r.Context(), c.Tx, c.PracticeID, c.StaffID, req.Prose); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		w.JSON(http.StatusOK, TemplateResponse{Prose: req.Prose})
	})
}

// saveTemplateProse upserts the Practice's terms and, when they differ
// from what was stored, records who changed them.
func saveTemplateProse(ctx context.Context, tx *sql.Tx, practiceID, staffID, prose string) error {
	previous, found, err := fetchProse(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if found && previous == prose {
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

	diff, err := json.Marshal(map[string]string{"before": previous, "after": prose})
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
