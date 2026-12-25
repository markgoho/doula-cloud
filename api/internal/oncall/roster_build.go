package oncall

import (
	"cmp"
	"context"
	"database/sql"
	"fmt"
	"slices"
	"time"

	"doula-cloud/api/internal/practicetimezone"
)

// builtRow is one birth's roster row beside the days each Doula is on
// call for it, which the flags are computed from before the row is
// filtered.
type builtRow struct {
	row       RosterWindow
	effective map[string][]Window
}

// buildRoster assembles the roster for q from the Engagements filter
// admits. Every Client fact in the response comes from those Engagements
// and nowhere else, so a contractor's filter is the whole of her refusal.
// The flags and the Doula list are computed over everything the filter
// admits, and only then are the births narrowed by staffId and cover.
func buildRoster(ctx context.Context, tx *sql.Tx, practiceID string, settings practiceSettings, q rosterQuery, filter engagementsFilter) (RosterResponse, error) {
	filter.unattendedOn = q.today
	engagements, err := loadEngagements(ctx, tx, practiceID, settings, filter)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return RosterResponse{}, err
	}

	resp := RosterResponse{
		From: q.rng.Start, To: q.rng.End, Today: q.today, Rule: settingsOf(settings.rule),
		Windows: []RosterWindow{}, NoWindow: []NoWindowRow{},
	}
	var live []engagementOnCall
	var liveIDs []string
	var noWindow []NoWindowRow
	onHerBirths := map[string]bool{}
	for _, e := range engagements {
		for _, d := range e.doulas {
			onHerBirths[d.staffID] = true
		}
		switch {
		case e.window != nil && e.window.Overlaps(q.rng):
			live = append(live, e)
			liveIDs = append(liveIDs, e.id)
		case e.reason == NoWindowNoDueDate || e.reason == NoWindowNoDueDateNoDoula:
			noWindow = append(noWindow, NoWindowRow{EngagementID: e.id, ClientName: e.clientName, Reason: e.reason, Doulas: staffRefs(e.doulas)})
		}
	}

	from, to := q.rng.Bounds(settings.clock)
	if q.now.After(from) {
		from = q.now
	}
	gaps, err := loadLiveGaps(ctx, tx, liveIDs, from, to)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return RosterResponse{}, err
	}

	built := make([]builtRow, 0, len(live))
	for _, e := range live {
		row, effective := rosterWindow(e, q, settings.clock, gaps[e.id])
		built = append(built, builtRow{row: row, effective: effective})
	}
	slices.SortFunc(built, func(a, b builtRow) int { return compareRows(a.row, b.row, q.byCover) })

	doulaAtOnce := markAtOnce(built, q.rng, q.today)
	doulas, err := rosterDoulas(ctx, tx, practiceID, built, doulaAtOnce, filter.attachedStaffID, onHerBirths)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return RosterResponse{}, err
	}
	resp.Doulas = doulas

	for _, b := range built {
		if q.coverNeeded && !b.row.Uncovered {
			continue
		}
		if q.staffIDs != nil && !involves(b.row, q.staffIDs) {
			continue
		}
		if filter.attachedStaffID != "" {
			for i := range b.row.OnCall {
				if b.row.OnCall[i].StaffID != filter.attachedStaffID {
					b.row.OnCall[i].AtOnce = nil
				}
			}
		}
		resp.Windows = append(resp.Windows, b.row)
	}
	if len(resp.Windows) == 0 && !q.coverNeeded {
		resp.NextBirth = nextBirthAfter(engagements, q)
	}
	for _, n := range noWindow {
		if q.coverNeeded || (q.staffIDs != nil && !slices.ContainsFunc(n.Doulas, func(s StaffReference) bool { return slices.Contains(q.staffIDs, s.StaffID) })) {
			continue
		}
		resp.NoWindow = append(resp.NoWindow, n)
	}
	slices.SortFunc(resp.NoWindow, func(a, b NoWindowRow) int {
		return cmp.Or(cmp.Compare(a.ClientName, b.ClientName), cmp.Compare(a.EngagementID, b.EngagementID))
	})
	return resp, nil
}

