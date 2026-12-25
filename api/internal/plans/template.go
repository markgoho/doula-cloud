// Package plans holds the Staff-side BFF handlers for a Practice's Plan
// Templates (the field list a Practice defines for its Care Plan and
// Birth Plan) and Plan Instances (an Engagement's filled-out Care Plan or
// Birth Plan, snapshotted from a Plan Template at creation) -- see
// docs/adr/0001-practice-defined-plan-templates.md. All handlers rely on
// staffauth.Middleware having already resolved the caller's Staff/Practice
// ids and opened a request-scoped *sql.Tx with app.current_practice_id
// set, the same way engagement and visit do.
package plans

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/suggestion"
	"doula-cloud/api/internal/templatefield"
)

// Type is the plan_type enum from 00011_plan_templates.sql, a named type so
// the app gets the union (ADR-0081).
type Type string

// The two kinds of Plan.
const (
	CarePlan  Type = "care_plan"
	BirthPlan Type = "birth_plan"
)

// IsType reports whether v names a kind of plan.
func IsType(v string) bool { return validPlanTypes[v] }

// validPlanTypes lets the :planType path segment be validated before it
// ever reaches Postgres.
var validPlanTypes = map[string]bool{string(CarePlan): true, string(BirthPlan): true}

var questionsChanged = map[string]activity.PlanTemplateAction{
	"care_plan":  activity.ActionCarePlanQuestionsChanged,
	"birth_plan": activity.ActionBirthPlanQuestionsChanged,
}

// fieldTypeSingleSelect, fieldTypeMultiSelect, fieldTypeCheckbox,
// fieldTypeShortText, and fieldTypeSectionHeader are shared across this
// package -- validFieldTypes below, instance.go's validateAnswers, and
// pdf.go's rendering, which all need to tell one field type from another.
const (
	fieldTypeShortText     = templatefield.ShortText
	fieldTypeSingleSelect  = templatefield.SingleSelect
	fieldTypeMultiSelect   = templatefield.MultiSelect
	fieldTypeCheckbox      = templatefield.Checkbox
	fieldTypeSectionHeader = templatefield.SectionHeader
)

// Field is one entry in a Plan Template's field list. Order is not read
// from request bodies -- see normalizeFields -- but is always present on
// GET responses, reflecting each field's position in the array.
type Field struct {
	ID      string             `json:"id"`
	Type    templatefield.Type `json:"type"`
	Label   string             `json:"label"`
	Options []string           `json:"options,omitempty"`
	Order   int                `json:"order"`
}

// TemplateResponse is the body of both the GET response and the PUT
// request/response: a Practice's field list for one plan type.
type TemplateResponse struct {
	PlanType Type    `json:"planType"`
	Fields   []Field `json:"fields"`
}

// TemplateRequest is what the PUT takes.
type TemplateRequest struct {
	PlanType Type    `json:"planType"`
	Fields   []Field `json:"fields"`
	// SuggestionID is the assistant's suggestion this save is made from
	// (ADR-0086), left out when a person changed the questions.
	SuggestionID string `json:"suggestionId,omitempty"`
}

// planTypeGate refuses a :planType that is not a known plan_type enum
// member with a 400, so a handler behind it reads Call.ID("planType").
func planTypeGate() staffauth.Option {
	return staffauth.PathValue("planType", IsType,
		func(v string) string { return "unknown plan type: " + v })
}

// GetTemplateHandler lets any Staff member at the current Practice read
// its Plan Template for :planType. Must be mounted behind
// staffauth.Middleware.
func GetTemplateHandler() apierr.Endpoint[TemplateResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[TemplateResponse], r *http.Request, c staffauth.Call) {
		planType := c.ID("planType")
		fields, ok := requireTemplateFields(w, r, c.Tx, c.PracticeID, planType)
		if !ok {
			return
		}

		w.JSON(http.StatusOK, TemplateResponse{PlanType: Type(planType), Fields: fields})
	}, planTypeGate())
}

// PutTemplateHandler lets an Owner or an Admin replace the full field list
// of the Practice's Plan Template for :planType. The role rule is enforced
// at the mount (plans.Mount, staffauth.OwnerAndAdmin), not here. Must be mounted through
// idempotency.Router.ExemptGated.
func PutTemplateHandler() apierr.Endpoint[TemplateResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[TemplateResponse], r *http.Request, c staffauth.Call) {
		planType := c.ID("planType")

		var req TemplateRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}

		fields, errMsg := normalizeFields(req.Fields)
		if errMsg != "" {
			apierr.WriteError(w, errMsg, http.StatusBadRequest)
			return
		}

		assistant, ok := suggestion.Take(w, r, c.Tx, c.PracticeID, req.SuggestionID, suggestion.Target(planType))
		if !ok {
			return
		}

		if err := saveTemplateFields(r.Context(), c.Tx, c.PracticeID, c.StaffID, assistant, planType, fields); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}

		w.JSON(http.StatusOK, TemplateResponse{PlanType: Type(planType), Fields: fields})
	}, planTypeGate())
}

