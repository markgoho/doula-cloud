// Package visithours answers how many postpartum hours an Engagement's
// Contract holds, and which Visits used them (#4283). Read is the one count:
// every screen, and every later reader of hours worked, asks it.
package visithours

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/doulacolor"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/practicetimezone"
	"doula-cloud/api/internal/visit"
)

// Visit is one Visit that used hours, or that was given and has no length.
type Visit struct {
	ID         string
	StaffID    string
	DoulaName  string
	Picture    string
	Color      doulacolor.Color
	At         *time.Time
	PlannedEnd *time.Time
	Minutes    int64
	Kind       carehours.Kind
}

// Hours is what an Engagement's signed Contract holds and what was used.
type Hours struct {
	// TellsOvernight is whether the Contract has a rate for overnight.
	TellsOvernight bool
	// Included is whether the hours come with a birth, so have no rate.
	Included bool
	// Ended is whether the Engagement is completed.
	Ended    bool
	Balances []carehours.Balance
	// Used, Missing and Uncounted run newest first. Uncounted is every other
	// Visit: not given yet, of a type these hours are not for, or with
	// neither a day nor a length. It holds no Minutes and no Kind.
	Used      []Visit
	Missing   []Visit
	Uncounted []Visit
}

// Read counts engagementID's hours, nil where no signed Contract holds any.
// unnamed is what a Doula whose name cannot be read is called.
func Read(ctx context.Context, tx *sql.Tx, engagementID, unnamed string) (*Hours, error) {
	return read(ctx, tx, engagementID, unnamed, true)
}

// Worked is Read for an Engagement whatever its Contract holds: the Visits
// that gave postpartum care, by the same count, with no Balances where no
// signed Contract holds hours.
func Worked(ctx context.Context, tx *sql.Tx, engagementID, unnamed string) (*Hours, error) {
	return read(ctx, tx, engagementID, unnamed, false)
}

func read(ctx context.Context, tx *sql.Tx, engagementID, unnamed string, onlyIfBought bool) (*Hours, error) {
	var hours Hours
	var practiceID string
	var kind engagementkind.Kind
	var holdsHours bool
	var endedOn *string
	var bought, boughtOvernight int64
	var since sql.NullTime
	err := tx.QueryRowContext(ctx,
		`SELECT e.practice_id, e.kind::text, e.status = 'completed', e.pregnancy_ended_on::text,
		        b.minutes IS NOT NULL, COALESCE(b.minutes, 0), COALESCE(b.overnight_minutes, 0),
		        COALESCE(b.tells_overnight, false), COALESCE(b.included, false),
		        engagement_hours_count_since(e.id)
		   FROM engagements e
		   LEFT JOIN LATERAL engagement_hours_bought(e.id) b ON true
		  WHERE e.id = $1`, engagementID,
	).Scan(&practiceID, &kind, &hours.Ended, &endedOn, &holdsHours, &bought, &boughtOvernight, &hours.TellsOvernight, &hours.Included, &since)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && onlyIfBought && !holdsHours) {
		return nil, nil //nolint:nilnil // no hours is an answer, not a failure
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("visithours: read hours bought: %w", err)
	}
	zone, err := practicetimezone.Load(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("visithours: %w", err)
	}
	// Hours added to a Contract that held none count from the day they were
	// added. An earlier Visit came with the Contract's one price.
	firstDay := ""
	if since.Valid && onlyIfBought {
		firstDay = string(practicetimezone.DayOf(since.Time, zone))
	}
	counts := func(m visit.Moment) bool {
		if m.StartDay(zone) < firstDay {
			return false
		}
		return kind == engagementkind.Postpartum || visit.DeriveType(m, kind, endedOn, zone) == visit.TypePostpartum
	}
	if err := hours.readVisits(ctx, tx, engagementID, unnamed, zone, counts); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	if holdsHours {
		hours.balance(bought, boughtOvernight)
	}
	return &hours, nil
}

func (h *Hours) readVisits(ctx context.Context, tx *sql.Tx, engagementID, unnamed string, zone *time.Location, counts func(visit.Moment) bool) error {
	rows, err := tx.QueryContext(ctx,
		`SELECT v.id, v.staff_id, COALESCE(s.name, $2), COALESCE(s.picture_version::text, ''), doula_color_on_engagement(v.staff_id, v.engagement_id),
		        COALESCE(v.started_at, v.scheduled_at), v.created_at, v.scheduled_end_at,
		        v.duration_minutes, v.recorded_type, v.recorded_overnight
		   FROM visits v
		   LEFT JOIN staff s ON s.id = v.staff_id
		  WHERE v.engagement_id = $1
		  ORDER BY COALESCE(v.started_at, v.scheduled_at, v.created_at) DESC, v.id DESC`, engagementID, unnamed)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("visithours: list visits: %w", err)
	}
	defer func() { _ = rows.Close() }()
	now := clock.Now(ctx)
	for rows.Next() {
		var v Visit
		var m visit.Moment
		var recordedOvernight *bool
		if err := rows.Scan(&v.ID, &v.StaffID, &v.DoulaName, &v.Picture, &v.Color, &v.At, &m.Start, &m.PlannedEnd,
			&m.Minutes, &m.Recorded, &recordedOvernight); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return fmt.Errorf("visithours: scan visit: %w", err)
		}
		if v.At != nil {
			m.Start = *v.At
		}
		v.PlannedEnd = m.PlannedEnd
		isCounted := m.Given(now) && counts(m)
		switch {
		case isCounted && m.Minutes != nil:
			v.Minutes = int64(*m.Minutes)
			v.Kind = carehours.AnyTime
			if h.TellsOvernight {
				v.Kind = visit.HoursKind(v.At, v.Minutes, recordedOvernight, zone)
			}
			h.Used = append(h.Used, v)
		case isCounted && v.At != nil:
			h.Missing = append(h.Missing, v)
		default:
			h.Uncounted = append(h.Uncounted, v)
		}
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return fmt.Errorf("visithours: iterate visits: %w", err)
	}
	return nil
}

func (h *Hours) balance(bought, boughtOvernight int64) {
	used := map[carehours.Kind]int64{}
	for _, v := range h.Used {
		used[v.Kind] += v.Minutes
	}
	if !h.TellsOvernight {
		h.Balances = []carehours.Balance{carehours.NewBalance(carehours.AnyTime, bought, used[carehours.AnyTime])}
		return
	}
	for _, b := range []carehours.Balance{
		carehours.NewBalance(carehours.Daytime, bought, used[carehours.Daytime]),
		carehours.NewBalance(carehours.Overnight, boughtOvernight, used[carehours.Overnight]),
	} {
		if b.BoughtMinutes > 0 || b.UsedMinutes > 0 {
			h.Balances = append(h.Balances, b)
		}
	}
}
