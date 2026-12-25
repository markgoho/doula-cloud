package message_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// awaiting reads the Practice-wide roll-up of threads awaiting a reply as
// the person at the screen.
func (e *env) awaiting(query string) message.AwaitingReplyResponse {
	e.T.Helper()
	return reqtest.Expect[message.AwaitingReplyResponse](e.T, http.MethodGet, e.PracticeURL("/messages/awaiting-reply"+query), http.StatusOK, e.SignedIn)
}

// waitingEngagement is an Engagement whose thread's latest Message came
// from its Client.
func (e *env) waitingEngagement(body string, opts ...fixture.EngagementOption) fixture.EngagementRecord {
	e.T.Helper()
	engagement := e.AnotherEngagement(opts...)
	seedMessage(e.T, e.DB, engagement.ID, "client", engagement.Client.ID, body)
	return engagement
}

// TestAwaitingReplyHandler_EmptyPracticeHasNoEngagementsWaiting proves the
// zero-data case renders an empty, terminal page rather than an error --
// #455's AC1, and the block's own zero-Client-message state.
func TestAwaitingReplyHandler_EmptyPracticeHasNoEngagementsWaiting(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))

	got := e.awaiting("")
	if len(got.Items) != 0 || got.HasMore || got.NextCursor != nil {
		t.Fatalf("got %+v, want an empty, terminal page", got)
	}
}

// TestAwaitingReplyHandler_OnlyEngagementsAwaitingReplyAppear proves the
// crux of #455: computed from thread authorship. An Engagement whose
// thread's latest Message came from the Client appears; a sibling
// Engagement where staff already replied after the Client's own last word
// does not, even though the Client wrote there too.
func TestAwaitingReplyHandler_OnlyEngagementsAwaitingReplyAppear(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))

	waiting := e.AnotherEngagement(fixture.NewClient(fixture.ClientName("Priya"), fixture.ClientEmail("priya@example.com")))
	// #2111: the Overview's table sets every waiting Client side by side,
	// so it names her in full.
	e.Exec(`UPDATE clients SET family_name = 'Shah' WHERE id = $1`, waiting.Client.ID)
	seedMessage(t, e.DB, waiting.ID, "staff", e.Staff.ID, "How are you feeling?")
	seedMessage(t, e.DB, waiting.ID, "client", waiting.Client.ID, "A little tired today.")

	replied := e.waitingEngagement("Question about my plan.", fixture.NewClient(fixture.ClientName("Renata"), fixture.ClientEmail("renata@example.com")))
	seedMessage(t, e.DB, replied.ID, "staff", e.Staff.ID, "Answered -- let me know if that helps.")

	got := e.awaiting("")
	if len(got.Items) != 1 {
		t.Fatalf("Items = %+v, want exactly the one Engagement still awaiting a reply", got.Items)
	}
	if got.Items[0].EngagementID != waiting.ID {
		t.Fatalf("EngagementID = %q, want %q", got.Items[0].EngagementID, waiting.ID)
	}
	if got.Items[0].ClientName != "Priya Shah" {
		t.Fatalf("ClientName = %q, want %q", got.Items[0].ClientName, "Priya Shah")
	}
	if got.Items[0].ClientID != waiting.Client.ID {
		t.Fatalf("ClientID = %q, want %q", got.Items[0].ClientID, waiting.Client.ID)
	}
}

// TestAwaitingReplyHandler_CountsTheClientsMessagesSinceTheLastReply proves
// the Overview's "3 new messages": only the Client's Messages after the
// last Staff Message count.
func TestAwaitingReplyHandler_CountsTheClientsMessagesSinceTheLastReply(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))

	waiting := e.AnotherEngagement(fixture.NewClient(fixture.ClientName("Priya"), fixture.ClientEmail("priya@example.com")))
	seedMessage(t, e.DB, waiting.ID, "client", waiting.Client.ID, "Before the reply.")
	seedMessage(t, e.DB, waiting.ID, "staff", e.Staff.ID, "Hello.")
	seedMessage(t, e.DB, waiting.ID, "client", waiting.Client.ID, "One.")
	seedMessage(t, e.DB, waiting.ID, "client", waiting.Client.ID, "Two.")
	seedMessage(t, e.DB, waiting.ID, "client", waiting.Client.ID, "Three.")

	got := e.awaiting("")
	if len(got.Items) != 1 || got.Items[0].NewCount != 3 {
		t.Fatalf("Items = %+v, want one item with NewCount 3", got.Items)
	}
}

