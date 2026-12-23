package activity

import (
	"context"
	"database/sql"
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
)

// RecordOnEngagement writes one entry on engagementID's ledger. diff is
// marshaled as the row's diff; one that is already JSON, a jsontext.Value or a
// []byte, is written as it is.
func RecordOnEngagement(ctx context.Context, tx *sql.Tx, practiceID, engagementID string, actor Actor, action EngagementAction, diff any, opts ...RecordOption) error {
	var raw jsontext.Value
	switch d := diff.(type) {
	case nil:
	case jsontext.Value:
		raw = d
	case []byte:
		raw = d
	default:
		encoded, err := json.Marshal(d)
		if err != nil {
			// coverage:ignore reason: every diff passed here is strings, numbers, bools, times and structs of them, which always marshal
			return fmt.Errorf("activity: marshal %s diff: %w", action, err)
		}
		raw = encoded
	}
	return Record(ctx, tx, Entry{
		PracticeID:  practiceID,
		SubjectKind: SubjectEngagement,
		SubjectID:   engagementID,
		Action:      string(action),
		Diff:        raw,
		Actor:       actor,
	}, opts...)
}
