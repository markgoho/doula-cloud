package practicerate

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/staffauth"
)

// The kinds a practice_rate_changed entry names for the postpartum hours,
// beside the two Engagement kinds.
const (
	kindIncluded  = "postpartum_included"
	kindHourly    = "postpartum_hourly"
	kindOvernight = "postpartum_overnight"
)

const (
	msgIncludedHours    = "Enter the postpartum hours included with a birth, to the nearest quarter of an hour"
	msgOvernightNeedsIt = "Enter the daytime rate too"
)

// PutPostpartumHoursHandler replaces the postpartum half of the rate card:
// the hours included with a birth and the hourly rates (#4282). A part left
// out is no longer sold. Each part that changes is recorded on its own, and
// a repeat of the same body changes and records nothing.
func PutPostpartumHoursHandler() apierr.Endpoint[carehours.Card] {
	return staffauth.HandlerOf(func(w apierr.Reply[carehours.Card], r *http.Request, c staffauth.Call) {
		var after carehours.Card
		if !apierr.DecodeJSON(w, r, &after) {
			return
		}
		if field, msg := refusedCard(after); field != "" {
			apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, field, msg)
			return
		}
		if err := replaceHours(r.Context(), c, after); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, after)
	})
}

func refusedCard(card carehours.Card) (field, msg string) {
	switch {
	case card.IncludedMinutes != nil && !carehours.ValidMinutes(*card.IncludedMinutes):
		return "includedMinutes", msgIncludedHours
	case card.HourlyCents != nil && !carehours.ValidRate(*card.HourlyCents):
		return "hourlyCents", carehours.MsgRate
	case card.OvernightHourlyCents != nil && !carehours.ValidRate(*card.OvernightHourlyCents):
		return "overnightHourlyCents", carehours.MsgRate
	case card.OvernightHourlyCents != nil && card.HourlyCents == nil:
		return "hourlyCents", msgOvernightNeedsIt
	}
	return "", ""
}

func replaceHours(ctx context.Context, c staffauth.Call, after carehours.Card) error {
	if err := carehours.HoldToChange(ctx, c.Tx, c.PracticeID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err //nolint:wrapcheck // named by carehours
	}
	before, err := carehours.Read(ctx, c.Tx, c.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err //nolint:wrapcheck // named by carehours
	}
	if _, err := c.Tx.ExecContext(ctx,
		`INSERT INTO practice_postpartum_hours (practice_id, included_minutes, hourly_cents, overnight_hourly_cents)
		 VALUES ($1, $2, $3, $4)
		 ON CONFLICT (practice_id) DO UPDATE SET included_minutes = EXCLUDED.included_minutes,
		     hourly_cents = EXCLUDED.hourly_cents, overnight_hourly_cents = EXCLUDED.overnight_hourly_cents`,
		c.PracticeID, after.IncludedMinutes, after.HourlyCents, after.OvernightHourlyCents,
	); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("practicerate: replace postpartum hours: %w", err)
	}

	includedChanged := !carehours.Same(before.IncludedMinutes, after.IncludedMinutes)
	hourlyChanged := !carehours.Same(before.HourlyCents, after.HourlyCents)
	overnightChanged := !carehours.Same(before.OvernightHourlyCents, after.OvernightHourlyCents)
	for _, change := range []struct {
		changed bool
		diff    rateDiff
	}{
		{includedChanged, rateDiff{Kind: kindIncluded, MinutesBefore: before.IncludedMinutes, MinutesAfter: after.IncludedMinutes}},
		{hourlyChanged, rateDiff{Kind: kindHourly, AmountCentsBefore: before.HourlyCents, AmountCentsAfter: after.HourlyCents}},
		{overnightChanged, rateDiff{Kind: kindOvernight, AmountCentsBefore: before.OvernightHourlyCents, AmountCentsAfter: after.OvernightHourlyCents}},
	} {
		if !change.changed {
			continue
		}
		if err := recordRateChanged(ctx, c.Tx, c.PracticeID, c.StaffID, change.diff); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
	}

	if includedChanged {
		if err := followIncludedHours(ctx, c.Tx, c.PracticeID, after.IncludedMinutes); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return err
		}
	}
	if hourlyChanged || overnightChanged {
		return repriceHourlyContracts(ctx, c.Tx, c.PracticeID, after)
	}
	return nil
}

// unsignedContract is a Draft or Sent Contract that follows the rate card.
type unsignedContract struct {
	id           string
	engagementID string
	amountCents  int64
	hours        carehours.Hours
}

