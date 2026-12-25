package visitlist_test

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visitlist"
)

const day = 24 * time.Hour

func TestList_BothSidesReadWhoAddedEachItem(t *testing.T) {
	e := newEnv(t, fixture.SignedInAs(fixture.StaffName("Priya Raman")))
	next := e.planned(day, 0)
	e.clientAdds("  How the car   seat goes in ")
	e.MoveClockTo(now.Add(time.Minute))
	e.staffAddsNightFeeds()

	list := e.portalList()
	if !list.CanAdd || list.HasEnded || len(list.Items) != 2 {
		t.Fatalf("list = %+v, want two items and room for more", list)
	}
	if mine := list.Items[0]; mine.Text != carSeat || !mine.IsYours || mine.AddedBy != "" || mine.IsDone {
		t.Fatalf("own item = %+v", mine)
	}
	if theirs := list.Items[1]; theirs.IsYours || theirs.AddedBy != "Priya Raman" {
		t.Fatalf("Staff item = %+v", theirs)
	}

	v := e.visits().Upcoming[0]
	if v.VisitID != next || !v.TakesListItems || len(v.ListItems) != 2 {
		t.Fatalf("visit = %+v, want the list on it", v)
	}
	if v.ListItems[0].AddedBy != clientsMe || !v.ListItems[0].AddedAt.Equal(now) || v.ListItems[1].AddedBy != "Priya Raman" {
		t.Fatalf("items = %+v", v.ListItems)
	}
}

func TestList_WhatIsDoneComesLast(t *testing.T) {
	e := newEnv(t)
	next := e.planned(day, 0)
	first := e.clientAdds(carSeat)
	e.MoveClockTo(now.Add(time.Minute))
	e.clientAdds(feeding)
	e.done(first.ItemID)

	requireTexts(t, "the Client's list", e.clientReads(), feeding, carSeat)
	requireTexts(t, "the Visit", e.onVisit(next), feeding, carSeat)
}

func TestList_AStaffMemberWhoLeftIsStillAccountedFor(t *testing.T) {
	e := newEnv(t, fixture.SignedInAs(fixture.Owner()))
	e.planned(day, 0)
	leaver := e.Colleague(fixture.StaffName("Joss Lee"))
	item := reqtest.Expect[visitlist.Item](t, http.MethodPost, e.staffURL(""), http.StatusCreated, e.As(leaver), words(feeding))
	reqtest.ExpectStatus(t, http.MethodPut, e.staffURL("/"+item.ItemID+"/done"), http.StatusOK, e.As(leaver))
	if got := e.portalList().Items[0]; got.AddedBy != "Joss Lee" {
		t.Fatalf("Client reads %+v, want the Staff member named while still at the Practice", got)
	}
	e.Exec(`DELETE FROM practice_memberships WHERE staff_id = $1`, leaver.ID)

	if got := e.portalList().Items[0]; got.IsYours || got.AddedBy != "Your doula's practice" {
		t.Fatalf("Client reads %+v, want the Practice named", got)
	}
	if got := e.visits().Upcoming[0].ListItems[0]; got.AddedBy != activity.DepartedStaffName || got.DoneBy != got.AddedBy {
		t.Fatalf("Staff read %+v", got)
	}
}

