package oncall_test

import (
	"context"
	"net/http"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const fieldChangesAt = "changesAt"

// alternatingFrom is a birth on call from first whose two Doulas take every
// other day, the primary first, so each night is one Doula's alone.
func alternatingFrom(t *testing.T, first string) (*env, fixture.StaffRecord) {
	t.Helper()
	e := newEnv(t, dueOn(dayAfter(first, 21)))
	backup := e.backup()
	e.alternate(first, dayAfter(first, 9), e.Doula, backup)
	return e, backup
}

// moveTo moves the request clock to at and keeps the sign-in good there.
func (e *env) moveTo(at time.Time) {
	e.T.Helper()
	e.MoveClockTo(at)
	e.Exec(`UPDATE sessions SET expires_at = $1`, at.Add(time.Hour))
}

// expectHolder checks every reader of who is on call names who, on day.
func (e *env) expectHolder(t *testing.T, at time.Time, day string, who fixture.StaffRecord) {
	t.Helper()
	e.moveTo(at)

	roster := e.rosterQuery("")
	if roster.Today != day || roster.From != day {
		t.Errorf("%s: roster today = %s from %s, want %s", at, roster.Today, roster.From, day)
	}
	row := rowOf(t, roster, e.Birth.ID)
	if row.Tonight == nil || len(row.Tonight.Holders) != 1 || row.Tonight.Holders[0].StaffID != who.ID {
		t.Errorf("%s: roster tonight = %+v, want %s", at, row.Tonight, who.Name)
	}
	if !doulaOf(t, roster, who.ID).IsOnCallTonight {
		t.Errorf("%s: %s is not on call tonight in the roster's Doulas", at, who.Name)
	}

	panel := e.panel()
	if panel.Tonight == nil || len(panel.Tonight.Holders) != 1 || panel.Tonight.Holders[0].StaffID != who.ID {
		t.Errorf("%s: panel tonight = %+v, want %s", at, panel.Tonight, who.Name)
	}

	ctx := clock.Into(context.Background(), func() time.Time { return at })
	_, tonight, err := oncall.EngagementGlance(ctx, e.DB.BeginAdmin(t), e.Practice.ID, e.Birth.ID)
	if err != nil {
		t.Fatal(err)
	}
	if tonight == nil || len(tonight.Holders) != 1 || tonight.Holders[0].StaffID != who.ID {
		t.Errorf("%s: glance tonight = %+v, want %s", at, tonight, who.Name)
	}
}

func TestChangeover_TheNightBelongsToTheDoulaWhoseDayItStartedOn(t *testing.T) {
	e, backup := alternatingFrom(t, octFirst)

	e.expectHolder(t, time.Date(2026, 10, 2, 1, 0, 0, 0, time.UTC), octFirst, e.Doula)
	e.expectHolder(t, time.Date(2026, 10, 2, 6, 0, 0, 0, time.UTC), octFirst, e.Doula)
	e.expectHolder(t, time.Date(2026, 10, 2, 11, 59, 59, 0, time.UTC), octFirst, e.Doula)
	e.expectHolder(t, time.Date(2026, 10, 2, 12, 0, 0, 0, time.UTC), octSecond, backup)
}

func TestChangeover_FollowsTheClocksWhenTheyChange(t *testing.T) {
	t.Run("the night they go back", func(t *testing.T) {
		e, backup := alternatingFrom(t, "2026-10-31")
		e.expectHolder(t, time.Date(2026, 11, 1, 12, 59, 59, 0, time.UTC), "2026-10-31", e.Doula)
		e.expectHolder(t, time.Date(2026, 11, 1, 13, 0, 0, 0, time.UTC), "2026-11-01", backup)
	})
	t.Run("the night they go forward", func(t *testing.T) {
		e, backup := alternatingFrom(t, "2027-03-13")
		e.expectHolder(t, time.Date(2027, 3, 14, 11, 59, 59, 0, time.UTC), "2027-03-13", e.Doula)
		e.expectHolder(t, time.Date(2027, 3, 14, 12, 0, 0, 0, time.UTC), "2027-03-14", backup)
	})
}

func TestChangeover_IsReadInThePracticesOwnZone(t *testing.T) {
	e, backup := alternatingFrom(t, octFirst)
	testdb.SetPracticeTimezone(t, e.DB, e.Practice.ID, "Pacific/Honolulu")
	settings := practiceSettings(oncall.StartGestationalWeek, 37, 14)
	settings.ChangesAt = "19:30"
	e.putSettings(settings)

	e.expectHolder(t, time.Date(2026, 10, 3, 5, 29, 0, 0, time.UTC), octFirst, e.Doula)
	e.expectHolder(t, time.Date(2026, 10, 3, 5, 30, 0, 0, time.UTC), octSecond, backup)
}

func TestChangeover_TheWindowsEdgesAndTimeAwayFollowIt(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()
	e.alternate(windowStart, windowEnd, e.Doula, backup)
	away := func(starts, ends time.Time) oncall.GapRequest {
		return oncall.GapRequest{StaffID: e.Doula.ID, StartsAt: &starts, EndsAt: &ends}
	}

	first := time.Date(2026, 10, 9, 12, 0, 0, 0, time.UTC)
	last := time.Date(2026, 11, 14, 13, 0, 0, 0, time.UTC)
	for name, req := range map[string]oncall.GapRequest{
		"before the first changeover": away(first.Add(-time.Minute), first.Add(time.Hour)),
		"after the last changeover":   away(last.Add(-time.Hour), last.Add(time.Minute)),
	} {
		got := reqtest.Expect[refusal](t, http.MethodPost, e.gapsURL(), http.StatusBadRequest, e.SignedIn,
			reqtest.Header("Idempotency-Key", name), reqtest.JSON(req))
		if got.Details["startsAt"] != oncall.MsgOutsideWindow {
			t.Errorf("%s: details = %v, want it outside the on-call days", name, got.Details)
		}
	}

	e.recordGap(e.SignedIn, away(time.Date(2026, 10, 13, 13, 0, 0, 0, time.UTC), time.Date(2026, 10, 13, 20, 0, 0, 0, time.UTC)))
	e.Exec(`UPDATE engagement_coverage_gaps SET cleared_at = now(), cleared_by = $1`, e.Staff.ID)

	e.recordGap(e.SignedIn, away(time.Date(2026, 10, 13, 5, 0, 0, 0, time.UTC), time.Date(2026, 10, 13, 10, 0, 0, 0, time.UTC)))
	if e.roster(octTwelfth, octThirteen).Windows[0].Uncovered {
		t.Error("time away early on the 13th is in the backup's night of the 12th, and reads as needing cover")
	}

	e.recordGap(e.SignedIn, away(time.Date(2026, 10, 14, 5, 0, 0, 0, time.UTC), time.Date(2026, 10, 14, 10, 0, 0, 0, time.UTC)))
	if !e.roster(octTwelfth, octThirteen).Windows[0].Uncovered {
		t.Error("time away early on the 14th is in her own night of the 13th, and does not need cover")
	}
}

func TestChangeover_ADoulaPutOnABirthAtTwoInTheMorningIsOnCallThatNight(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE practices SET on_call_start_rule = 'attachment_granted' WHERE id = $1`, e.Practice.ID)
	e.Exec(`UPDATE engagement_attachments SET attached_at = '2026-10-02T06:00:00Z' WHERE engagement_id = $1`, e.Birth.ID)

	e.expectHolder(t, time.Date(2026, 10, 2, 6, 5, 0, 0, time.UTC), octFirst, e.Doula)
}

func TestChangeover_YesterdaysNightIsStillADayToAskForUntilItEnds(t *testing.T) {
	e := newEnv(t, dueOn(octEighth))
	e.moveTo(time.Date(2026, 10, 2, 6, 0, 0, 0, time.UTC))
	if got := e.roster(octFirst, octFirst); len(got.Windows) != 1 {
		t.Errorf("windows = %+v, want the birth on the night still running", got.Windows)
	}

	e.moveTo(time.Date(2026, 10, 2, 12, 0, 0, 0, time.UTC))
	reqtest.ExpectStatus(t, http.MethodGet, e.rosterURL(octFirst, octFirst), http.StatusBadRequest, e.SignedIn)
}

func TestSettings_AnOwnerOrAnAdminSetsTheChangeoverAndItIsRecorded(t *testing.T) {
	e := newEnv(t)
	admin := e.Colleague(fixture.Admin())
	want := practiceSettings(oncall.StartGestationalWeek, 37, 14)
	want.ChangesAt = "07:30"

	put := reqtest.Expect[oncall.SettingsResponse](t, http.MethodPut, e.settingsURL(), http.StatusOK, e.As(admin), reqtest.JSON(want))

	if put.PracticeSettings != want || put.LastChanged == nil || put.LastChanged.StaffName != admin.Name || put.LastChanged.At.IsZero() {
		t.Errorf("put = %+v, want 7:30 AM and who set it when", put)
	}
	if got := e.settings(); got != want {
		t.Errorf("settings = %+v, want %+v", got, want)
	}
	recorded := testdb.Column[string](t, e.DB.Admin,
		`SELECT (diff #>> '{before,changesAt}') || ' ' || (diff #>> '{after,changesAt}') || ' ' || actor_staff_id
		   FROM activity WHERE subject_id = $1 AND action = $2`, e.Practice.ID, string(activity.ActionPracticeOnCallChanged))
	if !slices.Equal(recorded, []string{"08:00 07:30 " + admin.ID}) {
		t.Errorf("recorded = %v, want 08:00 to 07:30 by the Admin", recorded)
	}
}

func TestSettings_RefusesAChangeoverThatIsNotATimeAndADoulasWrite(t *testing.T) {
	e := newEnv(t)
	for _, at := range []string{"", "8:00", "24:00", "noon"} {
		body := practiceSettings(oncall.StartGestationalWeek, 37, 14)
		body.ChangesAt = at
		got := reqtest.Expect[refusal](t, http.MethodPut, e.settingsURL(), http.StatusBadRequest, e.SignedIn, reqtest.JSON(body))
		if len(got.Details) != 1 || got.Details[fieldChangesAt] != oncall.MsgChangeoverTime {
			t.Errorf("%q: details = %v, want only the time refused", at, got.Details)
		}
	}

	body := practiceSettings(oncall.StartGestationalWeek, 37, 14)
	body.ChangesAt = "07:00"
	reqtest.ExpectStatus(t, http.MethodPut, e.settingsURL(), http.StatusForbidden, e.As(e.Doula), reqtest.JSON(body))
	if got := e.settings().ChangesAt; got != "08:00" {
		t.Errorf("changes at %s after the refusals, want 08:00", got)
	}
}
