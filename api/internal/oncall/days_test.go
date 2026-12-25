package oncall_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const narrowingChanged = "on_call_narrowing_changed"

func (e *env) saveDays(doulas ...oncall.DoulaDays) {
	e.T.Helper()
	saved := reqtest.Expect[oncall.DaysResponse](e.T, http.MethodPut, e.daysURL(), http.StatusOK, e.SignedIn, reqtest.JSON(oncall.DaysRequest{Doulas: doulas}))
	if len(saved.Doulas) != len(doulas) {
		e.T.Fatalf("saved = %+v, want each of the %d Doulas sent", saved, len(doulas))
	}
}

func (e *env) narrow(staffID string, stretches ...oncall.Stretch) {
	e.T.Helper()
	e.saveDays(oncall.DoulaDays{StaffID: staffID, Stretches: stretches})
}

func (e *env) panelDoula(staffID string) oncall.EngagementDoula {
	e.T.Helper()
	doulas := e.panel().Doulas
	i := slices.IndexFunc(doulas, func(d oncall.EngagementDoula) bool { return d.StaffID == staffID })
	if i < 0 {
		e.T.Fatalf("doulas = %+v, want %s among them", doulas, staffID)
	}
	return doulas[i]
}

func dayAfter(day string, by int) string {
	d, err := time.Parse(time.DateOnly, day)
	if err != nil {
		panic(err)
	}
	return d.AddDate(0, 0, by).Format(time.DateOnly)
}

func oneDay(day string) oncall.Stretch { return oncall.Stretch{From: &day, To: &day} }

// alternate gives the two Doulas every other day from first to last.
func (e *env) alternate(first, last string, starts, other fixture.StaffRecord) {
	e.T.Helper()
	turns := [2][]oncall.Stretch{}
	for i := 0; dayAfter(first, i) <= last; i++ {
		turns[i%2] = append(turns[i%2], oneDay(dayAfter(first, i)))
	}
	e.saveDays(oncall.DoulaDays{StaffID: starts.ID, Stretches: turns[0]}, oncall.DoulaDays{StaffID: other.ID, Stretches: turns[1]})
}

func TestDays_TwoDoulasAlternateOverTheWholeWindow(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()
	e.alternate(windowStart, windowEnd, e.Doula, backup)

	mine, theirs := e.panelDoula(e.Doula.ID), e.panelDoula(backup.ID)
	if len(mine.OnCall) != 18 || len(theirs.OnCall) != 18 {
		t.Fatalf("on-call runs = %d and %d, want 18 each of 36 days", len(mine.OnCall), len(theirs.OnCall))
	}
	if mine.OnCall[0] != (oncall.Window{Start: windowStart, End: windowStart}) || theirs.OnCall[17] != (oncall.Window{Start: windowEnd, End: windowEnd}) {
		t.Errorf("first and last = %+v, %+v, want the window's own edges", mine.OnCall[0], theirs.OnCall[17])
	}

	row := e.roster(octTwelfth, octFifteen).Windows[0]
	if row.Uncovered || len(row.UnstaffedDays) != 0 {
		t.Errorf("row = %+v, want no uncovered day", row)
	}
	if len(row.OnCall) != 2 || len(row.OnCall[0].Days) != 2 || !row.OnCall[0].Narrowed {
		t.Errorf("on call = %+v, want one entry for each Doula with the two days each holds", row.OnCall)
	}
	if actors := e.activityActors(narrowingChanged); !slices.Equal(actors, []string{e.Staff.ID, e.Staff.ID}) {
		t.Errorf("activity actors = %v, want the Owner once for each Doula", actors)
	}
}

func TestDays_ADayTakenOutOfAnAlternationIsUncovered(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()
	e.alternate(windowStart, windowEnd, e.Doula, backup)
	kept := slices.DeleteFunc(e.panelDoula(e.Doula.ID).Stretches, func(s oncall.Stretch) bool { return *s.From == octThirteen })
	e.narrow(e.Doula.ID, kept...)

	row := e.roster(octFirst, octLast).Windows[0]

	if !row.Uncovered || !slices.Equal(row.UnstaffedDays, []oncall.Window{{Start: octThirteen, End: octThirteen}}) {
		t.Errorf("row = %+v, want only the 13th uncovered", row)
	}
}

