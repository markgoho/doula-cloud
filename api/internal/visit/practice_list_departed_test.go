package visit_test

import (
	"net/url"
	"slices"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/fixture"
)

func TestPracticeSchedule_AVisitStaysWhenItsDoulaHasLeft(t *testing.T) {
	for name, tc := range map[string]struct {
		leave func(*scheduleEnv, fixture.StaffRecord)
		shown string
	}{
		"the Membership ended":  {func(f *scheduleEnv, who fixture.StaffRecord) { f.EndMembership(who) }, "Other Doula"},
		"the login was deleted": {func(f *scheduleEnv, who fixture.StaffRecord) { f.DeleteLogin(who) }, activity.DepartedStaffName},
	} {
		t.Run(name, func(t *testing.T) {
			f := newScheduleEnv(t, fixture.Owner())
			tc.leave(f, f.otherDoula)

			all := f.readSchedule(nil)
			if got := visitIDs(all); !slices.Equal(got, []string{f.soonVisit, f.laterVisit}) {
				t.Fatalf("schedule = %v, want both Visits", got)
			}
			wantVisitCount(t, all, 2)

			theirs := f.readSchedule(url.Values{staffParameter: {f.otherDoula.ID}})
			if got := visitIDs(theirs); !slices.Equal(got, []string{f.laterVisit}) {
				t.Fatalf("narrowed to them = %v, want %s", got, f.laterVisit)
			}
			wantVisitCount(t, theirs, 1)
			if v := theirs.Items[0]; v.StaffID != f.otherDoula.ID || v.StaffName != tc.shown {
				t.Fatalf("assignee = %s/%s, want %s/%s", v.StaffID, v.StaffName, f.otherDoula.ID, tc.shown)
			}
		})
	}
}
