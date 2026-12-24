package engagementrequest_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/engagementrequest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

func (e *env) mineURL() string { return e.PracticeURL("/my-engagement-requests") }

func (e *env) mine() engagementrequest.MineResponse {
	e.T.Helper()
	return reqtest.Expect[engagementrequest.MineResponse](e.T, http.MethodGet, e.mineURL(), http.StatusOK, e.SignedIn)
}

func (e *env) seen(through time.Time) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPut, e.mineURL()+"/seen", http.StatusNoContent, e.SignedIn,
		reqtest.JSON(engagementrequest.SeenBody{Through: through}))
}

func (e *env) refuseAs(approver fixture.StaffRecord, requestID, reason string) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPost, e.requestURL(requestID, "/refuse"), http.StatusOK, e.As(approver),
		reqtest.JSON(engagementrequest.RefuseRequest{Reason: reason}))
}

func (e *env) seenThrough() *time.Time { return e.seenThroughFor(e.Staff) }

// TestMineHandler_ShowsHerWaitingAndDecidedRequests is #3157: a Doula who
// asked sees each Request of hers that waits, was approved or was refused,
// with who decided it, when, and the reason for a refusal -- and none of a
// colleague's, a withdrawn one or one decided over thirty days ago.
func TestMineHandler_ShowsHerWaitingAndDecidedRequests(t *testing.T) {
	e := newEnv(t, funded)
	admin := e.Colleague(fixture.Admin())
	other := e.Colleague()

	waiting := e.pending(e.Staff)
	refusedClient := fixture.Client(t, e.DB, e.Practice)
	refused := e.pendingFor(refusedClient, testKindBirth, e.Staff)
	e.refuseAs(admin, refused, "Another Doula already holds this Client")
	approvedClient := fixture.Client(t, e.DB, e.Practice)
	approved := e.pendingFor(approvedClient, testKindPostpartum, e.Staff)
	reqtest.Expect[engagementrequest.ApproveResponse](t, http.MethodPost, e.requestURL(approved, "/approve"), http.StatusOK, e.As(admin))

	withdrawn := e.pendingFor(fixture.Client(t, e.DB, e.Practice), testKindBirth, e.Staff)
	reqtest.ExpectStatus(t, http.MethodPost, e.requestURL(withdrawn, "/withdraw"), http.StatusOK, e.SignedIn)
	old := e.pendingFor(fixture.Client(t, e.DB, e.Practice), testKindBirth, e.Staff)
	e.refuseAs(admin, old, "Too long ago")
	e.Exec(`UPDATE engagement_requests SET decided_at = decided_at - interval '31 days' WHERE id = $1`, old)
	e.pendingFor(fixture.Client(t, e.DB, e.Practice), testKindBirth, other)

	out := e.mine()

	if len(out.Items) != 3 || out.HasMore {
		t.Fatalf("items = %+v, want her waiting, refused and approved Requests only", out.Items)
	}
	if got := out.Items[0]; got.RequestID != waiting || got.State != testStatePending || got.ClientID != e.Client.ID ||
		got.Kind != testKindBirth || got.RequestedAt.IsZero() || got.DecidedAt != nil || got.DecidedByName != nil ||
		got.Reason != nil || got.IsNew {
		t.Fatalf("waiting row = %+v, want the Client, the kind and the day, and no decision", got)
	}
	byID := map[string]engagementrequest.MineItem{}
	for _, item := range out.Items {
		byID[item.RequestID] = item
	}
	got := byID[refused]
	if got.State != testStateRefused || got.DecidedAt == nil || got.DecidedByName == nil || *got.DecidedByName != admin.Name ||
		got.Reason == nil || *got.Reason != "Another Doula already holds this Client" || !got.IsNew {
		t.Fatalf("refused row = %+v, want who, when, the reason, and new", got)
	}
	got = byID[approved]
	if got.State != testStateApproved || got.DecidedAt == nil || got.DecidedByName == nil || got.Reason != nil || !got.IsNew {
		t.Fatalf("approved row = %+v, want who and when, no reason, and new", got)
	}
}