func TestDays_TonightAndTheNextBirthReadEveryStretch(t *testing.T) {
	e := newEnv(t, dueOn(octEighth))
	backup := e.backup()
	e.alternate(octFirst, "2026-10-22", backup, e.Doula)

	if tonight := e.panel().Tonight; tonight == nil || len(tonight.Holders) != 1 || tonight.Holders[0].StaffID != backup.ID {
		t.Errorf("tonight = %+v, want the backup alone", tonight)
	}

	got := e.rosterQuery("?from=" + octFirst + "&to=" + octFirst + "&staffId=" + e.Doula.ID)
	if len(got.Windows) != 0 || got.NextBirth == nil || got.NextBirth.From != octSecond {
		t.Errorf("windows = %+v, next = %+v, want none tonight and the birth again on the 2nd", got.Windows, got.NextBirth)
	}

	last := e.rosterQuery("?from=2026-10-22&to=2026-10-22&staffId=" + backup.ID)
	if len(last.Windows) != 0 || last.NextBirth != nil {
		t.Errorf("windows = %+v, next = %+v, want nothing after the last day", last.Windows, last.NextBirth)
	}
}

func TestDays_TwoBirthsAreAtOnceOnlyOnTheDaysTheyShare(t *testing.T) {
	e := newEnv(t)
	second := e.birthDue("Bea Both", birthDue, e.Doula)
	e.narrow(e.Doula.ID, oneDay(octTwelfth), oneDay(octFifteen))

	row := rowOf(t, e.roster(octFirst, octLast), e.Birth.ID)

	want := []oncall.Window{{Start: octTwelfth, End: octTwelfth}, {Start: octFifteen, End: octFifteen}}
	var got []oncall.Window
	for _, a := range row.OnCall[0].AtOnce {
		if a.EngagementID != second.ID {
			t.Errorf("at once with %s, want %s", a.EngagementID, second.ID)
		}
		got = append(got, a.Days)
	}
	slices.SortFunc(got, func(a, b oncall.Window) int { return strings.Compare(a.Start, b.Start) })
	if !slices.Equal(got, want) {
		t.Errorf("at once = %+v, want %+v", got, want)
	}
}

func TestDays_AGapOnAnotherDoulasDayNeedsNoCover(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()
	e.alternate(windowStart, windowEnd, e.Doula, backup)
	offDay := time.Date(2026, 10, 12, 14, 0, 0, 0, time.UTC)
	onDay := offDay.AddDate(0, 0, 1)
	gap := func(starts time.Time) oncall.GapRequest {
		ends := starts.Add(2 * time.Hour)
		return oncall.GapRequest{StaffID: e.Doula.ID, StartsAt: &starts, EndsAt: &ends}
	}
	e.forgetNudges()

	e.recordGap(e.SignedIn, gap(offDay))
	if e.nudges() != 0 || e.roster(octFirst, octLast).Windows[0].Uncovered {
		t.Fatalf("nudges = %d, want no notice and no uncovered birth for a day she is not on call", e.nudges())
	}

	e.recordGap(e.SignedIn, gap(onDay))
	if e.nudges() != 1 || !e.roster(octFirst, octLast).Windows[0].Uncovered {
		t.Fatalf("nudges = %d, want one notice and an uncovered birth for her own day", e.nudges())
	}
}

func TestDays_ATimeAwayOverSeveralStretchesIsOneGapFromTheFirstToTheLast(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()
	e.alternate(windowStart, windowEnd, e.Doula, backup)
	from := time.Date(2026, 10, 12, 12, 0, 0, 0, time.UTC)
	to := time.Date(2026, 10, 17, 12, 0, 0, 0, time.UTC)

	got := reqtest.Expect[oncall.GapPreview](t, http.MethodGet, e.previewURL(e.Doula.ID, from, to), http.StatusOK, e.SignedIn)

	if len(got.Births) != 1 || !got.Births[0].Times[0].StartsAt.Equal(from.AddDate(0, 0, 1)) || !got.Births[0].Times[0].EndsAt.Equal(to.AddDate(0, 0, -1)) {
		t.Errorf("births = %+v, want one from the 13th to the end of the 15th", got.Births)
	}
}