// nextBirthAfter is the birth whose on-call days start soonest after the
// range, among the Engagements the reader may read and, under staffId, those
// one of those Doulas is attached to. Nil when none starts later.
func nextBirthAfter(engagements []engagementOnCall, q rosterQuery) *NextBirth {
	var next *NextBirth
	for _, e := range engagements {
		if e.window == nil {
			continue
		}
		start := e.window.Start
		if q.staffIDs != nil {
			start = ""
			for _, d := range e.doulas {
				if !slices.Contains(q.staffIDs, d.staffID) {
					continue
				}
				if own := firstStartAfter(e.window.Held(d.stretches), q.rng.End); own != "" && (start == "" || own < start) {
					start = own
				}
			}
		}
		if start <= q.rng.End {
			continue
		}
		candidate := &NextBirth{EngagementID: e.id, ClientName: e.clientName, From: start}
		if next == nil || cmp.Or(cmp.Compare(candidate.From, next.From), cmp.Compare(candidate.ClientName, next.ClientName), cmp.Compare(candidate.EngagementID, next.EngagementID)) < 0 {
			next = candidate
		}
	}
	return next
}

func firstStartAfter(days []Window, day string) string {
	for _, d := range days {
		if d.Start > day {
			return d.Start
		}
	}
	return ""
}

func staffRefs(doulas []attachedDoula) []StaffReference {
	out := []StaffReference{}
	for _, d := range doulas {
		out = append(out, StaffReference{StaffID: d.staffID, Name: d.name})
	}
	return out
}

// involves reports whether staffID is on call for the row in the range, or
// covers one of its gaps.
func involves(row RosterWindow, staffIDs []string) bool {
	for _, d := range row.OnCall {
		if slices.Contains(staffIDs, d.StaffID) {
			return true
		}
	}
	for _, g := range row.Gaps {
		if g.CoveringStaffID != nil && slices.Contains(staffIDs, *g.CoveringStaffID) {
			return true
		}
	}
	return false
}

// compareRows is the roster's order: births that include tonight first,
// those with nobody holding tonight ahead of the rest, then due date ascending with none last, then Client name, then id. Under
// order=cover the births needing cover come before all of that.
func compareRows(a, b RosterWindow, byCover bool) int {
	if byCover {
		if c := cmp.Compare(rank(!a.Uncovered), rank(!b.Uncovered)); c != 0 {
			return c
		}
	}
	return cmp.Or(
		cmp.Compare(rank(a.Tonight == nil), rank(b.Tonight == nil)),
		cmp.Compare(rank(!nobodyTonight(a)), rank(!nobodyTonight(b))),
		compareDue(a.DueDate, b.DueDate),
		cmp.Compare(a.ClientName, b.ClientName),
		cmp.Compare(a.EngagementID, b.EngagementID),
	)
}

func nobodyTonight(r RosterWindow) bool {
	return r.Tonight != nil && r.Tonight.IsNobody
}

func rank(later bool) int {
	if later {
		return 1
	}
	return 0
}

func compareDue(a, b *string) int {
	switch {
	case a == nil && b == nil:
		return 0
	case a == nil:
		return 1
	case b == nil:
		return -1
	}
	return cmp.Compare(*a, *b)
}

// rosterWindow is one live Engagement's row: the Doulas on call for some
// part of the range, its gaps, its holes, and who holds it tonight. The
// map beside it is each attached Doula's effective days, whether or not
// they reach the range.
func rosterWindow(e engagementOnCall, q rosterQuery, clk practicetimezone.OnCallClock, loaded []Gap) (RosterWindow, map[string][]Window) {
	row := RosterWindow{
		EngagementID: e.id,
		ClientID:     e.clientID,
		ClientName:   e.clientName,
		DueDate:      e.dueDate,
		Window:       *e.window,
		OwnStart:     e.ownStart,
		NoDoula:      e.noDoula,
		OnCall:       []RosterOnCall{},
		Gaps:         gapsWithin(loaded, *e.window, clk),
	}

	var effectives []Window
	effective := map[string][]Window{}
	for _, d := range e.doulas {
		held := e.window.Held(d.stretches)
		effectives = append(effectives, held...)
		effective[d.staffID] = held
		if inRange := meeting(held, q.rng); len(inRange) > 0 {
			row.OnCall = append(row.OnCall, RosterOnCall{
				StaffID:  d.staffID,
				Name:     d.name,
				Days:     inRange,
				Narrowed: len(d.stretches) > 0,
			})
		}
	}

	row.UnstaffedDays = UnstaffedDays(Window{Start: max(e.window.Start, q.today), End: e.window.End}, q.rng, effectives)
	if row.UnstaffedDays == nil {
		row.UnstaffedDays = []Window{}
	}
	row.Uncovered = len(row.UnstaffedDays) > 0
	for _, g := range row.Gaps {
		if g.CoveringStaffID == nil && holds(effective[g.StaffID], daysOf(g.StartsAt, g.EndsAt, clk)) {
			row.Uncovered = true
		}
	}
	row.Tonight = tonightOf(e, q, clk, row.Gaps)
	return row, effective
}