// TestMineHandler_ServesOnlyTheCallersOwnRequests is the refusal #3157
// asks for: the read takes no Doula from the caller, so a colleague's
// Requests cannot be named, and a person who asked for nothing is served
// an empty list, not the Practice's.
func TestMineHandler_ServesOnlyTheCallersOwnRequests(t *testing.T) {
	e := newEnv(t)
	colleague := e.Colleague()
	e.pending(colleague)

	if out := e.mine(); len(out.Items) != 0 {
		t.Fatalf("items = %+v, want none of a colleague's Requests", out.Items)
	}
	owner := e.Colleague(fixture.Owner())
	got := reqtest.Expect[engagementrequest.MineResponse](t, http.MethodGet, e.mineURL()+"?requestedBy="+colleague.ID, http.StatusOK, e.As(owner))
	if len(got.Items) != 0 {
		t.Fatalf("owner items = %+v, want a parameter to name no one else's Requests", got.Items)
	}
}

func TestMineHandler_RefusesAContractor(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Contractor()))

	reqtest.ExpectStatus(t, http.MethodGet, e.mineURL(), http.StatusForbidden, e.SignedIn)
}

func TestMineHandler_CapsTheListAndSaysThereIsMore(t *testing.T) {
	e := newEnv(t)
	for range 101 {
		e.pendingFor(fixture.Client(t, e.DB, e.Practice), testKindBirth, e.Staff)
	}

	out := e.mine()

	if len(out.Items) != 100 || !out.HasMore {
		t.Fatalf("items = %d hasMore = %v, want a hundred and more to come", len(out.Items), out.HasMore)
	}
}

// TestSeenHandler_MarksDecisionsReadUntilTheNextOne proves a decision is
// listed until she has read the block and left out after (#4503), that the marker only moves forward and
// never past now, and that setting it writes no Activity row.
func TestSeenHandler_MarksDecisionsReadUntilTheNextOne(t *testing.T) {
	e := newEnv(t)
	admin := e.Colleague(fixture.Admin())
	first := e.pending(e.Staff)
	e.refuseAs(admin, first, "Not this season")
	activityBefore := countRows(t, e.DB, "activity", e.Practice.ID)

	decided := e.mine().Items[0]
	if !decided.IsNew || decided.DecidedAt == nil {
		t.Fatalf("row = %+v, want a decision she has not read to be new", decided)
	}
	e.seen(*decided.DecidedAt)
	if got := e.mine().Items; len(got) != 0 {
		t.Fatalf("items = %+v, want a decision she has read left out", got)
	}

	e.seen(decided.DecidedAt.Add(-time.Hour))
	if got := e.seenThrough(); got == nil || !got.Equal(*decided.DecidedAt) {
		t.Fatalf("marker = %v, want it to hold at %v and never move back", got, decided.DecidedAt)
	}

	second := e.pendingFor(fixture.Client(t, e.DB, e.Practice), testKindPostpartum, e.Staff)
	e.refuseAs(admin, second, "Not this season")
	e.seen(time.Now().Add(240 * time.Hour))
	if got := e.seenThrough(); got == nil || got.After(time.Now().Add(time.Minute)) {
		t.Fatalf("marker = %v, want it held at now, not a day in the future", got)
	}

	if after := countRows(t, e.DB, "activity", e.Practice.ID); after != activityBefore {
		t.Fatalf("activity rows = %d, want %d: looking is not an act", after, activityBefore)
	}
}

func TestSeenHandler_NewIsPerDoula(t *testing.T) {
	e := newEnv(t)
	admin := e.Colleague(fixture.Admin())
	first := e.pending(e.Staff)
	e.refuseAs(admin, first, "Not this season")

	e.seen(*e.mine().Items[0].DecidedAt)

	if got := e.mine().Items; len(got) != 0 {
		t.Fatalf("items = %+v, want it read for her", got)
	}
	if got := e.seenThroughFor(admin); got != nil {
		t.Fatalf("admin marker = %v, want her colleague's reading to leave it alone", got)
	}
}

func (e *env) seenThroughFor(who fixture.StaffRecord) *time.Time {
	e.T.Helper()
	var through *time.Time
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`SELECT requests_seen_through FROM practice_memberships WHERE practice_id = $1 AND staff_id = $2`,
		e.Practice.ID, who.ID).Scan(&through); err != nil {
		e.T.Fatalf("read marker: %v", err)
	}
	return through
}

func TestSeenHandler_RejectsABodyWithNoTime(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodPut, e.mineURL()+"/seen", http.StatusBadRequest, e.SignedIn, reqtest.JSON(engagementrequest.SeenBody{}))
	reqtest.ExpectStatus(t, http.MethodPut, e.mineURL()+"/seen", http.StatusBadRequest, e.SignedIn, reqtest.JSON("not json"))
}
