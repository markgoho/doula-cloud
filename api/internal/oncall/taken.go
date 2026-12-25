package oncall

import (
	"context"
	"database/sql"
	"fmt"
	"slices"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/practicetimezone"
)

// Taken is a Doula's yes to covering some days of a birth (#4717).
type Taken struct {
	PracticeID   string
	EngagementID string
	StaffID      string
	// ActorStaffID is whose act it was: the Doula's own yes.
	ActorStaffID string
	Days         Window
	// WasOnBirth is whether the Doula held a granted Attachment before the
	// yes. With no stretches of their own they were already on call for the
	// whole window, which these days don't narrow.
	WasOnBirth bool
}

// Take puts the Doula on call for the days they said yes to, beside any they
// already hold, and names them as the cover on each recorded time away that
// falls inside those days and has nobody covering it. The Attachment must
// already be granted. Nobody is told: the yes was the Doula's own.
func (t Taken) Take(ctx context.Context, tx *sql.Tx) error {
	if err := t.holdDays(ctx, tx); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	return t.coverGaps(ctx, tx)
}

func (t Taken) holdDays(ctx context.Context, tx *sql.Tx) error {
	var attachmentID string
	if err := tx.QueryRowContext(ctx,
		`SELECT id FROM engagement_attachments
		  WHERE engagement_id = $1 AND staff_id = $2 AND state = 'granted' FOR UPDATE`,
		t.EngagementID, t.StaffID,
	).Scan(&attachmentID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("oncall: lock the attachment: %w", err)
	}
	before, err := readStretches(ctx, tx, attachmentID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	if t.WasOnBirth && len(before) == 0 {
		return nil
	}
	after := joined(before, Stretch{From: &t.Days.Start, To: &t.Days.End})
	if slices.EqualFunc(before, after, Stretch.same) {
		return nil
	}
	return writeStretches(ctx, tx, stretchesWrite{
		practiceID: t.PracticeID, engagementID: t.EngagementID, actorID: t.ActorStaffID,
		attachmentID: attachmentID, staffID: t.StaffID, before: before, after: after,
	})
}

// joined is stretches with add among them, in order of their first day. The
// ones add overlaps become one run with it, since no two may overlap.
func joined(stretches []Stretch, add Stretch) []Stretch {
	out := []Stretch{}
	for _, s := range stretches {
		if !s.overlaps(add) {
			out = append(out, s)
			continue
		}
		if s.opens() < add.opens() {
			add.From = s.From
		}
		if s.closes() > add.closes() {
			add.To = s.To
		}
	}
	out = append(out, add)
	slices.SortFunc(out, byFirstDay)
	return out
}

func (t Taken) coverGaps(ctx context.Context, tx *sql.Tx) error {
	clk, err := practicetimezone.LoadOnCallClock(ctx, tx, t.PracticeID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("oncall: read the on-call clock: %w", err)
	}
	now := clock.Now(ctx)
	open, err := lockOpenGaps(ctx, tx, t.EngagementID, t.StaffID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return err
	}
	for _, g := range open {
		if !g.EndsAt.After(now) {
			continue
		}
		// A time already under way is asked about from the day of the Offer on.
		days := daysOf(later(g.StartsAt, now), g.EndsAt, clk)
		if days.Start < t.Days.Start || days.End > t.Days.End {
			continue
		}
		after := g.gapFacts
		after.CoveringStaffID = &t.StaffID
		if _, err := tx.ExecContext(ctx,
			`UPDATE engagement_coverage_gaps SET covering_staff_id = $2, updated_by = $3, updated_at = $4 WHERE id = $1`,
			g.id, t.StaffID, t.ActorStaffID, now,
		); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("oncall: name the cover: %w", err)
		}
		if err := activity.RecordOnEngagement(ctx, tx, t.PracticeID, t.EngagementID, activity.StaffActor(t.ActorStaffID),
			activity.ActionCoverageGapUpdated, gapDiff{GapID: g.id, Before: &g.gapFacts, After: &after}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return fmt.Errorf("oncall: record the cover: %w", err)
		}
	}
	return nil
}

type openGap struct {
	gapFacts

	id string
}

// lockOpenGaps locks the live gaps on a birth nobody covers, less staffID's own.
func lockOpenGaps(ctx context.Context, tx *sql.Tx, engagementID, staffID string) ([]openGap, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT id, staff_id, starts_at, ends_at FROM engagement_coverage_gaps
		  WHERE engagement_id = $1 AND cleared_at IS NULL AND covering_staff_id IS NULL AND staff_id <> $2
		  ORDER BY starts_at, id FOR UPDATE`,
		engagementID, staffID,
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("oncall: lock open gaps: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var out []openGap
	for rows.Next() {
		var g openGap
		if err := rows.Scan(&g.id, &g.StaffID, &g.StartsAt, &g.EndsAt); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("oncall: scan open gap: %w", err)
		}
		out = append(out, g)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("oncall: iterate open gaps: %w", err)
	}
	return out, nil
}
