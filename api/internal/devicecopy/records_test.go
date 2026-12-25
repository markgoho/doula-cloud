package devicecopy_test

import (
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/devicecopy"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/handoff"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/plans"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

// newRecordsEnv mounts the read beside every route whose answer it repeats.
func newRecordsEnv(t *testing.T, opts ...fixture.SceneOption) *env {
	t.Helper()
	mount := func(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
		devicecopy.Mount(g)
		client.Mount(g, ir)
		engagement.Mount(g, ir)
		visit.Mount(g, ir, &tasknudge.FakeEnqueuer{})
		message.Mount(g, ir, app, objectstore.NewMemoryStore(), push.NewFakePusher())
		oncall.Mount(g, ir, &tasknudge.FakeEnqueuer{})
		handoff.Mount(g, ir)
		plans.Mount(g, ir, app)
	}
	return &env{fixture.NewScene(t, mount, append([]fixture.SceneOption{fixture.WithEngagement()}, opts...)...)}
}

func (e *env) recordsFor(who fixture.StaffRecord) []devicecopy.RecordedAnswer {
	e.T.Helper()
	return reqtest.Expect[devicecopy.RecordsResponse](e.T, http.MethodGet, e.PracticeURL("/device-copy/records"), http.StatusOK, e.As(who)).Answers
}

func pathsOf(answers []devicecopy.RecordedAnswer) []string {
	var out []string
	for _, each := range answers {
		out = append(out, each.Path)
	}
	return out
}

func (e *env) practicePath(rest string) string { return "/api/practices/" + e.Practice.ID + rest }

func TestRecordsHandler_AnswersWhatEachRouteAnswersTheSameReader(t *testing.T) {
	e := newRecordsEnv(t)
	on := e.practicePath("/engagements/" + e.Engagement.ID)
	of := e.practicePath("/clients/" + e.Engagement.Client.ID)
	wanted := func(asked ...string) []string {
		care := []string{e.practicePath("/clients?mine=true"), on, on + "/visits", on + "/messages", on + "/on-call", on + "/handoff-notes"}
		return slices.Concat(care, asked, []string{on + "/plans/birth_plan", on + "/plans/care_plan", of})
	}
	for _, who := range []fixture.StaffRecord{
		e.Colleague(fixture.Owner(), fixture.Doula()),
		e.Colleague(fixture.Doula()),
		e.Colleague(fixture.Doula(), fixture.Contractor()),
	} {
		testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, who.ID)

		want := wanted()
		if slices.Contains(who.Roles, "owner") {
			want = wanted(on + "/visit-assignees")
		}

		answers := e.recordsFor(who)

		if got := pathsOf(answers); !slices.Equal(got, want) {
			t.Fatalf("answered\n%s\nwant\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
		}
		for _, each := range answers {
			var got any
			if err := json.Unmarshal(each.Body, &got); err != nil {
				t.Fatalf("%s: %v", each.Path, err)
			}
			if own := reqtest.Expect[any](t, http.MethodGet, e.URL(each.Path), each.Status, e.As(who)); !reflect.DeepEqual(got, own) {
				t.Errorf("%s answered %v, and its own route %v", each.Path, got, own)
			}
		}
	}
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM sealed_reads`); got != 0 {
		t.Errorf("recorded %d readings of private details that nobody made", got)
	}
}

func TestRecordsHandler_ReadsOnlyTheCareTheCallerIsOnNow(t *testing.T) {
	e := newRecordsEnv(t, fixture.Attached())
	again := e.AnotherEngagement(fixture.ForClient(e.Engagement.Client), fixture.Kind("postpartum"), fixture.WithDoula(e.Staff))
	ended := e.AnotherEngagement(fixture.Status("completed"), fixture.WithDoula(e.Staff))
	erased := e.AnotherEngagement(fixture.WithDoula(e.Staff))
	e.Exec(`UPDATE clients SET erased_at = now(), erased_by_kind = 'system' WHERE id = $1`, erased.Client.ID)
	left := e.AnotherEngagement()
	testdb.SeedAttachment(t, e.DB, left.ID, e.Staff.ID, granted, true)
	never := e.AnotherEngagement()

	got := pathsOf(e.recordsFor(e.Staff))

	for _, id := range []string{e.Engagement.ID, again.ID} {
		if !slices.Contains(got, e.practicePath("/engagements/"+id)) {
			t.Errorf("left out %s, which the caller is on", id)
		}
	}
	for _, each := range []fixture.EngagementRecord{ended, erased, left, never} {
		if slices.ContainsFunc(got, func(path string) bool { return strings.Contains(path, each.ID) }) {
			t.Errorf("answered for %s, which the caller is not caring for", each.ID)
		}
	}
	times := 0
	for _, path := range got {
		if path == e.practicePath("/clients/"+e.Engagement.Client.ID) {
			times++
		}
	}
	if times != 1 {
		t.Errorf("answered a Client with two Engagements %d times, want once", times)
	}
}

func TestRecordsHandler_StopsAtItsBoundTheSoonestDueFirst(t *testing.T) {
	const bound = 30
	e := newRecordsEnv(t)
	var due []string
	for day := range bound + 1 {
		each := e.AnotherEngagement(fixture.DueDate(fmt.Sprintf("2027-03-%02d", bound+1-day)), fixture.WithDoula(e.Staff))
		due = append(due, each.ID)
	}

	got := pathsOf(e.recordsFor(e.Staff))

	if slices.Contains(got, e.practicePath("/engagements/"+due[0])) {
		t.Error("read the one due last, past the bound")
	}
	for _, id := range due[1:] {
		if !slices.Contains(got, e.practicePath("/engagements/"+id)) {
			t.Errorf("left out %s, which is within the bound", id)
		}
	}
}

func TestRecordsHandler_AnswersNothingToSomebodyOnNothing(t *testing.T) {
	e := newRecordsEnv(t)

	if got := e.recordsFor(e.Colleague(fixture.Owner())); got == nil || len(got) != 0 {
		t.Fatalf("answered %v, want an empty list", got)
	}
}

func TestRecordsHandler_StopsALoop(t *testing.T) {
	const perHour = 30
	e := newRecordsEnv(t)
	url, oneSession := e.PracticeURL("/device-copy/records"), e.As(e.Staff)
	for range perHour {
		reqtest.ExpectStatus(t, http.MethodGet, url, http.StatusOK, oneSession)
	}

	reqtest.ExpectStatus(t, http.MethodGet, url, http.StatusTooManyRequests, oneSession)
}