// daysOf is the on-call days a half-open instant range touches.
func daysOf(from, to time.Time, clk practicetimezone.OnCallClock) Window {
	return Window{
		Start: string(clk.DayOf(from)),
		End:   string(clk.DayOf(to.Add(-time.Nanosecond))),
	}
}

// gapsWithin keeps the gaps that overlap the birth's own days, without the
// reason: the roster draws none, so it sends none. A gap left outside the
// days after the rule moved is not cleared, only not shown here.
func gapsWithin(gaps []Gap, w Window, clk practicetimezone.OnCallClock) []Gap {
	from, to := w.Bounds(clk)
	out := []Gap{}
	for _, g := range gaps {
		if g.StartsAt.Before(to) && g.EndsAt.After(from) {
			g.Reason = nil
			out = append(out, g)
		}
	}
	return out
}

// tonightOf says who holds the birth for the rest of the on-call day,
// or nil where today is outside the range or the birth's days. A Doula
// with a gap in force before the day ends does not hold it; the Doula
// covering that gap does, even where her own days do not reach today.
func tonightOf(e engagementOnCall, q rosterQuery, clk practicetimezone.OnCallClock, gaps []Gap) *Tonight {
	if !q.includesToday() || q.today < e.window.Start || q.today > e.window.End {
		return nil
	}
	t := &Tonight{Holders: []Holder{}}
	endOfDay := clk.End(practicetimezone.Day(q.today))
	index := map[string]int{}
	add := func(id, name string, coveringFor *string) {
		if i, ok := index[id]; ok {
			if coveringFor != nil && t.Holders[i].CoveringFor == nil {
				t.Holders[i].CoveringFor = coveringFor
			}
			return
		}
		index[id] = len(t.Holders)
		t.Holders = append(t.Holders, Holder{StaffID: id, Name: name, CoveringFor: coveringFor})
	}
	for _, d := range e.doulas {
		if !holds(e.window.Held(d.stretches), Window{Start: q.today, End: q.today}) {
			continue
		}
		cannotBeReached := false
		for _, g := range gaps {
			if g.StaffID != d.staffID || !g.StartsAt.Before(endOfDay) || !g.EndsAt.After(q.now) {
				continue
			}
			cannotBeReached = true
			if g.CoveringStaffID != nil {
				name := d.name
				add(*g.CoveringStaffID, *g.CoveringStaffName, &name)
			}
		}
		if !cannotBeReached {
			add(d.staffID, d.name, nil)
		}
	}
	t.IsNobody = len(t.Holders) == 0
	return t
}

// markAtOnce finds, per Doula, every pair of births whose days she is on
// call for at once inside rng, writes the other birth onto each row's
// entry for her, and returns the pairs by Doula.
func markAtOnce(built []builtRow, rng Window, today string) map[string][]DoulaAtOnce {
	type stay struct {
		row  int
		days Window
	}
	stays := map[string][]stay{}
	for i, b := range built {
		for staffID, held := range b.effective {
			for _, days := range meeting(held, rng) {
				stays[staffID] = append(stays[staffID], stay{row: i, days: Window{Start: max(days.Start, today), End: days.End}})
			}
		}
	}

	out := map[string][]DoulaAtOnce{}
	for staffID, list := range stays {
		for a := range list {
			for b := a + 1; b < len(list); b++ {
				days, ok := intersect(list[a].days, list[b].days)
				if !ok {
					continue
				}
				first, second := built[list[a].row].row, built[list[b].row].row
				out[staffID] = append(out[staffID], DoulaAtOnce{Days: days, EngagementIDs: []string{first.EngagementID, second.EngagementID}})
				addAtOnce(&built[list[a].row].row, staffID, second, days)
				addAtOnce(&built[list[b].row].row, staffID, first, days)
			}
		}
	}
	return out
}

