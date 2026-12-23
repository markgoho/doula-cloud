package engagement

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clientkey"
)

// diffAfter is the key a Payer diff holds the period as it stands after the act.
const diffAfter = "after"

// recordSealedFact records a fact whose diff carries PHI: the diff
// is sealed under the Engagement's Client's key before it is written
// (ADR-0027), so Erasure shreds it with the rest of her history. Ensure makes
// a key for a Client who predates it. A Client erased since gets
// clientkey.ErrNoKey back, which callers prevent by checking her standing
// first, and a sealed fact is never written in the clear instead. A Claim's id
// stays beside the envelope, so the feed folds and opens by it (ADR-0027).
func recordSealedFact(ctx context.Context, tx *sql.Tx, practiceID, engagementID, clientID, actorStaffID string, action activity.EngagementAction, diff map[string]any) error {
	return recordSealedFactAs(ctx, tx, practiceID, engagementID, clientID, activity.StaffActor(actorStaffID), action, diff)
}

// recordSealedFactAs is recordSealedFact for an actor other than a Staff
// member, such as DoulaCloud setting a plan from an Eligibility check.
func recordSealedFactAs(ctx context.Context, tx *sql.Tx, practiceID, engagementID, clientID string, actor activity.Actor, action activity.EngagementAction, diff map[string]any) error {
	raw, err := json.Marshal(diff)
	if err != nil {
		// coverage:ignore reason: every caller passes strings and nested maps of strings, which always marshal
		return fmt.Errorf("engagement: %s diff: %w", action, err)
	}
	if err := clientkey.Ensure(ctx, tx, practiceID, clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("engagement: ensure client key: %w", err)
	}
	sealed, err := clientkey.Seal(ctx, tx, clientID, raw)
	if err != nil {
		// coverage:ignore reason: the caller has checked the Client's standing, so the key exists
		return fmt.Errorf("engagement: seal %s: %w", action, err)
	}
	var beside []activity.RecordOption
	if claimID, ok := diff[activity.DiffKeyClaimID].(string); ok {
		beside = append(beside, activity.About(activity.DiffKeyClaimID, claimID))
	}
	if err := activity.RecordOnEngagement(ctx, tx, practiceID, engagementID, actor, action, sealed, beside...); err != nil {
		return fmt.Errorf("engagement: record %s: %w", action, err)
	}
	return nil
}

// RecordSealedFact is recordSealedFactAs for a package that records a fact
// about an Engagement from outside this one (#3474's Claim send): it finds
// the Engagement's Client and seals the diff under her key.
func RecordSealedFact(ctx context.Context, tx *sql.Tx, practiceID, engagementID string, actor activity.Actor, action activity.EngagementAction, diff map[string]any) error {
	var clientID string
	if err := tx.QueryRowContext(ctx, `SELECT client_id FROM engagements WHERE id = $1 AND practice_id = $2`, engagementID, practiceID).Scan(&clientID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("engagement: read client for %s: %w", action, err)
	}
	return recordSealedFactAs(ctx, tx, practiceID, engagementID, clientID, actor, action, diff)
}

// The values a Payer entry carries beside the Payer's own days.
const (
	factPayer       = "payer"
	factPayerBefore = "payerBefore"
	factOutcome     = "outcome"
)

// PayerFacts is what an opened Payer entry says to a Staff reader: who pays,
// from or to which day, and how an Eligibility check came out. Never the
// member ID or the sex the payer records: these keys are the whole of what
// leaves the sealed diff.
func PayerFacts(action string, diff []byte) map[string]string {
	type period struct {
		Kind          string `json:"kind"`
		Plan          string `json:"plan"`
		EffectiveFrom string `json:"effectiveFrom"`
		EffectiveTo   string `json:"effectiveTo"`
	}
	var fields struct {
		Outcome string `json:"outcome"`
		Before  period `json:"before"`
		After   period `json:"after"`
	}
	if err := json.Unmarshal(diff, &fields); err != nil || fields.After.Kind == "" {
		return nil
	}
	facts := map[string]string{factPayer: payerLabel(fields.After.Kind, fields.After.Plan)}
	switch action {
	case string(activity.ActionPayerChanged):
		facts[factPayerBefore] = payerLabel(fields.Before.Kind, fields.Before.Plan)
		facts[fieldPayerEffectiveFrom] = fields.After.EffectiveFrom
	case string(activity.ActionPayerEnded):
		facts[fieldPayerEffectiveTo] = fields.After.EffectiveTo
	case string(activity.ActionEligibilityChecked):
		facts[factOutcome] = fields.Outcome
	default:
		facts[fieldPayerEffectiveFrom] = fields.After.EffectiveFrom
	}
	return facts
}

func payerDay(day string) string {
	parsed, err := time.Parse(time.DateOnly, day)
	if err != nil {
		return day
	}
	return parsed.Format("Jan 2, 2006")
}
