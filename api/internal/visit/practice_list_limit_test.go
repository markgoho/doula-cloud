package visit_test

import (
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/visit"
)

const limitParameter = "limit"

// TestPracticeSchedule_LimitSetsThePageSize is #3510's one extension of the
// read: the month calendar asks for pages of up to a hundred, and the cursor
// still carries the rest.
func TestPracticeSchedule_LimitSetsThePageSize(t *testing.T) {
	f := newScheduleEnv(t, fixture.Owner())

	first := f.readSchedule(url.Values{limitParameter: {"1"}})
	if got := visitIDs(first); !slices.Equal(got, []string{f.soonVisit}) {
		t.Fatalf("first page = %v, want [%s]", got, f.soonVisit)
	}
	if !first.HasMore || first.NextCursor == nil {
		t.Fatal("a page of one over two Visits must say more follow")
	}

	second := f.readSchedule(url.Values{limitParameter: {"1"}, cursorParameter: {*first.NextCursor}})
	if got := visitIDs(second); !slices.Equal(got, []string{f.laterVisit}) {
		t.Fatalf("second page = %v, want [%s]", got, f.laterVisit)
	}

	whole := f.readSchedule(url.Values{limitParameter: {"100"}})
	if len(whole.Items) != 2 || whole.HasMore {
		t.Fatalf("a page of a hundred = %d items, hasMore %v; want both Visits and no more", len(whole.Items), whole.HasMore)
	}
}

func TestPracticeSchedule_RefusesALimitOutsideOneToAHundred(t *testing.T) {
	f := newScheduleEnv(t, fixture.Owner())

	for name, value := range map[string]string{"zero": "0", "negative": "-1", "not a number": "many", "over the most": "101"} {
		t.Run(name, func(t *testing.T) {
			body := reqtest.ExpectBody(t, http.MethodGet, f.scheduleURL(url.Values{limitParameter: {value}}), http.StatusBadRequest, f.SignedIn)
			if !strings.Contains(string(body), visit.MsgInvalidLimit) {
				t.Fatalf("body = %s, want %q", body, visit.MsgInvalidLimit)
			}
		})
	}
}

func TestScheduleList_TakesALimitInTheBody(t *testing.T) {
	f := newScheduleEnv(t, fixture.Owner())

	page := f.searchSchedule(visit.ScheduleListRequest{Limit: 1})
	if len(page.Items) != 1 || !page.HasMore {
		t.Fatalf("a body limit of one = %d items, hasMore %v; want one and more", len(page.Items), page.HasMore)
	}
	f.expectSearchRefused(visit.ScheduleListRequest{Limit: 101})
	f.expectSearchRefused(visit.ScheduleListRequest{Limit: -1})
}