func addAtOnce(row *RosterWindow, staffID string, other RosterWindow, days Window) {
	for i := range row.OnCall {
		if row.OnCall[i].StaffID == staffID {
			row.OnCall[i].AtOnce = append(row.OnCall[i].AtOnce, AtOnceBirth{EngagementID: other.EngagementID, ClientName: other.ClientName, Days: days})
		}
	}
}

func intersect(a, b Window) (Window, bool) {
	out := Window{Start: max(a.Start, b.Start), End: min(a.End, b.End)}
	return out, out.Start <= out.End
}

// rosterDoulas lists the Doulas the reader may know and what each does in
// the range. A reader with ambient reach holds every Doula at the
// Practice; a contractor holds only those on one of her births (visible)
// that has days in the range, each described by those births alone, and
// none of their overlaps.
func rosterDoulas(ctx context.Context, tx *sql.Tx, practiceID string, built []builtRow, atOnce map[string][]DoulaAtOnce, attachedStaffID string, visible map[string]bool) ([]RosterDoula, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT s.id, s.name
		   FROM practice_memberships pm
		   JOIN staff s ON s.id = pm.staff_id
		  WHERE pm.practice_id = $1 AND 'doula' = ANY(pm.roles)
		  ORDER BY s.last_name, s.first_name, s.id`,
		practiceID,
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("oncall: list roster doulas: %w", err)
	}
	defer func() { _ = rows.Close() }()

	byID := map[string]*RosterDoula{}
	var order []string
	for rows.Next() {
		d := &RosterDoula{Births: []DoulaBirth{}, Unreachable: []Unreachable{}}
		if err := rows.Scan(&d.StaffID, &d.Name); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("oncall: scan roster doula: %w", err)
		}
		if attachedStaffID != "" && !visible[d.StaffID] {
			continue
		}
		byID[d.StaffID] = d
		order = append(order, d.StaffID)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("oncall: iterate roster doulas: %w", err)
	}

	for _, b := range built {
		seen := map[string]bool{}
		for _, o := range b.row.OnCall {
			if d, ok := byID[o.StaffID]; ok {
				d.Births = append(d.Births, DoulaBirth{EngagementID: b.row.EngagementID, ClientName: b.row.ClientName})
				seen[o.StaffID] = true
			}
		}
		for _, g := range b.row.Gaps {
			if d, ok := byID[g.StaffID]; ok {
				d.Unreachable = append(d.Unreachable, Unreachable{
					GapID: g.ID, EngagementID: g.EngagementID, ClientName: b.row.ClientName,
					StartsAt: g.StartsAt, EndsAt: g.EndsAt, IsCovered: g.CoveringStaffID != nil,
				})
			}
			if g.CoveringStaffID == nil || seen[*g.CoveringStaffID] {
				continue
			}
			if d, ok := byID[*g.CoveringStaffID]; ok {
				d.Births = append(d.Births, DoulaBirth{EngagementID: b.row.EngagementID, ClientName: b.row.ClientName, Covering: true})
				seen[*g.CoveringStaffID] = true
			}
		}
		if b.row.Tonight != nil {
			for _, h := range b.row.Tonight.Holders {
				if d, ok := byID[h.StaffID]; ok {
					d.IsOnCallTonight = true
				}
			}
		}
	}

	out := make([]RosterDoula, 0, len(order))
	for _, id := range order {
		d := byID[id]
		if attachedStaffID != "" && id != attachedStaffID && len(d.Births) == 0 {
			continue
		}
		slices.SortFunc(d.Unreachable, func(a, b Unreachable) int {
			return cmp.Or(a.StartsAt.Compare(b.StartsAt), cmp.Compare(a.GapID, b.GapID))
		})
		if attachedStaffID == "" || id == attachedStaffID {
			d.AtOnce = atOnce[id]
		}
		out = append(out, *d)
	}
	return out, nil
}
