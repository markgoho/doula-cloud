package visit_test

import (
	"encoding/json/v2"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

func rfc3339(at time.Time) *string { return new(at.Format(time.RFC3339)) }

// planned is an hour of one day in UTC, far enough ahead of any clock
// that a Visit then has not happened.
func planned(hour int) time.Time { return time.Date(2028, 6, 1, hour, 0, 0, 0, time.UTC) }

func (e *env) setZone(name string) *time.Location {
	e.T.Helper()
	e.Exec(`UPDATE practices SET timezone = $1 WHERE id = $2`, name, e.Practice.ID)
	zone, err := time.LoadLocation(name)
	if err != nil {
		e.T.Fatalf("load %q: %v", name, err)
	}
	return zone
}

func (e *env) seedPlanned(engagementID, staffID string, start time.Time, end *time.Time) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at, scheduled_end_at) VALUES ($1, $2, $3, $4) RETURNING id`,
		engagementID, staffID, start, end)
}

func (e *env) lastDiff(action activity.EngagementAction) map[string]any {
	e.T.Helper()
	raw := testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT diff::text FROM activity WHERE subject_id = $1 AND action = $2 ORDER BY created_at DESC, id DESC LIMIT 1`,
		e.Engagement.ID, string(action))
	var diff map[string]any
	if err := json.Unmarshal([]byte(raw), &diff); err != nil {
		e.T.Fatalf("decode diff %s: %v", raw, err)
	}
	return diff
}

func requireInstant(t *testing.T, what string, got any, want time.Time) {
	t.Helper()
	text, ok := got.(string)
	if !ok {
		t.Fatalf("%s = %v, want %v", what, got, want)
	}
	if !parseRFC3339(t, text).Equal(want) {
		t.Fatalf("%s = %s, want %v", what, text, want)
	}
}

// A 10pm to 6am Visit is 7 hours on the night the clocks go forward and 9 on
// the night they go back, on the Practice's clock and not the server's.
func TestPlannedEnd_OvernightAcrossADaylightSavingChangeHasItsRealLength(t *testing.T) {
	for name, c := range map[string]struct {
		month time.Month
		day   int
		want  time.Duration
	}{
		"clocks go forward": {time.March, 13, 7 * time.Hour},
		"clocks go back":    {time.November, 6, 9 * time.Hour},
		"no change":         {time.June, 5, 8 * time.Hour},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, signedInAs(fixture.Doula()))
			zone := e.setZone("America/New_York")
			start := time.Date(2027, c.month, c.day, 22, 0, 0, 0, zone)
			end := time.Date(2027, c.month, c.day+1, 6, 0, 0, 0, zone)

			created := e.create(visit.CreateRequest{ScheduledAt: rfc3339(start.UTC()), ScheduledEndAt: rfc3339(end.UTC())})
			if created.ScheduledEndAt == nil {
				t.Fatal("created scheduledEndAt = nil")
			}
			moved := reqtest.Expect[visit.ScheduleResponse](t, http.MethodPatch, e.visitsURL("/"+created.VisitID+"/schedule"), http.StatusOK, e.SignedIn,
				reqtest.JSON(visit.ScheduleRequest{ScheduledAt: rfc3339(start), ScheduledEndAt: rfc3339(end)}))
			if moved.ScheduledEndAt == nil {
				t.Fatal("moved scheduledEndAt = nil")
			}

			held := allVisits(e.list(""))
			if len(held) != 1 || held[0].ScheduledEndAt == nil {
				t.Fatalf("list = %+v, want one Visit with an end", held)
			}
			for what, got := range map[string]time.Duration{
				"created": created.ScheduledEndAt.Sub(*created.ScheduledAt),
				"moved":   moved.ScheduledEndAt.Sub(*moved.ScheduledAt),
				"listed":  held[0].ScheduledEndAt.Sub(*held[0].ScheduledAt),
			} {
				if got != c.want {
					t.Errorf("%s length = %v, want %v", what, got, c.want)
				}
			}
			from, to := held[0].ScheduledAt.In(zone), held[0].ScheduledEndAt.In(zone)
			if from.Hour() != 22 || to.Hour() != 6 || to.Day() != c.day+1 {
				t.Errorf("on the Practice's clock = %v to %v, want 10pm to 6am the next day", from, to)
			}
		})
	}
}

