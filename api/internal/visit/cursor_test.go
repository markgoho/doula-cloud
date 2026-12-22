package visit_test

import (
	"net/http"
	"net/url"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/reqtest"
)

// refusesCursorInURL requires the GET at address to refuse the cursor it
// carries, with the code that says to send it in a POST (#4011).
func (e *env) refusesCursorInURL(address string) {
	e.T.Helper()
	got := apierrtest.Expect(e.T, http.MethodGet, address, http.StatusBadRequest, e.SignedIn)
	if got.Code != apierr.CodeCursorInURL {
		e.T.Fatalf("GET %s code = %q, want %q", address, got.Code, apierr.CodeCursorInURL)
	}
}

func TestPracticeSchedule_ACursorHoldsAVisitsDaySoTheGETRefusesOne(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	e.seedOverOnePage()

	for order, params := range map[string]url.Values{"": {}, orderLatest: latestFirst()} {
		first := e.readSchedule(params)
		last := first.Items[len(first.Items)-1]
		pagecursortest.RequireKeyed(t, first.NextCursor, pagecursor.Keyed{Order: order, Keys: []string{pagecursor.TimeKey(last.ScheduledAt)}, ID: last.VisitID})

		params.Set(cursorParameter, *first.NextCursor)
		e.refusesCursorInURL(e.scheduleURL(params))
	}
}

func TestListHandler_ACursorHoldsAVisitsDaySoTheGETRefusesOne(t *testing.T) {
	e := newEnv(t)
	e.seedPastVisits(t, 31)

	first := e.list("")
	last := first.Items[len(first.Items)-1]
	pagecursortest.RequireTimeAndID(t, first.NextCursor, *last.ScheduledAt, last.VisitID)

	e.refusesCursorInURL(e.visitsURL("?cursor=" + *first.NextCursor))
}

func TestWaitingVisits_ACursorHoldsAClientsNameSoTheGETRefusesOne(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	e.seedWaitingOverOnePage()

	first := e.readWaitingVisits()
	last := first.Items[len(first.Items)-1]
	pagecursortest.RequireKeyed(t, first.NextCursor, pagecursor.Keyed{Keys: []string{"client 29"}, ID: last.EngagementID})

	e.refusesCursorInURL(e.waitingURL(url.Values{cursorParameter: {*first.NextCursor}}))
}

// TestListPosts_ReachWhatTheirGETReaches: the POST that takes the cursor is
// the same read, so it is refused where the GET is and it attaches no one.
func TestListPosts_ReachWhatTheirGETReaches(t *testing.T) {
	contractor := newEnv(t, signedInAs(fixture.Doula(), fixture.Contractor()))
	first := reqtest.JSON(pagecursor.ListRequest{})
	reqtest.ExpectStatus(t, http.MethodGet, contractor.visitsURL(""), http.StatusNotFound, contractor.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPost, contractor.visitsURL("/list"), http.StatusNotFound, contractor.SignedIn, first)

	employee := newEnv(t, signedInAs(fixture.Doula()))
	seedScheduledVisit(t, employee.DB, employee.Engagement.ID, employee.Staff.ID, time.Now().Add(-time.Hour))
	before := employee.attachments()
	if got := employee.listAfter(""); len(got.Items) != 1 {
		t.Fatalf("first page by POST = %d items, want 1", len(got.Items))
	}
	if after := employee.attachments(); after != before {
		t.Fatalf("attachments went from %d to %d: reading a page attached the reader", before, after)
	}
	reqtest.ExpectStatus(t, http.MethodPost, employee.visitsURL("/list"), http.StatusBadRequest, employee.SignedIn, reqtest.RawJSON([]byte("{")))
}

func (e *env) attachments() int {
	e.T.Helper()
	var n int
	if err := e.DB.Admin.QueryRowContext(e.T.Context(), `SELECT count(*) FROM engagement_attachments WHERE engagement_id = $1`, e.Engagement.ID).Scan(&n); err != nil {
		e.T.Fatalf("count attachments: %v", err)
	}
	return n
}