// The rule of #3934, read at each instant rather than moved by a job: what is
// open is on the next Visit, and what is done stays where it was done.
func TestList_OpenItemsAreOnWhicheverVisitIsNext(t *testing.T) {
	e := newEnv(t)
	first := e.planned(day, 2*time.Hour)
	second := e.planned(3*day, 0)
	kept := e.clientAdds(carSeat)
	e.clientAdds(feeding)
	open := func() []string { return []string{carSeat, feeding} }
	sorted := func(got []string) []string { slices.Sort(got); return got }

	requireTexts(t, "the first Visit", sorted(e.onVisit(first)), open()...)
	requireTexts(t, "the second Visit", e.onVisit(second))

	e.later(now.Add(day + time.Hour))
	requireTexts(t, "the first Visit while it goes on", sorted(e.onVisit(first)), open()...)
	e.done(kept.ItemID)

	e.later(now.Add(day + 3*time.Hour))
	requireTexts(t, "the first Visit once over", e.onVisit(first), carSeat)
	requireTexts(t, "the second Visit", e.onVisit(second), feeding)
	requireTexts(t, "the Client's list", e.clientReads(), feeding)

	sooner := e.planned(2*day, 0)
	requireTexts(t, "a Visit added sooner", e.onVisit(sooner), feeding)
	requireTexts(t, "the second Visit", e.onVisit(second))

	e.move(sooner, 5*day)
	requireTexts(t, "the second Visit, next again", e.onVisit(second), feeding)

	e.cancel(second)
	requireTexts(t, "the moved Visit", e.onVisit(sooner), feeding)

	e.cancel(sooner)
	if got := e.visits(); len(got.WaitingListItems) != 1 || got.WaitingListItems[0].Text != feeding {
		t.Fatalf("waiting = %+v, want the open item with no Visit to come", got.WaitingListItems)
	}
	if list := e.portalList(); list.CanAdd || len(list.Items) != 1 {
		t.Fatalf("Client's list = %+v, want the item kept and no adding", list)
	}

	later := e.planned(9*day, 0)
	requireTexts(t, "the next Visit added", e.onVisit(later), feeding)
	if got := e.visits().WaitingListItems; len(got) != 0 {
		t.Fatalf("waiting = %+v, want none", got)
	}
}

// A Visit with no planned end is over at its start (GLOSSARY.md, Visit).
func TestDone_NamesTheVisitItWasDoneFor(t *testing.T) {
	t.Run("the day before", func(t *testing.T) {
		e := newEnv(t)
		next := e.planned(day, 0)
		got := e.done(e.clientAdds(carSeat).ItemID)
		if got.DoneAt == nil || !got.DoneAt.Equal(now) || got.DoneBy != e.Staff.Name {
			t.Fatalf("item = %+v, want who and when", got)
		}
		requireTexts(t, "the Visit", e.onVisit(next), carSeat)
		if list := e.portalList(); len(list.Items) != 1 || !list.Items[0].IsDone {
			t.Fatalf("Client's list = %+v, want it shown done", list)
		}
	})
	t.Run("after a Visit with no planned end began, and none to come", func(t *testing.T) {
		e := newEnv(t)
		began := e.planned(day, 0)
		item := e.clientAdds(carSeat)
		e.later(now.Add(day + 15*time.Minute))
		e.done(item.ItemID)
		requireTexts(t, "the Visit that began", e.onVisit(began), carSeat)
	})
	t.Run("after it began, with another to come", func(t *testing.T) {
		e := newEnv(t)
		e.planned(day, 0)
		after := e.planned(2*day, 0)
		item := e.clientAdds(carSeat)
		e.later(now.Add(day + 15*time.Minute))
		e.done(item.ItemID)
		requireTexts(t, "the Visit to come", e.onVisit(after), carSeat)
	})
	t.Run("and stays there when it is moved or canceled", func(t *testing.T) {
		e := newEnv(t)
		next := e.planned(day, 0)
		after := e.planned(2*day, 0)
		e.done(e.clientAdds(carSeat).ItemID)
		e.move(next, 6*day)
		requireTexts(t, "the moved Visit", e.onVisit(next), carSeat)
		e.cancel(next)
		requireTexts(t, "the canceled Visit", e.onVisit(next), carSeat)
		requireTexts(t, "the other", e.onVisit(after))
	})
}