// TestAwaitingReplyHandler_CountsEveryMessageWhenStaffNeverReplied covers a
// thread with no Staff Message at all.
func TestAwaitingReplyHandler_CountsEveryMessageWhenStaffNeverReplied(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))

	waiting := e.waitingEngagement("Hello?")
	seedMessage(t, e.DB, waiting.ID, "client", waiting.Client.ID, "Anyone there?")

	got := e.awaiting("")
	if len(got.Items) != 1 || got.Items[0].NewCount != 2 {
		t.Fatalf("Items = %+v, want one item with NewCount 2", got.Items)
	}
}

// TestAwaitingReplyHandler_SaysTheDueDayOfABirthUnderWay proves the due day
// the Overview turns into weeks along: a birth carries it, a postpartum
// Engagement does not.
func TestAwaitingReplyHandler_SaysTheDueDayOfABirthUnderWay(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))

	birth := e.waitingEngagement("Hello?", fixture.DueDate("2027-01-04"))
	postpartum := e.waitingEngagement("Hello?", fixture.Kind(fixture.KindPostpartum), fixture.DueDate("2027-01-04"))

	got := e.awaiting("")
	byID := map[string]*string{}
	for _, item := range got.Items {
		byID[item.EngagementID] = item.DueDate
	}
	if due := byID[birth.ID]; due == nil || *due != "2027-01-04" {
		t.Fatalf("birth DueDate = %v, want 2027-01-04", due)
	}
	if due := byID[postpartum.ID]; due != nil {
		t.Fatalf("postpartum DueDate = %v, want none", *due)
	}
}

// TestAwaitingReplyHandler_ListsAThreadOnlyForTheStaffItIsFor is #4590:
// an Owner and an Admin read every thread, and anyone else only the ones on
// an Engagement they hold a granted attachment on, whatever their
// Employment type. An ended attachment and an accrued one list nothing.
func TestAwaitingReplyHandler_ListsAThreadOnlyForTheStaffItIsFor(t *testing.T) {
	a := newAgency(t)
	always := []string{admin, contractorOwner, owner}
	births := map[string]struct {
		id   string
		want []string
	}{}
	for name, on := range map[string][]string{
		"an employee and a contractor on it": {employeeOn, contractorOn},
		"an Owner on it, as the Doula":       {contractorOwner},
		"no Doula on it":                     nil,
	} {
		e := a.birth(t, a.practice, on...)
		seedMessage(t, a.db, e.ID, "client", e.Client.ID, "Question about my visit.")
		want := slices.Concat(always, on)
		slices.Sort(want)
		births[name] = struct {
			id   string
			want []string
		}{e.ID, slices.Compact(want)}
	}

	listed := map[string][]string{}
	for name, staff := range a.staff {
		srv, session := newServerWithPusher(t, a.db, staff, push.NewFakePusher())
		got := reqtest.Expect[message.AwaitingReplyResponse](t, http.MethodGet, srv.URL+"/api/practices/"+a.practice.ID+"/messages/awaiting-reply", http.StatusOK, reqtest.Session(session))
		srv.Close()
		for _, item := range got.Items {
			listed[item.EngagementID] = append(listed[item.EngagementID], name)
		}
	}
	for name, birth := range births {
		got := listed[birth.id]
		slices.Sort(got)
		if !slices.Equal(got, birth.want) {
			t.Errorf("%s: listed for %q, want %q", name, got, birth.want)
		}
	}
}

