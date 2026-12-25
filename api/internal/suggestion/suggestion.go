// Package suggestion holds the wording a connected AI assistant proposed for
// a Practice, until a person saves it or discards it (#4636, ADR-0086).
package suggestion

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"

	"github.com/google/uuid"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clock"
)

// Target is what a suggestion would change.
type Target string

// The three things an assistant may suggest wording for.
const (
	ContractTerms Target = "contract_terms"
	CarePlan      Target = "care_plan"
	BirthPlan     Target = "birth_plan"
)

// MsgGone is the refusal of a suggestion that was saved, discarded or
// replaced while someone was reading it.
const MsgGone = "This Suggestion is no longer waiting. Go back to Settings to see what is."

// Leave stores wording as the one suggestion waiting for target, in place of
// any before it, and records who left it.
func Leave(ctx context.Context, tx *sql.Tx, practiceID, staffID, assistant string, target Target, wording any) error {
	raw, err := json.Marshal(wording)
	if err != nil {
		// coverage:ignore reason: a string and a list of questions always marshal
		return fmt.Errorf("suggestion: marshal wording: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM assistant_suggestions WHERE practice_id = $1 AND target = $2`, practiceID, target); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("suggestion: replace: %w", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO assistant_suggestions (practice_id, staff_id, assistant, target, wording, suggested_at)
		 VALUES ($1, $2, $3, $4, $5, $6)`,
		practiceID, staffID, assistant, target, raw, clock.Now(ctx),
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("suggestion: leave: %w", err)
	}
	return record(ctx, tx, practiceID, staffID, activity.ActionAssistantSuggested, assistant, target)
}

func record(ctx context.Context, tx *sql.Tx, practiceID, staffID string, action activity.PracticeAction, assistant string, target Target) error {
	if err := activity.RecordPracticeChange(ctx, tx, practiceID, staffID, string(action),
		map[string]string{activity.DiffKeyAssistant: assistant, activity.DiffKeyTarget: string(target)}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("suggestion: record: %w", err)
	}
	return nil
}

// Take ends the suggestion a save is made from and says which assistant it
// came through. An empty id is a save with no suggestion behind it. It writes
// the 409 itself when the suggestion is no longer waiting.
func Take(w http.ResponseWriter, r *http.Request, tx *sql.Tx, practiceID, id string, target Target) (assistant string, ok bool) {
	if id == "" {
		return "", true
	}
	assistant, found, err := remove(r.Context(), tx, practiceID, id, target)
	return assistant, answered(w, found, err)
}

func answered(w http.ResponseWriter, found bool, err error) bool {
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return false
	}
	if !found {
		apierr.WriteError(w, MsgGone, http.StatusConflict)
	}
	return found
}

func remove(ctx context.Context, tx *sql.Tx, practiceID, id string, target Target) (assistant string, found bool, err error) {
	// Without the length, uuid.Validate takes spellings Postgres refuses.
	if isID := len(id) == 36 && uuid.Validate(id) == nil; !isID {
		return "", false, nil
	}
	err = tx.QueryRowContext(ctx,
		`DELETE FROM assistant_suggestions WHERE practice_id = $1 AND id = $2 AND target = $3 RETURNING assistant`,
		practiceID, id, target).Scan(&assistant)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return "", false, fmt.Errorf("suggestion: take: %w", err)
	}
	return assistant, true, nil
}