func TestList_AnEarlierPageCarriesItsOwnDoneItemsAndNoOpenOne(t *testing.T) {
	e := newEnv(t)
	oldest := e.planned(-60*day, 0)
	for i := range 31 {
		e.planned(-time.Duration(i+1)*day, 0)
	}
	item := testdb.SeedVisitListItem(t, e.DB, e.Engagement.ID, carSeat)
	e.Exec(`UPDATE visit_list_items SET done_at = now(), done_by_staff_id = $2, done_visit_id = $3 WHERE id = $1`, item, e.Staff.ID, oldest)
	testdb.SeedVisitListItem(t, e.DB, e.Engagement.ID, feeding)

	first := e.visits()
	if len(first.WaitingListItems) != 1 {
		t.Fatalf("first page waiting = %+v, want the open item", first.WaitingListItems)
	}
	second := reqtest.Expect[struct {
		Items []struct {
			VisitID   string           `json:"visitId"`
			ListItems []visitlist.Item `json:"listItems"`
		} `json:"items"`
		WaitingListItems []visitlist.Item `json:"waitingListItems"`
	}](t, http.MethodPost, e.PracticeURL("/engagements/"+e.Engagement.ID+"/visits/list"), http.StatusOK, e.SignedIn,
		reqtest.JSON(pagecursor.ListRequest{Cursor: *first.NextCursor}))
	last := second.Items[len(second.Items)-1]
	if last.VisitID != oldest || len(last.ListItems) != 1 || last.ListItems[0].Text != carSeat || len(second.WaitingListItems) != 0 {
		t.Fatalf("second page = %+v", second)
	}
}

func change(text, was string) reqtest.Option {
	return reqtest.JSON(visitlist.ChangeInput{Text: text, Was: was})
}