// "Within a day" is the same clock time the next day in the Practice's zone:
// 25 hours on the night New York's clocks go back, 24 in Phoenix, which has no
// change.
func TestPlannedEnd_ADayIsTheOneInThePracticesZone(t *testing.T) {
	start := time.Date(2027, time.November, 6, 12, 0, 0, 0, time.UTC)
	request := visit.CreateRequest{ScheduledAt: rfc3339(start), ScheduledEndAt: rfc3339(start.Add(25 * time.Hour))}

	inPhoenix := newEnv(t, signedInAs(fixture.Doula()))
	inPhoenix.setZone("America/Phoenix")
	inPhoenix.refuseCreate(request, http.StatusBadRequest)

	inNewYork := newEnv(t, signedInAs(fixture.Doula()))
	inNewYork.setZone("America/New_York")
	inNewYork.create(request)
}

func TestPlannedEnd_Refusals(t *testing.T) {
	const onEnd = "scheduledEndAt"
	e := newEnv(t, signedInAs(fixture.Doula()))
	start := planned(9)
	for name, c := range map[string]struct {
		request visit.CreateRequest
		field   string
	}{
		"not a time":       {visit.CreateRequest{ScheduledAt: rfc3339(start), ScheduledEndAt: new("late")}, ""},
		"no start":         {visit.CreateRequest{ScheduledEndAt: rfc3339(start)}, onEnd},
		"same as start":    {visit.CreateRequest{ScheduledAt: rfc3339(start), ScheduledEndAt: rfc3339(start)}, onEnd},
		"before start":     {visit.CreateRequest{ScheduledAt: rfc3339(start), ScheduledEndAt: rfc3339(start.Add(-time.Hour))}, onEnd},
		"more than a day":  {visit.CreateRequest{ScheduledAt: rfc3339(start), ScheduledEndAt: rfc3339(start.Add(24*time.Hour + time.Second))}, onEnd},
		"start not a time": {visit.CreateRequest{ScheduledAt: new("soon"), ScheduledEndAt: rfc3339(start)}, ""},
	} {
		t.Run(name, func(t *testing.T) {
			got := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.visitsURL(""), http.StatusBadRequest, e.SignedIn, reqtest.JSON(c.request))
			if c.field != "" && got.Details[c.field] == "" {
				t.Errorf("details = %v, want %q named", got.Details, c.field)
			}
		})
	}
	if got := countVisits(t, e.DB, e.Engagement.ID); got != 0 {
		t.Errorf("visits = %d, want 0", got)
	}

	e.Exec(`UPDATE practices SET timezone = 'Not/AZone' WHERE id = $1`, e.Practice.ID)
	e.refuseCreate(visit.CreateRequest{ScheduledAt: rfc3339(start), ScheduledEndAt: rfc3339(planned(10))}, http.StatusInternalServerError)
}

// A schedule write states the whole plan: leaving the end out clears it, and
// so does clearing the day. Each records both ends of the change.
func TestScheduleHandler_StatesTheWholePlanAndRecordsIt(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	first := e.create(visit.CreateRequest{ScheduledAt: rfc3339(planned(9)), ScheduledEndAt: rfc3339(planned(11))})
	logged := e.lastDiff(activity.ActionVisitLogged)
	requireInstant(t, "logged end", logged[activity.DiffKeyVisitScheduledEndAt], planned(11))

	put := func(request visit.ScheduleRequest) visit.ScheduleResponse {
		t.Helper()
		return reqtest.Expect[visit.ScheduleResponse](t, http.MethodPatch, e.visitsURL("/"+first.VisitID+"/schedule"), http.StatusOK, e.SignedIn, reqtest.JSON(request))
	}
	put(visit.ScheduleRequest{ScheduledAt: rfc3339(planned(9)), ScheduledEndAt: rfc3339(planned(12))})
	diff := e.lastDiff(activity.ActionVisitScheduled)
	requireInstant(t, "end before", diff["scheduledEndAtBefore"], planned(11))
	requireInstant(t, "end after", diff["scheduledEndAtAfter"], planned(12))
	if _, present := diff[activity.DiffKeyOverlapAllowed]; present {
		t.Errorf("diff = %v, want no overlap: a Visit does not overlap itself", diff)
	}

	if out := put(visit.ScheduleRequest{ScheduledAt: rfc3339(planned(9))}); out.ScheduledEndAt != nil {
		t.Errorf("end after a move without one = %v, want nil", out.ScheduledEndAt)
	}
	put(visit.ScheduleRequest{ScheduledAt: rfc3339(planned(9)), ScheduledEndAt: rfc3339(planned(12))})
	if out := put(visit.ScheduleRequest{}); out.ScheduledAt != nil || out.ScheduledEndAt != nil {
		t.Errorf("cleared plan = %+v, want neither", out)
	}

	refused := reqtest.Expect[apierr.APIError](t, http.MethodPatch, e.visitsURL("/"+first.VisitID+"/schedule"), http.StatusBadRequest, e.SignedIn,
		reqtest.JSON(visit.ScheduleRequest{ScheduledEndAt: rfc3339(planned(12))}))
	if refused.Details["scheduledEndAt"] == "" {
		t.Errorf("details = %v, want the end named", refused.Details)
	}
}

