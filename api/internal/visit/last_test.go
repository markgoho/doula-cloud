package visit_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/visit"
)

func readVisits(t *testing.T, e *env, cursor string) visit.ListResponse {
	t.Helper()
	if cursor != "" {
		return e.listAfter(cursor)
	}
	return reqtest.Expect[visit.ListResponse](t, http.MethodGet, e.visitsURL(""), http.StatusOK, e.SignedIn)
}

// seedMixedVisits seeds two past Visits (three days and a day ago), one a
// day ahead and one unscheduled, and returns the two past ones' ids.
func (e *env) seedMixedVisits(t *testing.T, now time.Time) (oldest, newest string) {
	t.Helper()
	oldest = seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(-72*time.Hour))
	newest = seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(-24*time.Hour))
	seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(24*time.Hour))
	seedVisit(t, e.DB, e.Engagement.ID, e.Staff.ID)
	return oldest, newest
}

// seedPastVisits seeds count Visits an hour apart, all before now, enough
// to push the list onto a second page.
func (e *env) seedPastVisits(t *testing.T, count int) {
	t.Helper()
	for i := range count {
		seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, time.Now().Add(-time.Duration(i+1)*time.Hour))
	}
}

// #2991: the first page names the newest Visit scheduled before now, over
// the whole Engagement.
func TestListHandler_LastIsTheNewestVisitBeforeNow(t *testing.T) {
	e := newEnv(t)
	_, newest := e.seedMixedVisits(t, time.Now())

	last := readVisits(t, e, "").Last

	if last == nil || last.VisitID != newest {
		t.Fatalf("last = %+v, want the Visit a day ago", last)
	}
}

func TestListHandler_LastIsAbsentWithNoPastVisit(t *testing.T) {
	e := newEnv(t)
	seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, time.Now().Add(24*time.Hour))
	seedVisit(t, e.DB, e.Engagement.ID, e.Staff.ID)

	if last := readVisits(t, e, "").Last; last != nil {
		t.Errorf("last = %+v, want none", last)
	}
}

func TestListHandler_LastIsOnTheFirstPageOnly(t *testing.T) {
	e := newEnv(t)
	e.seedPastVisits(t, 32)

	first := readVisits(t, e, "")
	if first.Last == nil || first.NextCursor == nil {
		t.Fatalf("first page last = %+v cursor = %v, want both", first.Last, first.NextCursor)
	}
	if second := readVisits(t, e, *first.NextCursor); second.Last != nil {
		t.Errorf("second page last = %+v, want none", second.Last)
	}
}
