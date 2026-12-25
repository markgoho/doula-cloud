// Package templatefield is what a Plan Template and a Client Field
// Template share: ADR-0001's field-type palette, the checks every field in
// either list must pass, and the audit row a change to either list leaves.
// Each template package keeps its own Field type and the rules that are
// its alone.
package templatefield

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"slices"

	"doula-cloud/api/internal/activity"
)

// Type is one of ADR-0001's field kinds, the only set a field in either
// template may have.
type Type string

// The six field types.
const (
	ShortText     Type = "short_text"
	LongText      Type = "long_text"
	SingleSelect  Type = "single_select"
	MultiSelect   Type = "multi_select"
	Checkbox      Type = "checkbox"
	SectionHeader Type = "section_header"
)

var types = map[Type]bool{
	ShortText:     true,
	LongText:      true,
	SingleSelect:  true,
	MultiSelect:   true,
	Checkbox:      true,
	SectionHeader: true,
}

var selectTypes = map[Type]bool{SingleSelect: true, MultiSelect: true}

// CheckIdentity returns the message for the first thing wrong with a
// field's id, type or label, or "" when all three pass. seenIDs holds the
// ids of the fields before it in the list and gains this one.
func CheckIdentity(seenIDs map[string]bool, id string, fieldType Type, label string) string {
	if id == "" {
		return "Every question needs an id"
	}
	if seenIDs[id] {
		return "Two questions have the same id: " + id
	}
	seenIDs[id] = true

	if !types[fieldType] {
		return "There's no kind of question named " + string(fieldType)
	}
	if label == "" {
		return "Enter the words of every question"
	}
	return ""
}

// CheckOptions returns the message for options that do not fit the field's
// type -- a select needs at least one and none blank, anything else may
// have none -- or "" when they fit.
func CheckOptions(id string, fieldType Type, options []string) string {
	if selectTypes[fieldType] {
		if len(options) == 0 {
			return "Enter at least one answer to choose from: " + id
		}
		if slices.Contains(options, "") {
			return "Enter every answer to choose from, or remove the blank one: " + id
		}
	} else if len(options) > 0 {
		return "This kind of question has no answers to choose from: " + id
	}
	return ""
}

// RecordChange writes the Activity row for a template's field list going
// from previous to fieldsJSON, subject_kind subjectKind, holding both
// sides, and the assistant the change came through when there was one
// (ADR-0086). A save that changes nothing writes no row, so the trail stays one
// row per real act, unless it is the act that took a suggestion.
func RecordChange(ctx context.Context, tx *sql.Tx, practiceID, staffID, assistant, subjectKind, action, templateID string, previous any, fieldsJSON []byte) error {
	previousJSON, err := json.Marshal(previous)
	if err != nil {
		// coverage:ignore reason: a Field list always marshals cleanly, not exercised by unit tests
		return fmt.Errorf("templatefield: marshal previous fields: %w", err)
	}
	if assistant == "" && string(previousJSON) == string(fieldsJSON) {
		return nil
	}

	change := map[string]any{"before": jsontext.Value(previousJSON), "after": jsontext.Value(fieldsJSON)}
	if assistant != "" {
		change[activity.DiffKeyAssistant] = assistant
	}
	diff, err := json.Marshal(change)
	if err != nil {
		// coverage:ignore reason: both sides always marshal cleanly, not exercised by unit tests
		return fmt.Errorf("templatefield: marshal diff: %w", err)
	}
	if err := activity.Record(ctx, tx, activity.Entry{
		PracticeID:  practiceID,
		SubjectKind: subjectKind,
		SubjectID:   templateID,
		Action:      action,
		Diff:        diff,
		Actor:       activity.StaffActor(staffID),
	}); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("templatefield: record audit event: %w", err)
	}
	return nil
}
