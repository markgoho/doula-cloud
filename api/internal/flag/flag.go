// Package flag holds every Flag, and says which are on for a Practice
// (#2732). docs/flags.md says how to add one and how to remove it.
package flag

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"slices"
)

// Key names a Flag in the database and in what the app reads. The app's own
// type for it is generated from these constants, so a key that is misspelled
// there does not compile either.
type Key string

// The registered keys.
const (
	KeyExample         Key = "example"
	KeyMedicaidBilling Key = "medicaid-billing"
	KeyAssistants      Key = "assistants"
	KeyQA              Key = "qa"
)

// Flag is work that can be turned on or off without a deploy. Its fields are
// unexported so that only this package declares one.
type Flag struct {
	key         Key
	description string
	issue       int
}

// Key is what the database and ops call the Flag.
func (f Flag) Key() Key { return f.key }

// Description says what turning the Flag on does.
func (f Flag) Description() string { return f.description }

// Issue is the number of the issue that owns the Flag, and removes it.
func (f Flag) Issue() int { return f.issue }

// Example gates nothing. It is how a change made in ops is checked end to
// end, locally and in production, with no Practice noticing.
var Example = Flag{key: KeyExample, description: "Turns nothing on. For checking that Flags work.", issue: 2732}

// MedicaidBilling gates every write that reaches a payer or the clearinghouse
// (#4608). #335 owns it so that no smaller issue's close removes it: the
// founder decides when it goes (docs/flags.md).
var MedicaidBilling = Flag{key: KeyMedicaidBilling, description: "Medicaid billing: the claims agreement, Payer enrollments, eligibility checks and Claims.", issue: 335}

// Assistants gates connecting an AI assistant, and everything a connected one
// asks (ADR-0086).
var Assistants = Flag{key: KeyAssistants, description: "AI assistants: an Owner or Admin connects Claude or ChatGPT to their Practice.", issue: 4636}

// QA opens the Q&A at doula.cloud/ask (ADR-0085). Nobody who asks there has a
// Practice, so it is read with EnabledForEveryone alone, and it stays after
// launch as the switch that stops the Q&A with no deploy (docs/flags.md).
var QA = Flag{key: KeyQA, description: "The Q&A at doula.cloud/ask. Only On for everyone opens it: a Practice or a Segment changes nothing.", issue: 4568}

var registered = []Flag{Example, MedicaidBilling, Assistants, QA}

// Registered is every Flag, in the order ops lists them.
func Registered() []Flag { return slices.Clone(registered) }

// ByKey is the registered Flag with this key.
func ByKey(key Key) (Flag, bool) {
	i := slices.IndexFunc(registered, func(f Flag) bool { return f.key == key })
	if i < 0 {
		return Flag{}, false
	}
	return registered[i], true
}

// Keys is the key of every registered Flag.
func Keys() []Key {
	keys := make([]Key, len(registered))
	for i, f := range registered {
		keys[i] = f.key
	}
	return keys
}

// Querier is a *sql.DB or a *sql.Tx.
type Querier interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
}

// OnFor is the key of every registered Flag that is on for the Practice. A
// key the database holds and the registry does not is left out.
func OnFor(ctx context.Context, q Querier, practiceID string) ([]Key, error) {
	return onFor(ctx, q, &practiceID)
}

// onFor is OnFor, with nil for no Practice: then only a Flag that is on for
// everyone is on.
func onFor(ctx context.Context, q Querier, practiceID *string) ([]Key, error) {
	rows, err := q.QueryContext(ctx, `SELECT flag_key FROM flags_on_for_practice($1) ORDER BY flag_key`, practiceID)
	if err != nil {
		return nil, fmt.Errorf("flag: read flags on: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var on []Key
	for rows.Next() {
		var key Key
		if err := rows.Scan(&key); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return nil, fmt.Errorf("flag: scan flag: %w", err)
		}
		if _, ok := ByKey(key); ok {
			on = append(on, key)
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("flag: read flags on: %w", err)
	}
	return on, nil
}

// Enabled reports whether the Flag is on for the Practice. It reads the
// database on every call, so a change in ops holds from the next request, and
// it answers false when it cannot tell.
func Enabled(ctx context.Context, q Querier, f Flag, practiceID string) bool {
	if practiceID == "" {
		return false
	}
	return enabled(ctx, q, f, &practiceID)
}

// EnabledForEveryone reports whether the Flag is on for everyone, for a public
// page that has no Practice (#4571). One that is on only for a Practice or a
// Segment reads as off here, and so does a database that cannot answer.
func EnabledForEveryone(ctx context.Context, q Querier, f Flag) bool {
	return enabled(ctx, q, f, nil)
}

func enabled(ctx context.Context, q Querier, f Flag, practiceID *string) bool {
	on, err := onFor(ctx, q, practiceID)
	if err != nil {
		log.Printf("flag: %s reads as off: %v", f.key, err)
		return false
	}
	return slices.Contains(on, f.key)
}
