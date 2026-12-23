package visit_test

import (
	"testing"

	"doula-cloud/api/internal/testdb"
)

func TestListHandler_AnItemDoneIsOnTheVisitItWasDoneFor(t *testing.T) {
	e := newEnv(t)
	visitID := seedVisit(t, e.DB, e.Engagement.ID, e.Staff.ID)
	itemID := testdb.SeedVisitListItem(t, e.DB, e.Engagement.ID, "The car seat")
	e.Exec(`UPDATE visit_list_items SET done_at = now(), done_by_staff_id = $2, done_visit_id = $3 WHERE id = $1`, itemID, e.Staff.ID, visitID)
	testdb.SeedVisitListItem(t, e.DB, e.Engagement.ID, "Night feeds")

	list := e.list("")

	if len(list.Upcoming) != 1 || len(list.Upcoming[0].ListItems) != 1 || list.Upcoming[0].ListItems[0].ItemID != itemID {
		t.Fatalf("upcoming = %+v, want the done item on its Visit", list.Upcoming)
	}
	if len(list.WaitingListItems) != 1 || list.Upcoming[0].TakesListItems {
		t.Fatalf("waiting = %+v, want the open item, since no Visit has a day", list.WaitingListItems)
	}
}
