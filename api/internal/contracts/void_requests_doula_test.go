package contracts_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const mineQuery = "?mine=true"

// TestVoidRequestsAwaitingHandler_NarrowsToADoulasCare proves (#4231) that a
// chosen Doula, or "You", leaves only the requests on that Doula's care, open
// or completed, in the rows and in the count, whoever asked.
func TestVoidRequestsAwaitingHandler_NarrowsToADoulasCare(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner(), fixture.Doula()))
	priya := e.Colleague(fixture.Doula(), fixture.StaffName(priyaFullName))
	joss := e.Colleague(fixture.Doula(), fixture.StaffName(jossFullName))
	ask := func(opts ...fixture.EngagementOption) (engagementID, requestID string) {
		care, _ := e.seedListed(statusSigned, listBase, opts...)
		return care.ID, seedVoidRequest(t, e.DB, care.ID, joss.ID, "Wrong fee")
	}
	_, hers := ask(fixture.WithDoula(priya))
	finished, hersFinished := ask(fixture.Status(careCompleted))
	e.careEnded(finished, priya.ID, endedByCare)
	left, notHers := ask(fixture.Status(careCompleted))
	e.careEnded(left, priya.ID, endedTakenOff)
	_, mine := ask(fixture.WithDoula(e.Staff))

	for query, want := range map[string][]string{
		"":                                      {hers, hersFinished, notHers, mine},
		"?doula=" + priya.ID:                    {hers, hersFinished},
		mineQuery:                               {mine},
		"?mine=true&doula=" + priya.ID:          {},
		"?doula=" + joss.ID:                     {},
		"?doula=" + priya.ID + "," + e.Staff.ID: {hers, hersFinished, mine},
		"?mine=false&doula=" + e.Staff.ID:       {mine},
		"?mine=true&doula=" + e.Staff.ID:        {mine},
	} {
		out := e.voidRequestsAwaiting(query)
		got := make([]string, len(out.Items))
		for i, item := range out.Items {
			got[i] = item.RequestID
		}
		slices.Sort(got)
		slices.Sort(want)
		if !slices.Equal(got, want) || out.Total != len(want) {
			t.Errorf("%q = %v (total %d), want %v", query, got, out.Total, want)
		}
	}

	reqtest.ExpectStatus(t, http.MethodGet, e.voidRequestsAwaitingURL()+"?doula=priya", http.StatusBadRequest, e.SignedIn)
}

// TestVoidRequestsAwaitingHandler_ANarrowedPageKeepsItsNarrowing proves the
// second page of one Doula's requests holds no other's.
func TestVoidRequestsAwaitingHandler_ANarrowedPageKeepsItsNarrowing(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	priya := e.Colleague(fixture.Doula())
	const total = 31
	for range total {
		care, _ := e.seedListed(statusSigned, listBase, fixture.WithDoula(priya))
		seedVoidRequest(t, e.DB, care.ID, priya.ID, "Wrong fee")
		other, _ := e.seedListed(statusSigned, listBase)
		seedVoidRequest(t, e.DB, other.ID, priya.ID, "Wrong fee")
	}

	first := e.voidRequestsAwaiting("?doula=" + priya.ID)
	if len(first.Items) != 30 || first.NextCursor == nil || first.Total != total {
		t.Fatalf("first page = %d items, cursor %v, total %d; want 30, a cursor and %d", len(first.Items), first.NextCursor, first.Total, total)
	}
	second := e.voidRequestsAwaiting("?doula=" + priya.ID + "&cursor=" + *first.NextCursor)
	if len(second.Items) != 1 || second.HasMore || second.Total != total {
		t.Fatalf("second page = %d items, hasMore %v, total %d; want the last one and %d", len(second.Items), second.HasMore, second.Total, total)
	}
}

// TestVoidRequestsAwaitingHandler_TheFilterIsNoWayIn proves no Doula reaches
// the void requests by naming themselves, on open or completed care they hold,
// and that an Owner cannot name them at a Practice they do not belong to.
func TestVoidRequestsAwaitingHandler_TheFilterIsNoWayIn(t *testing.T) {
	for name, opts := range map[string][]fixture.StaffOption{
		"a contractor Doula": {fixture.Doula(), fixture.Contractor()},
		"an employed Doula":  {fixture.Doula()},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, signedInAs(opts...))
			owner := e.Colleague(fixture.Owner())
			open, _ := e.seedListed(statusSigned, listBase, fixture.WithDoula(e.Staff))
			seedVoidRequest(t, e.DB, open.ID, e.Staff.ID, "Wrong fee")
			held, _ := e.seedListed(statusSigned, listBase, fixture.Status(careCompleted))
			e.careEnded(held.ID, e.Staff.ID, endedByCare)
			seedVoidRequest(t, e.DB, held.ID, e.Staff.ID, "Wrong fee")

			for _, query := range []string{"", mineQuery, "?doula=" + e.Staff.ID, "?mine=true&doula=" + e.Staff.ID} {
				reqtest.ExpectStatus(t, http.MethodGet, e.voidRequestsAwaitingURL()+query, http.StatusForbidden, e.SignedIn)
			}

			narrowed := "?doula=" + e.Staff.ID
			asOwner := reqtest.Expect[contracts.VoidRequestsAwaitingResponse](t, http.MethodGet, e.voidRequestsAwaitingURL()+narrowed, http.StatusOK, e.As(owner))
			if len(asOwner.Items) != 2 || asOwner.Total != 2 {
				t.Fatalf("the Owner's = %+v, want both requests", asOwner)
			}

			elsewhere, _ := testdb.SeedStaffAtNewPractice(t, e.DB, "void-requests-elsewhere", []string{caseOwner}, "employee")
			url := e.Srv.URL + "/api/practices/" + elsewhere + "/contracts/void-requests" + narrowed
			reqtest.ExpectStatus(t, http.MethodGet, url, http.StatusForbidden, e.As(owner))
		})
	}
}