// saveTemplateFields upserts practiceID's planType template and, when
// fields differs from what was stored, writes one activity row
// (subject_kind 'plan_template', ADR-0022) naming who changed it and
// holding both sides -- the audit trail CLAUDE.md asks every state change
// to leave, the same shape clientfieldtemplate.saveFields writes. Each of
// #2193's question pages saves the whole list with one question changed,
// so one row is one question's change. A no-op PUT writes none.
func saveTemplateFields(ctx context.Context, tx *sql.Tx, practiceID, staffID, assistant, planType string, fields []Field) error {
	previous, _, err := fetchFields(ctx, tx, practiceID, planType)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}

	fieldsJSON, err := json.Marshal(fields)
	if err != nil {
		// coverage:ignore reason: Field always marshals cleanly, not exercised by unit tests
		return fmt.Errorf("plans: marshal fields: %w", err)
	}

	var templateID string
	if err := tx.QueryRowContext(ctx,
		`INSERT INTO plan_templates (practice_id, plan_type, fields) VALUES ($1, $2, $3)
		 ON CONFLICT (practice_id, plan_type) DO UPDATE SET fields = EXCLUDED.fields
		 RETURNING id`,
		practiceID, planType, fieldsJSON,
	).Scan(&templateID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("plans: save fields: %w", err)
	}

	// A template with no row yet reads as an empty list, so its first
	// save records what it was created with.
	if previous == nil {
		previous = []Field{}
	}
	return templatefield.RecordChange(ctx, tx, practiceID, staffID, assistant, activity.SubjectPlanTemplate, string(questionsChanged[planType]), templateID, previous, fieldsJSON) //nolint:wrapcheck // RecordChange names its own failures
}

// Questions is the Practice's planType questions as they stand, none when it
// has no template.
func Questions(ctx context.Context, tx *sql.Tx, practiceID string, planType Type) ([]Field, error) {
	fields, _, err := fetchFields(ctx, tx, practiceID, string(planType))
	return fields, err
}

// CheckQuestions says what stops fields from being a plan's questions, or ""
// when nothing does.
func CheckQuestions(fields []Field) string {
	_, refusal := normalizeFields(fields)
	return refusal
}

// normalizeFields validates fields against the ADR-0001 palette and
// returns them with Order rewritten to each field's array position -- the
// array order is the single source of truth for field order, so a
// client-sent Order value is never trusted. Returns a non-empty error
// message, and a nil slice, on the first invalid field.
func normalizeFields(fields []Field) ([]Field, string) {
	seenIDs := make(map[string]bool, len(fields))
	out := make([]Field, len(fields))
	for i, f := range fields {
		if msg := templatefield.CheckIdentity(seenIDs, f.ID, f.Type, f.Label); msg != "" {
			return nil, msg
		}
		if msg := templatefield.CheckOptions(f.ID, f.Type, f.Options); msg != "" {
			return nil, msg
		}

		out[i] = Field{ID: f.ID, Type: f.Type, Label: f.Label, Options: f.Options, Order: i}
	}
	return out, ""
}

// requireTemplateFields is fetchFields for a handler: a Practice with no
// template for planType is a 404 and any other failure a 500, written here.
func requireTemplateFields(w http.ResponseWriter, r *http.Request, tx *sql.Tx, practiceID, planType string) ([]Field, bool) {
	fields, found, err := fetchFields(r.Context(), tx, practiceID, planType)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
		return nil, false
	}
	if !found {
		apierr.WriteError(w, "no plan template found for this practice and plan type", http.StatusNotFound)
		return nil, false
	}
	return fields, true
}

// fetchFields reads the field list stored for practiceID and planType,
// reporting found=false if no row exists (e.g. a Practice created before
// this feature landed -- seeding is not backfilled).
func fetchFields(ctx context.Context, tx *sql.Tx, practiceID, planType string) ([]Field, bool, error) {
	var raw []byte
	err := tx.QueryRowContext(ctx,
		`SELECT fields FROM plan_templates WHERE practice_id = $1 AND plan_type = $2`,
		practiceID, planType,
	).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, false, nil
	}
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return nil, false, fmt.Errorf("plans: fetch fields: %w", err)
	}

	var fields []Field
	if err := json.Unmarshal(raw, &fields); err != nil {
		// coverage:ignore reason: stored JSON is always written by normalizeFields, not exercised by unit tests
		return nil, false, fmt.Errorf("plans: unmarshal fields: %w", err)
	}
	return fields, true, nil
}
