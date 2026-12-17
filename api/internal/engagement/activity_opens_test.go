package engagement_test

import (
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/fixture"
)

// #3623: a ledger entry carries its id and group, and what it opens for
// the reader; one that opens nothing for her carries no target.
func TestListActivity_EntriesCarryTheirIDGroupAndWhatTheyOpen(t *testing.T) {
	e := newEnv(t, fixture.SignedInAs(fixture.Owner()))
	e.seedActivity(activity.ActionDueDateChanged, activity.StaffActor(e.Staff.ID))
	e.seedActivity(activity.ActionInvoiceMedicaidOverride, activity.StaffActor(e.Staff.ID))

	items := e.activityAs(e.Staff).Items
	if len(items) != 2 {
		t.Fatalf("items = %+v, want 2", items)
	}
	medicaid, due := items[0], items[1]
	if due.ID == "" || due.Group != string(activity.GroupCare) || due.Opens == nil ||
		due.Opens.Kind != activity.TargetEngagement || due.Opens.EngagementID != e.Engagement.ID {
		t.Errorf("due date entry = %+v, opens %+v, want an id, care and the Engagement", due, due.Opens)
	}
	if medicaid.ID == due.ID || medicaid.Group != string(activity.GroupMoney) || medicaid.Opens != nil {
		t.Errorf("Medicaid entry = %+v, want its own id, money and nothing to open", medicaid)
	}
}