func TestClient_ChangesAndRemovesOnlyWhatTheyAdded(t *testing.T) {
	e := newEnv(t)
	e.planned(day, 0)
	mine, theirs := e.clientAdds(carSeat), e.staffAddsNightFeeds()

	got := reqtest.Expect[visitlist.PortalItem](t, http.MethodPut, e.portalURL("/"+mine.ItemID), http.StatusOK, e.AsClient, change(hospital, carSeat))
	if got.Text != hospital || got.ItemID != mine.ItemID {
		t.Fatalf("changed = %+v", got)
	}
	reqtest.ExpectStatus(t, http.MethodPut, e.portalURL("/"+mine.ItemID), http.StatusOK, e.AsClient, change(hospital, carSeat))
	if stale := refuse(t, http.MethodPut, e.portalURL("/"+mine.ItemID), http.StatusConflict, e.AsClient, change("Bath time", carSeat)); stale.Message != visitlist.MsgChanged {
		t.Fatalf("stale change = %+v", stale)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE action = 'visit_list_item_changed'`); n != 1 {
		t.Fatalf("change entries = %d, want one for the one change", n)
	}

	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		if got := refuse(t, method, e.portalURL("/"+theirs.ItemID), http.StatusForbidden, e.AsClient, change("Mine now", feeding)); got.Message != visitlist.MsgNotYours {
			t.Fatalf("%s on a Staff item = %+v", method, got)
		}
	}

	reqtest.ExpectStatus(t, http.MethodDelete, e.portalURL("/"+mine.ItemID), http.StatusNoContent, e.AsClient)
	requireTexts(t, "the list", e.clientReads(), feeding)
	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		if got := refuse(t, method, e.portalURL("/"+mine.ItemID), http.StatusNotFound, e.AsClient, change("Back again", hospital)); got.Message != visitlist.MsgGone {
			t.Fatalf("%s on a removed item = %+v", method, got)
		}
	}
	if got := refuse(t, http.MethodPut, e.staffURL("/"+mine.ItemID+"/done"), http.StatusNotFound, e.SignedIn); got.Message != visitlist.MsgGone {
		t.Fatalf("done on a removed item = %+v", got)
	}

	finished := e.clientAdds(carSeat)
	e.done(finished.ItemID)
	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		if got := refuse(t, method, e.portalURL("/"+finished.ItemID), http.StatusConflict, e.AsClient, change("Later", carSeat)); got.Message != visitlist.MsgDone {
			t.Fatalf("%s on a done item = %+v", method, got)
		}
	}
	for _, bad := range []reqtest.Option{reqtest.RawJSON([]byte("no")), change(" ", carSeat)} {
		resp := reqtest.Do(t, http.MethodPut, e.portalURL("/"+finished.ItemID), e.AsClient, bad)
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusBadRequest && resp.StatusCode != http.StatusUnprocessableEntity {
			t.Fatalf("status = %d, want the body refused", resp.StatusCode)
		}
	}
}

// An Owner is no wider than any other Staff member: each changes and removes
// only the open items they added.
func TestStaff_ChangeAndRemoveOnlyWhatTheyAdded(t *testing.T) {
	e := newEnv(t, fixture.SignedInAs(fixture.Owner()))
	next := e.planned(day, 0)
	mine := e.staffAddsNightFeeds().ItemID
	if got := e.visits().Upcoming[0].ListItems[0]; got.AddedByStaffID != e.Staff.ID {
		t.Fatalf("item = %+v, want the Staff member's id on it", got)
	}
	colleague := e.Colleague()
	e.MoveClockTo(now.Add(time.Minute))
	theirs := reqtest.Expect[visitlist.Item](t, http.MethodPost, e.staffURL(""), http.StatusCreated, e.As(colleague), words(carSeat)).ItemID
	clients := e.clientAdds(carSeat).ItemID
	url := e.staffURL("/" + mine)

	key := reqtest.Header("Idempotency-Key", "once")
	for range 2 {
		if got := reqtest.Expect[visitlist.Item](t, http.MethodPut, url, http.StatusOK, e.SignedIn, key, change("  Night   feeds, both ", feeding)); got.Text != "Night feeds, both" || got.ItemID != mine {
			t.Fatalf("changed = %+v", got)
		}
	}
	reqtest.ExpectStatus(t, http.MethodPut, url, http.StatusOK, e.SignedIn, change("Night feeds, both", feeding))
	if got := refuse(t, http.MethodPut, url, http.StatusConflict, e.SignedIn, change("Bath time", feeding)); got.Message != visitlist.MsgChanged {
		t.Fatalf("stale change = %+v", got)
	}
	reqtest.ExpectStatus(t, http.MethodPut, url, http.StatusUnprocessableEntity, e.SignedIn, change(" ", "Night feeds, both"))
	reqtest.ExpectStatus(t, http.MethodPut, url, http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte("no")))

	finished := e.staffAddsNightFeeds().ItemID
	e.done(finished)
	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		for whose, item := range map[string]string{"a colleague's": theirs, "the Client's": clients} {
			if got := refuse(t, method, e.staffURL("/"+item), http.StatusForbidden, e.SignedIn, change("Mine now", carSeat)); got.Message != visitlist.MsgNotYours {
				t.Fatalf("%s on %s item = %+v", method, whose, got)
			}
		}
		if got := refuse(t, method, url, http.StatusForbidden, e.As(colleague), change("Mine now", "Night feeds, both")); got.Message != visitlist.MsgNotYours {
			t.Fatalf("%s by a colleague = %+v", method, got)
		}
		if got := refuse(t, method, e.staffURL("/"+finished), http.StatusConflict, e.SignedIn, change("Later", feeding)); got.Message != visitlist.MsgDone {
			t.Fatalf("%s on a done item = %+v", method, got)
		}
	}
	requireTexts(t, "the list", e.onVisit(next), "Night feeds, both", carSeat, carSeat, feeding)

	reqtest.ExpectStatus(t, http.MethodDelete, url, http.StatusNoContent, e.SignedIn)
	requireTexts(t, "the list", e.onVisit(next), carSeat, carSeat, feeding)
	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		if got := refuse(t, method, url, http.StatusNotFound, e.SignedIn, change("Back again", "Night feeds, both")); got.Message != visitlist.MsgGone {
			t.Fatalf("%s on a removed item = %+v", method, got)
		}
	}

	for _, action := range []string{"changed", "removed"} {
		want := fmt.Sprintf("visit_list_item_%s by %s item %s visit %s", action, e.Staff.ID, mine, next)
		about := slices.DeleteFunc(e.ledger(), func(entry string) bool { return !strings.HasPrefix(entry, "visit_list_item_"+action) })
		if !slices.Equal(about, []string{want}) {
			t.Fatalf("ledger = %v, want only %q", about, want)
		}
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE diff::text ILIKE '%night feeds%'`); n != 0 {
		t.Fatal("the ledger carries the words")
	}
}

