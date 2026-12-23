package visit_test

import (
	"database/sql"
	"net/http"
	"net/url"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

// #4051: a set's entries read in the order of the Visits' dates, whatever
// order the request named them in, on every read and across a page's edge.
func TestCreateBatch_TheEntriesReadInTheOrderOfTheDates(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner(), fixture.Doula()), fixture.AlsoMounting(
		func(g *staffauth.GatedRouter, _ *idempotency.Router, _ *sql.DB) { activityfeed.Mount(g) }))
	const nights = 40
	set := make([]visit.BatchVisit, 0, nights)
	for i := range nights {
		set = append(set, night((i*7)%nights, ""))
	}
	made := e.addSeveral(batch(set...)).Visits
	slices.SortFunc(made, func(a, b visit.AddedVisit) int { return a.ScheduledAt.Compare(b.ScheduledAt) })

	for range 2 {
		var read []string
		pages := 0
		for cursor, more := "", true; more; pages++ {
			page := reqtest.Expect[activityfeed.PracticeListResponse](t, http.MethodGet,
				e.PracticeURL("/activity?engagement="+e.Engagement.ID+"&cursor="+url.QueryEscape(cursor)), http.StatusOK, e.SignedIn)
			for _, entry := range page.Items {
				if entry.Action == string(activity.ActionVisitLogged) {
					read = append(read, entry.Opens.VisitID)
				}
			}
			if more = page.HasMore; more {
				cursor = *page.NextCursor
			}
		}
		if pages < 2 || len(read) != nights {
			t.Fatalf("read %d entries on %d pages, want %d on more than one", len(read), pages, nights)
		}
		for i, v := range made {
			if read[i] != v.VisitID {
				t.Fatalf("entry %d is about Visit %s, want %s, the next by date", i, read[i], v.VisitID)
			}
		}
	}
}

func setOf(t *testing.T, db *testdb.DB, staffID string) string {
	t.Helper()
	return testdb.Scalar[string](t, db.Admin,
		`SELECT subject_id::text || ' of ' || array_to_string(visit_ids, ',') FROM staff_notice_outbox WHERE recipient_staff_id = $1`, staffID)
}

// #4051: the notice names every Visit of the Doula's that is still to come,
// soonest first, and none of a colleague's.
func TestCreateBatch_ADoulasNoticeNamesTheirOwnVisitsStillToCome(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	joss, mel := e.attachedDoula(), e.attachedDoula()
	over := time.Date(2026, 1, 5, 9, 0, 0, 0, time.UTC)
	past := visit.BatchVisit{StaffID: &joss.ID, ScheduledAt: rfc3339(over)}

	made := e.addSeveral(batch(night(2, joss.ID), night(1, mel.ID), past, night(0, joss.ID))).Visits

	if got, want := setOf(t, e.DB, joss.ID), made[3].VisitID+" of "+made[3].VisitID+","+made[0].VisitID; got != want {
		t.Fatalf("notice = %s, want %s", got, want)
	}
	if got, want := setOf(t, e.DB, mel.ID), made[1].VisitID+" of "+made[1].VisitID; got != want {
		t.Fatalf("notice = %s, want %s", got, want)
	}
}

func TestCreateBatch_NobodyIsToldOfVisitsAlreadyOver(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	joss := e.attachedDoula()
	start := time.Date(2026, 1, 5, 9, 0, 0, 0, time.UTC)
	over := func(day int) visit.BatchVisit {
		at := start.AddDate(0, 0, day)
		return visit.BatchVisit{StaffID: &joss.ID, ScheduledAt: rfc3339(at), ScheduledEndAt: rfc3339(at.Add(time.Hour))}
	}

	made := e.addSeveral(batch(over(0), over(1)))

	if told := queuedNotices(t, e.DB); len(told) != 0 || len(made.NotifiedStaffIDs) != 0 {
		t.Fatalf("queued = %+v and notified = %v, want nobody told", told, made.NotifiedStaffIDs)
	}
}