// What was planned and what happened are written apart, and neither write
// moves the other.
func TestPlannedEnd_StaysApartFromTheRecordedTiming(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	made := e.create(visit.CreateRequest{ScheduledAt: rfc3339(planned(9)), ScheduledEndAt: rfc3339(planned(11))})
	if got := allVisits(e.list(""))[0]; got.StartedAt != nil || got.DurationMinutes != nil {
		t.Fatalf("a plan recorded timing: %+v", got)
	}

	started := planned(10)
	reqtest.ExpectStatus(t, http.MethodPatch, e.visitsURL("/"+made.VisitID+"/timing"), http.StatusOK, e.SignedIn,
		reqtest.RawJSON([]byte(`{"startedAt":"`+*rfc3339(started)+`","durationMinutes":45}`)))
	reqtest.ExpectStatus(t, http.MethodPatch, e.visitsURL("/"+made.VisitID+"/schedule"), http.StatusOK, e.SignedIn,
		reqtest.JSON(visit.ScheduleRequest{ScheduledAt: rfc3339(planned(9)), ScheduledEndAt: rfc3339(planned(12))}))

	got := allVisits(e.list(""))[0]
	if !got.ScheduledAt.Equal(planned(9)) || !got.ScheduledEndAt.Equal(planned(12)) {
		t.Errorf("plan = %v to %v, want 9 to 12", got.ScheduledAt, got.ScheduledEndAt)
	}
	if got.StartedAt == nil || !got.StartedAt.Equal(started) || got.DurationMinutes == nil || *got.DurationMinutes != 45 {
		t.Errorf("recorded = %v, %v, want 10 and 45 minutes", got.StartedAt, got.DurationMinutes)
	}
}

func TestPracticeSchedule_CarriesThePlannedEnd(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	end := planned(18)
	e.seedPlanned(e.Engagement.ID, e.Staff.ID, planned(9), &end)
	e.seedPlanned(e.Engagement.ID, e.Staff.ID, planned(20), nil)

	page := reqtest.Expect[visit.PracticeScheduleResponse](t, http.MethodGet,
		e.PracticeURL("/visits?from=2028-06-01T00:00:00Z&to=2028-06-02T00:00:00Z"), http.StatusOK, e.SignedIn)
	if len(page.Items) != 2 || page.Items[0].ScheduledEndAt == nil || !page.Items[0].ScheduledEndAt.Equal(end) || page.Items[1].ScheduledEndAt != nil {
		t.Fatalf("schedule = %+v, want an end on the first alone", page.Items)
	}
}