// Every act is on the Engagement's ledger with who did it, and none carries
// the words.
func TestLedger_SaysWhoDidWhatAndNeverTheWords(t *testing.T) {
	e := newEnv(t)
	next := e.planned(day, 0)
	mine, removed := e.clientAdds(carSeat).ItemID, e.clientAdds("Something private").ItemID
	reqtest.ExpectStatus(t, http.MethodPut, e.portalURL("/"+mine), http.StatusOK, e.AsClient, reqtest.JSON(visitlist.ChangeInput{Text: hospital, Was: carSeat}))
	theirs := e.staffAddsNightFeeds().ItemID
	e.done(theirs)
	e.done(theirs)
	e.cancel(next)
	reqtest.ExpectStatus(t, http.MethodDelete, e.portalURL("/"+removed), http.StatusNoContent, e.AsClient)

	entry := func(action, actor, item, visitID string) string {
		return fmt.Sprintf("visit_list_item_%s by %s item %s visit %s", action, actor, item, visitID)
	}
	client, staff := e.Engagement.Client.ID, e.Staff.ID
	want := []string{
		entry("added", client, mine, next), entry("added", client, removed, next), entry("changed", client, mine, next),
		entry("added", staff, theirs, next), entry("done", staff, theirs, next), entry("removed", client, removed, "none"),
	}
	got := e.ledger()
	slices.Sort(got)
	slices.Sort(want)
	if !slices.Equal(got, want) {
		t.Fatalf("ledger =\n%s\nwant\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
	for _, text := range []string{carSeat, hospital, feeding, "Something private"} {
		if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE diff::text LIKE '%' || $1 || '%'`, text); n != 0 {
			t.Fatalf("the ledger carries %q", text)
		}
	}
	for _, outbox := range []string{"staff_notice_outbox", "visit_request_notice_outbox"} {
		if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM `+outbox); n != 0 {
			t.Fatalf("%s holds %d rows, want nobody told", outbox, n)
		}
	}
}

func TestAdd_ARepeatedRequestAddsOneItem(t *testing.T) {
	e := newEnv(t)
	e.planned(day, 0)
	key := reqtest.Header("Idempotency-Key", "once")

	if first, again := e.clientAdds(carSeat, key), e.clientAdds(carSeat, key); first != again {
		t.Fatalf("repeat = %+v, want %+v", again, first)
	}
	if first, again := e.staffAddsNightFeeds(key), e.staffAddsNightFeeds(key); first.ItemID != again.ItemID {
		t.Fatalf("repeat = %+v, want %+v", again, first)
	}

	if n := len(e.clientReads()); n != 2 {
		t.Fatalf("items = %d, want one from each", n)
	}
}

// refusesAdds sends an add from each side and requires the same refusal.
func (e *env) refusesAdds(want int, message string) {
	e.T.Helper()
	for side, c := range map[string]struct {
		url  string
		sent reqtest.Option
	}{"the Client": {e.portalURL(""), e.AsClient}, "Staff": {e.staffURL(""), e.SignedIn}} {
		if got := refuse(e.T, http.MethodPost, c.url, want, c.sent, words(carSeat)); !strings.Contains(got.Message, message) {
			e.T.Fatalf("%s: %+v, want %q", side, got, message)
		}
	}
}

func TestAdd_IsRefusedWithNoVisitToCome(t *testing.T) {
	e := newEnv(t)
	e.planned(-day, 0)
	e.refusesAdds(http.StatusConflict, visitlist.MsgNoVisit)
}

func TestAdd_IsRefusedOnceTheListIsFull(t *testing.T) {
	e := newEnv(t)
	e.planned(day, 0)
	var last string
	for range visitlist.MaxOpen {
		last = testdb.SeedVisitListItem(t, e.DB, e.Engagement.ID, carSeat)
	}
	e.refusesAdds(http.StatusConflict, visitlist.MsgFull)
	e.done(last)
	e.clientAdds(feeding)
}

func TestAdd_RefusesWordsItCannotTake(t *testing.T) {
	e := newEnv(t)
	e.planned(day, 0)
	for text, message := range map[string]string{"   ": visitlist.MsgNoText, strings.Repeat("é", 201): visitlist.MsgTextLength} {
		got := refuse(t, http.MethodPost, e.portalURL(""), http.StatusUnprocessableEntity, e.AsClient, words(text))
		if got.Code != apierr.CodeInvalidArgument || got.Details["text"] != message {
			t.Fatalf("error = %+v, want %q", got, message)
		}
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.staffURL(""), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte("no")))
	e.clientAdds(strings.Repeat("é", 200))
}

