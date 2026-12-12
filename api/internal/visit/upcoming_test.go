package visit_test

import (
	"slices"
	"testing"
	"time"
)

// #2755: a Visit scheduled for the future but created before 30 others is
// still on the first page, because the page no longer runs by creation.
func TestListHandler_UpcomingHoldsAVisitCreatedLongBeforeItsDay(t *testing.T) {
	e := newEnv(t)
	now := time.Now()
	comingUp := seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(9*24*time.Hour))
	for i := range 31 {
		seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(-time.Duration(i+1)*24*time.Hour))
	}

	first := e.list("")

	if len(first.Upcoming) != 1 || first.Upcoming[0].VisitID != comingUp {
		t.Fatalf("upcoming = %+v, want the one Visit still to come", first.Upcoming)
	}
	if first.Next == nil || first.Next.VisitID != comingUp {
		t.Errorf("next = %+v, want the same Visit upcoming names", first.Next)
	}
	if len(first.Items) != 30 || !first.HasMore {
		t.Errorf("items = %d hasMore=%v, want a full page of Earlier Visits and more behind it", len(first.Items), first.HasMore)
	}
}

// Upcoming runs soonest first with the unscheduled last, and no page size
// caps it.
func TestListHandler_UpcomingRunsSoonestFirstUnscheduledLast(t *testing.T) {
	e := newEnv(t)
	now := time.Now()
	unscheduled := seedVisit(t, e.DB, e.Engagement.ID, e.Staff.ID)
	later := seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(72*time.Hour))
	soonest := seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(24*time.Hour))
	var extra []string
	for i := range 32 {
		extra = append(extra, seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(time.Duration(100+i)*time.Hour)))
	}

	got := []string{}
	for _, v := range e.list("").Upcoming {
		got = append(got, v.VisitID)
	}

	want := slices.Concat([]string{soonest, later}, extra, []string{unscheduled})
	if !slices.Equal(got, want) {
		t.Fatalf("upcoming order = %v, want %v", got, want)
	}
}

// Items is the Earlier run by the day of the Visit, newest day first, and
// holds neither a coming Visit nor an unscheduled one. A later page carries
// an empty upcoming.
func TestListHandler_ItemsAreEarlierVisitsNewestDayFirst(t *testing.T) {
	e := newEnv(t)
	now := time.Now()
	oldest := seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(-72*time.Hour))
	newest := seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(-24*time.Hour))
	seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(24*time.Hour))
	seedVisit(t, e.DB, e.Engagement.ID, e.Staff.ID)

	first := e.list("")

	if len(first.Items) != 2 || first.Items[0].VisitID != newest || first.Items[1].VisitID != oldest {
		t.Fatalf("items = %+v, want the two past Visits, the one a day ago first", first.Items)
	}
	if len(first.Upcoming) != 2 {
		t.Fatalf("upcoming = %+v, want the coming Visit and the unscheduled one", first.Upcoming)
	}
}

func TestListHandler_LaterPagesCarryNoUpcoming(t *testing.T) {
	e := newEnv(t)
	now := time.Now()
	seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(24*time.Hour))
	for i := range 31 {
		seedScheduledVisit(t, e.DB, e.Engagement.ID, e.Staff.ID, now.Add(-time.Duration(i+1)*time.Hour))
	}

	first := e.list("")
	second := e.list("?cursor=" + *first.NextCursor)

	if len(second.Upcoming) != 0 || len(second.Items) != 1 || second.HasMore {
		t.Fatalf("second page = %d upcoming, %d items, hasMore=%v; want 0/1/false", len(second.Upcoming), len(second.Items), second.HasMore)
	}
}