// Which plans overlap: each case is a Visit the Doula holds and one being
// added. A Visit with no end counts as its start alone. The rule is the same
// whether the held one is saved already or is another of the same set (#3936).
func TestCreate_WarnsWhereTheDoulasVisitsOverlap(t *testing.T) {
	at := func(hour int) *time.Time { return new(planned(hour)) }
	for name, c := range map[string]struct {
		heldStart, heldEnd, start, end *time.Time
		warns                          bool
	}{
		"starts during the held one":           {at(9), at(12), at(11), at(14), true},
		"ends during the held one":             {at(9), at(12), at(8), at(10), true},
		"holds the whole of it":                {at(9), at(12), at(8), at(14), true},
		"inside it":                            {at(9), at(12), at(10), at(11), true},
		"the same times":                       {at(9), at(12), at(9), at(12), true},
		"begins as the held one ends":          {at(9), at(12), at(12), at(14), false},
		"ends as the held one begins":          {at(9), at(12), at(7), at(9), false},
		"no end, starts during the held one":   {at(9), at(12), at(10), nil, true},
		"no end, starts as the held one ends":  {at(9), at(12), at(12), nil, false},
		"held one has no end, starts during":   {at(9), nil, at(8), at(10), true},
		"held one has no end, started earlier": {at(9), nil, at(10), at(12), false},
		"neither has an end, same start":       {at(9), nil, at(9), nil, true},
		"neither has an end, another start":    {at(9), nil, at(10), nil, false},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, signedInAs(fixture.Doula()))
			e.seedPlanned(e.AnotherEngagement().ID, e.Staff.ID, *c.heldStart, c.heldEnd)
			request := visit.CreateRequest{ScheduledAt: rfc3339(*c.start)}
			if c.end != nil {
				request.ScheduledEndAt = rfc3339(*c.end)
			}
			want := http.StatusConflict
			if !c.warns {
				want = http.StatusCreated
			}
			reqtest.ExpectStatus(t, http.MethodPost, e.visitsURL(""), want, e.SignedIn, reqtest.JSON(request))

			inOneSet := newEnv(t, signedInAs(fixture.Doula()))
			held := visit.BatchVisit{ScheduledAt: rfc3339(*c.heldStart)}
			if c.heldEnd != nil {
				held.ScheduledEndAt = rfc3339(*c.heldEnd)
			}
			added := visit.BatchVisit{ScheduledAt: request.ScheduledAt, ScheduledEndAt: request.ScheduledEndAt}
			reqtest.ExpectStatus(t, http.MethodPost, inOneSet.visitsURL(batchPath), want, inOneSet.SignedIn, reqtest.JSON(batch(held, added)))
		})
	}
}

// The warning names the Doula and the other Visit's times, saves nothing, and
// the same request with allowOverlap goes through and says so in Activity.
func TestCreate_AnOverlapNamesTheDoulaAndCanBeSavedAnyway(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	priya := e.Colleague(fixture.StaffName("Priya Raman"))
	heldEnd := planned(12)
	e.seedPlanned(e.AnotherEngagement().ID, priya.ID, planned(9), &heldEnd)
	request := visit.CreateRequest{StaffID: &priya.ID, ScheduledAt: rfc3339(planned(11))}

	got := reqtest.Expect[visit.OverlapResponse](t, http.MethodPost, e.visitsURL(""), http.StatusConflict, e.SignedIn, reqtest.JSON(request))
	if got.Code != apierr.CodeVisitOverlap || len(got.Overlaps) != 1 {
		t.Fatalf("warning = %+v, want one overlap", got)
	}
	if o := got.Overlaps[0]; o.StaffID != priya.ID || o.StaffName != "Priya Raman" || !o.ScheduledAt.Equal(planned(9)) || o.ScheduledEndAt == nil || !o.ScheduledEndAt.Equal(heldEnd) {
		t.Errorf("overlap = %+v, want Priya's 9 to 12", o)
	}
	if n := countVisits(t, e.DB, e.Engagement.ID); n != 0 {
		t.Fatalf("visits = %d, want 0 before Staff save anyway", n)
	}

	request.AllowOverlap = true
	e.create(request)
	if diff := e.lastDiff(activity.ActionVisitLogged); diff[activity.DiffKeyOverlapAllowed] != true {
		t.Errorf("diff = %v, want the overlap said", diff)
	}
}

// Only the Doula's own Visits at this Practice count, and not one that waits
// for a new Doula.
func TestCreate_AnotherDoulasVisitAndOneWaitingForADoulaDoNotOverlap(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	priya, joss := e.Colleague(), e.Colleague()
	elsewhere := e.AnotherEngagement()
	e.seedPlanned(elsewhere.ID, joss.ID, planned(9), nil)
	e.seedPlanned(elsewhere.ID, priya.ID, planned(9), nil)
	e.Exec(`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason)
		 VALUES ($1, $2, 'granted', $2, now(), $2, 'taken_off')`, elsewhere.ID, priya.ID)

	e.create(visit.CreateRequest{StaffID: &priya.ID, ScheduledAt: rfc3339(planned(9))})
}