func TestAdd_AClientsAddsAreRateLimited(t *testing.T) {
	e := newEnv(t)
	for range 120 {
		reqtest.ExpectStatus(t, http.MethodPost, e.portalURL(""), http.StatusConflict, e.AsClient, words(carSeat))
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.portalURL(""), http.StatusTooManyRequests, e.AsClient, words(carSeat))
}

// Once care has ended nothing is added or changed. What is left can still be
// removed by whoever added it and marked done by Staff, as a Visit's notes can
// still be written.
func TestEndedCare_TakesNothingNew(t *testing.T) {
	e := newEnv(t)
	e.planned(day, 0)
	mine, other, staffs := e.clientAdds(carSeat), e.clientAdds(feeding), e.staffAddsNightFeeds()
	e.Exec(`UPDATE engagements SET status = 'completed', ending_reason = $2, birth_outcome = $3 WHERE id = $1`, e.Engagement.ID,
		testdb.EndingReasonForStatus("completed"), testdb.BirthOutcomeForStatus("completed"))

	e.refusesAdds(http.StatusConflict, visitlist.MsgCareEnded)
	if got := refuse(t, http.MethodPut, e.portalURL("/"+mine.ItemID), http.StatusConflict, e.AsClient, change(hospital, carSeat)); got.Message != visitlist.MsgCareEnded {
		t.Fatalf("the Client's change = %+v", got)
	}
	if got := refuse(t, http.MethodPut, e.staffURL("/"+staffs.ItemID), http.StatusConflict, e.SignedIn, change(hospital, feeding)); got.Message != visitlist.MsgCareEnded {
		t.Fatalf("the Staff member's change = %+v", got)
	}
	if list := e.portalList(); list.CanAdd || !list.HasEnded || len(list.Items) != 3 {
		t.Fatalf("list = %+v, want all kept and no adding", list)
	}
	if e.visits().Upcoming[0].TakesListItems {
		t.Fatal("the Visit still takes items")
	}

	reqtest.ExpectStatus(t, http.MethodDelete, e.portalURL("/"+mine.ItemID), http.StatusNoContent, e.AsClient)
	reqtest.ExpectStatus(t, http.MethodDelete, e.staffURL("/"+staffs.ItemID), http.StatusNoContent, e.SignedIn)
	e.done(other.ItemID)
}

func TestErasedClient_TakesNothingNew(t *testing.T) {
	e := newEnv(t)
	e.planned(day, 0)
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)

	got := refuse(t, http.MethodPost, e.staffURL(""), http.StatusConflict, e.SignedIn, words(carSeat))
	if !strings.Contains(got.Message, "erased") {
		t.Fatalf("error = %+v", got)
	}
	reqtest.ExpectStatus(t, http.MethodPut, e.staffURL("/"+nobodyID), http.StatusConflict, e.SignedIn, change(carSeat, feeding))
	for method, url := range map[string]string{http.MethodPost: e.portalURL(""), http.MethodPut: e.portalURL("/" + nobodyID)} {
		resp := reqtest.Do(t, method, url, e.AsClient, words(carSeat))
		_ = resp.Body.Close()
		if resp.StatusCode < 400 || resp.StatusCode >= 500 {
			t.Fatalf("%s = %d, want it refused", method, resp.StatusCode)
		}
	}
}

