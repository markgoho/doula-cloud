package oncall_test

import (
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/oncall"
)

// takes is staffID's own yes to the days from first to last.
func (e *env) takes(staffID, first, last string, wasOnBirth bool) {
	e.T.Helper()
	tx, err := e.DB.Admin.BeginTx(e.T.Context(), nil)
	if err != nil {
		e.T.Fatalf("begin: %v", err)
	}
	defer func() { _ = tx.Rollback() }()
	taken := oncall.Taken{
		PracticeID: e.Practice.ID, EngagementID: e.Birth.ID, StaffID: staffID, ActorStaffID: staffID,
		Days: oncall.Window{Start: first, End: last}, WasOnBirth: wasOnBirth,
	}
	if err := taken.Take(clock.Into(e.T.Context(), func() time.Time { return sceneNow }), tx); err != nil {
		e.T.Fatalf("take: %v", err)
	}
	if err := tx.Commit(); err != nil {
		e.T.Fatalf("commit: %v", err)
	}
}

func (e *env) requireOnCall(staffID string, want ...oncall.Window) {
	e.T.Helper()
	if got := e.panelDoula(staffID).OnCall; !slices.Equal(got, want) {
		e.T.Fatalf("on call = %v, want %v", got, want)
	}
}

func TestTaken_PutsTheDoulaOnCallForThoseDaysOnly(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()

	e.takes(backup.ID, octTwelfth, octFifteen, false)

	e.requireOnCall(backup.ID, oncall.Window{Start: octTwelfth, End: octFifteen})
	if got := e.activityActors("on_call_narrowing_changed"); !slices.Equal(got, []string{backup.ID}) {
		t.Fatalf("days changed by %v, want the Doula who said yes", got)
	}
}

func TestTaken_AddsToTheDaysTheDoulaHolds(t *testing.T) {
	for _, tc := range []struct {
		name        string
		first, last string
		want        []oncall.Window
	}{
		{"beside them", octTwenty, octTwentyTwo, []oncall.Window{{Start: octThirteen, End: octFifteen}, {Start: octTwenty, End: octTwentyTwo}}},
		{"over their start", octTwelfth, octThirteen, []oncall.Window{{Start: octTwelfth, End: octFifteen}}},
		{"over their end", octFifteen, octTwenty, []oncall.Window{{Start: octThirteen, End: octTwenty}}},
		{"inside them", octThirteen, octFifteen, []oncall.Window{{Start: octThirteen, End: octFifteen}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)
			backup := e.backup()
			e.narrow(backup.ID, oncall.Stretch{From: new(octThirteen), To: new(octFifteen)})

			e.takes(backup.ID, tc.first, tc.last, true)

			e.requireOnCall(backup.ID, tc.want...)
		})
	}
}

func TestTaken_NeverNarrowsADoulaOnCallForTheWholeBirth(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()

	e.takes(backup.ID, octTwelfth, octFifteen, true)

	e.requireOnCall(backup.ID, oncall.Window{Start: windowStart, End: windowEnd})
}

func TestTaken_NamesTheDoulaAsCoverOnTheTimeAwayInsideTheDays(t *testing.T) {
	day := func(d, hour int) time.Time { return time.Date(2026, time.October, d, hour, 0, 0, 0, time.UTC) }
	e := newEnv(t)
	backup := e.backup()
	away := func(who fixture.StaffRecord, from, to time.Time) string {
		return e.recordGap(e.SignedIn, oncall.GapRequest{StaffID: who.ID, StartsAt: &from, EndsAt: &to}).ID
	}
	inside := away(e.Doula, day(12, 18), day(14, 18))
	tooLong := away(e.Doula, day(15, 18), day(20, 18))
	own := away(backup, day(13, 18), day(14, 6))
	over := away(e.Doula, day(12, 13), day(12, 17))
	e.Exec(`UPDATE engagement_coverage_gaps SET starts_at = $2, ends_at = $3 WHERE id = $1`, over, sceneNow.Add(-2*time.Hour), sceneNow.Add(-time.Hour))

	e.takes(backup.ID, octTwelfth, octFifteen, false)

	for id, want := range map[string]int{inside: 1, tooLong: 0, own: 0, over: 0} {
		if n := e.count(`SELECT count(*) FROM engagement_coverage_gaps WHERE id = $1 AND covering_staff_id = $2`, id, backup.ID); n != want {
			t.Errorf("gap %s covered = %d, want %d", id, n, want)
		}
	}
	if got := e.activityActors("coverage_gap_updated"); !slices.Equal(got, []string{backup.ID}) {
		t.Fatalf("cover named by %v, want the Doula who said yes, once", got)
	}
}