// lockUnsigned locks every Draft or Sent Contract that follows the rate card,
// the hourly ones or the ones for a birth, in one order.
func lockUnsigned(ctx context.Context, tx *sql.Tx, practiceID, which string) ([]unsignedContract, error) {
	//nolint:gosec // which is one of the two constants below
	rows, err := tx.QueryContext(ctx,
		`SELECT c.id, c.engagement_id, c.amount_cents, c.postpartum_minutes, c.overnight_minutes, c.hourly_cents, c.overnight_hourly_cents
		 FROM contracts c JOIN engagements e ON e.id = c.engagement_id
		 WHERE e.practice_id = $1 AND c.status IN ('draft', 'sent') AND NOT c.amount_overridden AND `+which+`
		 ORDER BY c.id
		 FOR NO KEY UPDATE OF c`, practiceID)
	// coverage:ignore reason: DB query failure, not exercised by unit tests
	if err != nil {
		return nil, fmt.Errorf("practicerate: lock unsigned contracts: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []unsignedContract
	for rows.Next() {
		var u unsignedContract
		if err := rows.Scan(&u.id, &u.engagementID, &u.amountCents, &u.hours.Minutes, &u.hours.OvernightMinutes, &u.hours.HourlyCents, &u.hours.OvernightHourlyCents); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, fmt.Errorf("practicerate: scan unsigned contract: %w", err)
		}
		out = append(out, u)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("practicerate: iterate unsigned contracts: %w", err)
	}
	return out, nil
}

const (
	hourlyOnes = `c.hourly_cents IS NOT NULL`
	birthOnes  = `c.hourly_cents IS NULL AND e.kind = 'birth' AND NOT c.included_minutes_overridden`
)

// repriceHourlyContracts moves every unsigned hourly Contract that follows
// the rate card to card's rates. A rate the card no longer has stays as the
// Contract holds it, and an overnight rate that is new to the card does not
// split a Contract agreed at one rate.
func repriceHourlyContracts(ctx context.Context, tx *sql.Tx, practiceID string, card carehours.Card) error {
	unsigned, err := lockUnsigned(ctx, tx, practiceID, hourlyOnes)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	for _, u := range unsigned {
		hours := u.hours
		if card.HourlyCents != nil {
			hours.HourlyCents = card.HourlyCents
		}
		if hours.OvernightHourlyCents != nil && card.OvernightHourlyCents != nil {
			hours.OvernightHourlyCents = card.OvernightHourlyCents
		}
		if hours.SameRates(u.hours) {
			continue
		}
		amount := hours.Price()
		if _, err := tx.ExecContext(ctx,
			`UPDATE contracts SET hourly_cents = $1, overnight_hourly_cents = $2, amount_cents = $3,
			     amount_changed_at = CASE WHEN amount_cents = $3 THEN amount_changed_at ELSE now() END
			 WHERE id = $4`,
			hours.HourlyCents, hours.OvernightHourlyCents, amount, u.id); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("practicerate: reprice hourly contract: %w", err)
		}
		if err := activity.RecordOnEngagement(ctx, tx, practiceID, u.engagementID, activity.SystemActor(), activity.ActionContractAmountRepriced,
			activity.AmountDiff{AmountCentsBefore: u.amountCents, AmountCentsAfter: amount, HourlyRates: activity.HourlyRatesOf(u.hours, hours)},
			activity.About(activity.DiffKeyContractID, u.id)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("practicerate: record hourly reprice: %w", err)
		}
	}
	return nil
}

// followIncludedHours gives every unsigned birth Contract that follows the
// rate card the hours a birth now includes, or none. One whose included hours
// were set for its Client keeps them (#4284).
func followIncludedHours(ctx context.Context, tx *sql.Tx, practiceID string, minutes *int64) error {
	unsigned, err := lockUnsigned(ctx, tx, practiceID, birthOnes)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	for _, u := range unsigned {
		hours := carehours.Hours{Minutes: minutes}
		if hours.SameMinutes(u.hours) {
			continue
		}
		if _, err := tx.ExecContext(ctx, `UPDATE contracts SET postpartum_minutes = $1 WHERE id = $2`, minutes, u.id); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("practicerate: change included hours: %w", err)
		}
		if err := activity.RecordOnEngagement(ctx, tx, practiceID, u.engagementID, activity.SystemActor(), activity.ActionContractHoursChanged,
			activity.HoursDiffOf(u.hours, hours), activity.About(activity.DiffKeyContractID, u.id)); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("practicerate: record included hours: %w", err)
		}
	}
	return nil
}