// An item is reached only through its own Engagement: another Client of the
// same Practice, the same Client's other Engagement, another Practice, and a
// contractor with no Attachment are each refused, and it is left as it was.
func TestReach_AnItemAnswersOnlyThroughItsOwnEngagement(t *testing.T) {
	e := newEnv(t, fixture.SignedInAs(fixture.Owner(), fixture.Doula()))
	e.planned(day, 0)
	item := e.clientAdds(carSeat).ItemID
	staffs := e.staffAddsNightFeeds().ItemID
	take := change("Taken", carSeat)

	neighbor := fixture.Engagement(t, e.DB, e.Practice, fixture.ForClient(fixture.Client(t, e.DB, e.Practice, fixture.WithPortalLogin())))
	neighborsURL := e.URL("/api/portal/engagements/" + neighbor.ID + "/visit-list/" + item)
	asNeighbor := e.As(neighbor.Client)
	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		reqtest.ExpectStatus(t, method, neighborsURL, http.StatusNotFound, asNeighbor, take)
		reqtest.ExpectStatus(t, method, e.portalURL("/"+item), http.StatusForbidden, asNeighbor, take)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(""), http.StatusForbidden, asNeighbor)
	reqtest.ExpectStatus(t, http.MethodPost, e.portalURL(""), http.StatusForbidden, asNeighbor, words(carSeat))
	neighborsStaffURL := e.PracticeURL("/engagements/" + neighbor.ID + "/visit-list/")
	reqtest.ExpectStatus(t, http.MethodPut, neighborsStaffURL+item+"/done", http.StatusNotFound, e.SignedIn)
	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		reqtest.ExpectStatus(t, method, neighborsStaffURL+staffs, http.StatusNotFound, e.SignedIn, take)
	}

	otherCare := fixture.Engagement(t, e.DB, e.Practice, fixture.ForClient(e.Engagement.Client))
	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		reqtest.ExpectStatus(t, method, e.URL("/api/portal/engagements/"+otherCare.ID+"/visit-list/"+item), http.StatusNotFound, e.AsClient, take)
	}

	elsewhere := fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice"))
	stranger := fixture.Staff(t, e.DB, elsewhere, fixture.Owner())
	base := e.URL("/api/practices/" + elsewhere.ID + "/engagements/" + e.Engagement.ID + "/visit-list")
	reqtest.ExpectStatus(t, http.MethodPost, base, http.StatusNotFound, e.As(stranger), words(carSeat))
	reqtest.ExpectStatus(t, http.MethodPut, base+"/"+item+"/done", http.StatusNotFound, e.As(stranger))
	reqtest.ExpectStatus(t, http.MethodPut, e.staffURL("/"+item+"/done"), http.StatusForbidden, e.As(stranger))

	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		reqtest.ExpectStatus(t, method, base+"/"+staffs, http.StatusNotFound, e.As(stranger), take)
		reqtest.ExpectStatus(t, method, e.staffURL("/"+staffs), http.StatusForbidden, e.As(stranger), take)
	}

	contractor := e.Colleague(fixture.Contractor())
	contractors := testdb.SeedVisitListItem(t, e.DB, e.Engagement.ID, carSeat)
	e.Exec(`UPDATE visit_list_items SET added_by_staff_id = $2 WHERE id = $1`, contractors, contractor.ID)
	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		reqtest.ExpectStatus(t, method, e.staffURL("/"+contractors), http.StatusNotFound, e.As(contractor), take)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.staffURL(""), http.StatusNotFound, e.As(contractor), words(carSeat))
	reqtest.ExpectStatus(t, http.MethodPut, e.staffURL("/"+item+"/done"), http.StatusNotFound, e.As(contractor))
	testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, contractor.ID)
	reqtest.ExpectStatus(t, http.MethodPost, e.staffURL(""), http.StatusCreated, e.As(contractor), words(feeding))
	reqtest.ExpectStatus(t, http.MethodPut, e.staffURL("/"+contractors), http.StatusOK, e.As(contractor), take)
	reqtest.ExpectStatus(t, http.MethodDelete, e.staffURL("/"+contractors), http.StatusNoContent, e.As(contractor))

	for _, url := range []string{e.staffURL("/nope/done"), e.staffURL("/nope"), e.portalURL("/nope")} {
		sent := e.SignedIn
		if url == e.portalURL("/nope") {
			sent = e.AsClient
		}
		reqtest.ExpectStatus(t, http.MethodPut, url, http.StatusBadRequest, sent, take)
	}
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT body FROM visit_list_items WHERE id = $1 AND done_at IS NULL`, item); got != carSeat {
		t.Fatalf("item = %q, want it as it was", got)
	}
}