func TestDays_AMovedDueDateKeepsTheStretchesAndLeavesTheNewDaysUncovered(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()
	e.alternate(windowStart, windowEnd, e.Doula, backup)
	stored := e.panelDoula(e.Doula.ID).Stretches

	e.Exec(`UPDATE engagements SET due_date = date '2026-10-30' + 14 WHERE id = $1`, e.Birth.ID)
	moved := e.panelDoula(e.Doula.ID)
	if !slices.EqualFunc(moved.Stretches, stored, func(a, b oncall.Stretch) bool { return *a.From == *b.From && *a.To == *b.To }) {
		t.Errorf("stretches = %d, want all %d kept", len(moved.Stretches), len(stored))
	}
	if first := moved.OnCall[0]; first.Start != "2026-10-23" {
		t.Errorf("first on-call day = %s, want the window's new first day", first.Start)
	}
	row := e.roster(windowEnd, "2026-11-30").Windows[0]
	if !row.Uncovered || !slices.Equal(row.UnstaffedDays, []oncall.Window{{Start: "2026-11-14", End: "2026-11-27"}}) {
		t.Errorf("uncovered days = %+v, want the two weeks the window gained", row.UnstaffedDays)
	}

	e.Exec(`UPDATE engagements SET due_date = '2026-10-30' WHERE id = $1`, e.Birth.ID)
	if back := e.panelDoula(e.Doula.ID); len(back.OnCall) != len(stored) {
		t.Errorf("on-call runs = %d, want %d again once the date moves back", len(back.OnCall), len(stored))
	}
}

func TestDays_AreReplacedClearedAndLeftAloneWhenNothingChanged(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()
	blank := ""
	e.narrow(e.Doula.ID, oncall.Stretch{From: new(octTwentyThree), To: &blank}, oncall.Stretch{From: &blank, To: new(octTwelfth)})

	got := e.panelDoula(e.Doula.ID)
	want := []oncall.Window{{Start: windowStart, End: octTwelfth}, {Start: octTwentyThree, End: windowEnd}}
	if !slices.Equal(got.OnCall, want) || got.Stretches[0].From != nil || got.Stretches[1].To != nil {
		t.Fatalf("doula = %+v, want %+v with both open ends kept open", got, want)
	}

	e.narrow(e.Doula.ID, got.Stretches...)
	if n := len(e.activityActors(narrowingChanged)); n != 1 {
		t.Errorf("activity entries = %d, want 1: the same days again record nothing", n)
	}
	if other := e.panelDoula(backup.ID); len(other.Stretches) != 0 {
		t.Errorf("backup = %+v, want a Doula the body does not name left alone", other)
	}

	e.narrow(e.Doula.ID)
	if cleared := e.panelDoula(e.Doula.ID); len(cleared.Stretches) != 0 || !slices.Equal(cleared.OnCall, []oncall.Window{{Start: windowStart, End: windowEnd}}) {
		t.Errorf("cleared = %+v, want the whole window", cleared)
	}
	diff := testdb.Scalar[string](t, e.DB.Admin, `SELECT diff::text FROM activity WHERE action = $1 ORDER BY created_at DESC, id DESC LIMIT 1`, narrowingChanged)
	if !strings.Contains(diff, octTwelfth) || !strings.Contains(diff, e.Doula.ID) {
		t.Errorf("diff = %s, want the Doula and the days from before", diff)
	}
}