// TestAwaitingReplyHandler_OwnerOrAdminContractorSeesTheWholePractice is
// #1635: the list never narrows for an Owner or an Admin. Employment type is
// independent of
// roles (GLOSSARY.md), so an Owner or an Admin whose Membership reads
// "contractor" is real, and she reaches the whole Practice. She reads
// each Engagement whose thread awaits a reply, one she holds a granted
// Attachment on and one she does not. The same defect on the Clients
// list is #742.
func TestAwaitingReplyHandler_OwnerOrAdminContractorSeesTheWholePractice(t *testing.T) {
	cases := []struct {
		name     string
		roles    []string
		attached bool
	}{
		{"an Owner who is a contractor, with no Attachment", []string{ownerRole}, false},
		{"an Admin who is a contractor, with no Attachment", []string{adminRole}, false},
		{"an Owner who is a contractor Doula, attached to one Engagement", []string{ownerRole, doulaRole}, true},
		{"an Admin who is a contractor Doula, attached to one Engagement", []string{adminRole, doulaRole}, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, signedInAs(fixture.Roles(tc.roles...), fixture.Contractor()))
			first := e.waitingEngagement("Waiting on you.")
			if tc.attached {
				testdb.SeedGrantedAttachment(t, e.DB, first.ID, e.Staff.ID)
			}
			second := e.waitingEngagement("Also waiting.")

			out := e.awaiting("")

			got := map[string]bool{}
			for _, item := range out.Items {
				got[item.EngagementID] = true
			}
			if len(out.Items) != 2 || !got[first.ID] || !got[second.ID] {
				t.Fatalf("Items = %+v, want both Engagements that await a reply at the Practice -- an Owner or an Admin is not narrowed to her own Attachments", out.Items)
			}
		})
	}
}

// TestAwaitingReplyHandler_InvalidCursorRejected mirrors
// activityfeed.TestPracticeHandler_InvalidCursorRejected.
func TestAwaitingReplyHandler_InvalidCursorRejected(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))

	reqtest.ExpectStatus(t, http.MethodGet, e.PracticeURL("/messages/awaiting-reply?cursor=not!valid!base64!"), http.StatusBadRequest, e.SignedIn)
}

// TestAwaitingReplyHandler_PaginatesAcrossPages proves the "one request,
// no per-Engagement fan-out" AC holds across more Engagements than one
// page: a second, cursor-driven request reaches the rest, newest first,
// with no gap or duplicate at the boundary. For a Doula it also
// exercises the attached-Engagements query's own cursor branch
// (listAttachedAwaitingReply's `after != nil` path).
func TestAwaitingReplyHandler_PaginatesAcrossPages(t *testing.T) {
	for _, tc := range []struct {
		name     string
		staff    []fixture.StaffOption
		attached bool
	}{
		{"every Engagement at the Practice", []fixture.StaffOption{fixture.Owner()}, false},
		{"a Doula's own Engagements", nil, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, signedInAs(tc.staff...))

			const total = 35 // awaitingPageSize (30) + 5, to force a second page
			engagementIDs := make([]string, total)
			for i := range total {
				var engagementOpts []fixture.EngagementOption
				if tc.attached {
					engagementOpts = append(engagementOpts, fixture.WithDoula(e.Staff))
				}
				engagementIDs[i] = e.waitingEngagement("Waiting.", engagementOpts...).ID
			}

			first := e.awaiting("")
			reqtest.RequirePage(t, "first", len(first.Items), first.HasMore, first.NextCursor, 30, true)
			pagecursortest.RequireTimeAndID(t, first.NextCursor, first.Items[29].LastMessageAt, first.Items[29].EngagementID)
			second := e.awaiting("?cursor=" + *first.NextCursor)
			reqtest.RequirePage(t, "second", len(second.Items), second.HasMore, second.NextCursor, 5, false)

			seen := map[string]bool{}
			for _, item := range append(first.Items, second.Items...) {
				if seen[item.EngagementID] {
					t.Fatalf("duplicate Engagement across pages: %s", item.EngagementID)
				}
				seen[item.EngagementID] = true
			}
			for _, id := range engagementIDs {
				if !seen[id] {
					t.Fatalf("Engagement %s missing from both pages combined", id)
				}
			}
		})
	}
}