func TestScheduleAndReassign_WarnOfAnOverlapBeforeSaving(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	priya, joss := e.Colleague(), e.Colleague()
	e.seedPlanned(e.AnotherEngagement().ID, priya.ID, planned(9), nil)
	hers := e.seedPlanned(e.Engagement.ID, priya.ID, planned(15), nil)
	his := e.seedPlanned(e.Engagement.ID, joss.ID, planned(9), nil)
	undated := seedVisit(t, e.DB, e.Engagement.ID, joss.ID)

	move := visit.ScheduleRequest{ScheduledAt: rfc3339(planned(8)), ScheduledEndAt: rfc3339(planned(10))}
	reqtest.ExpectStatus(t, http.MethodPatch, e.visitsURL("/"+hers+"/schedule"), http.StatusConflict, e.SignedIn, reqtest.JSON(move))
	if at := testdb.Scalar[time.Time](t, e.DB.Admin, `SELECT scheduled_at FROM visits WHERE id = $1`, hers); !at.Equal(planned(15)) {
		t.Fatalf("scheduled_at = %v, want it unmoved", at)
	}
	move.AllowOverlap = true
	reqtest.ExpectStatus(t, http.MethodPatch, e.visitsURL("/"+hers+"/schedule"), http.StatusOK, e.SignedIn, reqtest.JSON(move))
	if diff := e.lastDiff(activity.ActionVisitScheduled); diff[activity.DiffKeyOverlapAllowed] != true {
		t.Errorf("schedule diff = %v, want the overlap said", diff)
	}

	e.reassign(his, priya.ID, http.StatusConflict)
	if holder := testdb.Scalar[string](t, e.DB.Admin, `SELECT staff_id FROM visits WHERE id = $1`, his); holder != joss.ID {
		t.Fatalf("staff_id = %q, want it with the Doula who had it", holder)
	}
	reqtest.ExpectStatus(t, http.MethodPatch, e.visitsURL("/"+his), http.StatusOK, e.SignedIn, reqtest.JSON(visit.ReassignRequest{StaffID: priya.ID, AllowOverlap: true}))
	if diff := e.lastDiff(activity.ActionVisitReassigned); diff[activity.DiffKeyOverlapAllowed] != true {
		t.Errorf("reassign diff = %v, want the overlap said", diff)
	}
	e.reassign(his, priya.ID, http.StatusOK)
	e.reassign(undated, priya.ID, http.StatusOK)
}

// At 2am a 10pm to 6am Visit is still going on: it is the Engagement's next
// and not its last. One with no planned end is past from its start.
func TestListHandler_AnOvernightVisitIsPastOnlyOnceItsPlannedEndIs(t *testing.T) {
	zone := seededPracticeZone(t)
	tomorrow := time.Now().In(zone).AddDate(0, 0, 1)
	at := func(day, hour int) time.Time {
		return time.Date(tomorrow.Year(), tomorrow.Month(), tomorrow.Day()+day, hour, 0, 0, 0, zone)
	}
	e := newEnv(t, fixture.At(at(0, 2)))
	overnight := e.seedPlanned(e.Engagement.ID, e.Staff.ID, at(-1, 22), new(at(0, 6)))
	open := e.seedPlanned(e.Engagement.ID, e.Staff.ID, at(-1, 21), nil)
	ended := e.seedPlanned(e.Engagement.ID, e.Staff.ID, at(-1, 18), new(at(0, 1)))

	held := readVisits(t, e, "")

	if len(held.Upcoming) != 1 || held.Upcoming[0].VisitID != overnight || held.Next == nil || held.Next.VisitID != overnight {
		t.Errorf("upcoming = %+v, next = %+v, want the overnight Visit", held.Upcoming, held.Next)
	}
	if len(held.Items) != 2 || held.Items[0].VisitID != open || held.Items[1].VisitID != ended || held.Last == nil || held.Last.VisitID != open {
		t.Errorf("earlier = %+v, last = %+v, want the open one then the ended one", held.Items, held.Last)
	}
}