func TestDays_RefusesWhatItShouldAndSavesNoneOfIt(t *testing.T) {
	e := newEnv(t)
	stranger := e.stranger()
	early, late, junk := octTwelfth, octTwenty, "next week"
	good := oncall.DoulaDays{StaffID: e.Doula.ID, Stretches: []oncall.Stretch{oneDay(octFifteen)}}
	mine := func(stretches ...oncall.Stretch) []oncall.DoulaDays {
		return []oncall.DoulaDays{{StaffID: e.Doula.ID, Stretches: stretches}}
	}

	tests := []struct {
		name   string
		who    reqtest.Option
		doulas []oncall.DoulaDays
		status int
		field  string
		want   string
	}{
		{"it ends before it starts", e.SignedIn, mine(oncall.Stretch{From: &late, To: &early}), http.StatusBadRequest, "doulas[0].stretches[0].to", oncall.MsgDaysOrder},
		{"it is not a date", e.SignedIn, mine(oneDay(early), oncall.Stretch{From: &late, To: &junk}), http.StatusBadRequest, "doulas[0].stretches[1].to", oncall.MsgDayMalformed},
		{"it has no day at all", e.SignedIn, mine(oncall.Stretch{}), http.StatusBadRequest, "doulas[0].stretches[0].from", oncall.MsgDayNeeded},
		{"two share a day", e.SignedIn, mine(oncall.Stretch{From: &early, To: &late}, oncall.Stretch{From: &late}), http.StatusBadRequest, "doulas[0].stretches[1].from", oncall.MsgStretchOverlap},
		{"a Doula is named twice", e.SignedIn, []oncall.DoulaDays{good, good}, http.StatusBadRequest, "doulas[1].staffId", oncall.MsgDoulaTwice},
		{"nobody is named", e.SignedIn, nil, http.StatusBadRequest, "doulas", oncall.MsgDoulaNeeded},
		{"one Doula is not on the birth", e.SignedIn, []oncall.DoulaDays{good, {StaffID: stranger.ID}}, http.StatusNotFound, "", ""},
		{"a Staff id is not a uuid", e.SignedIn, []oncall.DoulaDays{good, {StaffID: "nope"}}, http.StatusNotFound, "", ""},
		{"a Doula may not set anyone's days", e.As(e.Doula), []oncall.DoulaDays{good}, http.StatusForbidden, "", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := reqtest.Expect[refusal](t, http.MethodPut, e.daysURL(), tt.status, tt.who, reqtest.JSON(oncall.DaysRequest{Doulas: tt.doulas}))
			if tt.field != "" && got.Details[tt.field] != tt.want {
				t.Errorf("details = %v, want %q under %q", got.Details, tt.want, tt.field)
			}
			if n := e.count(`SELECT count(*) FROM on_call_stretches`); n != 0 {
				t.Errorf("stretches stored = %d, want none", n)
			}
		})
	}
}

func TestDays_AnotherPracticesBirthIsNotFound(t *testing.T) {
	e := newEnv(t)
	other := newEnv(t, practiceNamed("Another Practice"))
	body := oncall.DaysRequest{Doulas: []oncall.DoulaDays{{StaffID: other.Doula.ID, Stretches: []oncall.Stretch{oneDay(octFifteen)}}}}

	reqtest.ExpectStatus(t, http.MethodPut, e.PracticeURL("/engagements/"+other.Birth.ID+"/on-call-days"), http.StatusNotFound, e.SignedIn, reqtest.JSON(body))
}

func TestStretches_TheDatabaseHoldsTheRules(t *testing.T) {
	e := newEnv(t)
	backup := e.backup()
	insert := func(staffID, first, last string) error {
		_, err := e.DB.Admin.ExecContext(t.Context(),
			`INSERT INTO on_call_stretches (practice_id, attachment_id, first_day, last_day)
			 SELECT $1, id, NULLIF($3, '')::date, NULLIF($4, '')::date FROM engagement_attachments WHERE staff_id = $2`,
			e.Practice.ID, staffID, first, last)
		return err //nolint:wrapcheck // the test reads the constraint the database names
	}
	if err := insert(e.Doula.ID, octTwelfth, octTwenty); err != nil {
		t.Fatal(err)
	}

	tests := []struct {
		name, staffID, first, last, constraint string
	}{
		{"a shared day", e.Doula.ID, octTwenty, octTwentyTwo, "on_call_stretches_never_overlap"},
		{"an open end over it", e.Doula.ID, "", octTwelfth, "on_call_stretches_never_overlap"},
		{"backward days", e.Doula.ID, octLast, octTwentyThree, "on_call_stretches_order"},
		{"no day", e.Doula.ID, "", "", "on_call_stretches_has_a_day"},
		{"the next day", e.Doula.ID, "2026-10-21", octTwentyTwo, ""},
		{"the same days for another Doula", backup.ID, octTwelfth, octTwenty, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := insert(tt.staffID, tt.first, tt.last)
			if tt.constraint == "" {
				if err != nil {
					t.Fatalf("err = %v, want it stored", err)
				}
				return
			}
			if err == nil || !strings.Contains(err.Error(), tt.constraint) {
				t.Fatalf("err = %v, want %s", err, tt.constraint)
			}
		})
	}
}
