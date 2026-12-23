package oncall_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/oncall"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestPanel_AContractorReadsOnlyABirthSheIsOn(t *testing.T) {
	e := newEnv(t)
	contractor := fixture.Staff(t, e.DB, e.Practice, fixture.Contractor())
	asContractor := e.As(contractor)

	reqtest.ExpectStatus(t, http.MethodGet, e.panelURL(), http.StatusNotFound, asContractor)

	testdb.SeedGrantedAttachment(t, e.DB, e.Birth.ID, contractor.ID)
	panel := reqtest.Expect[oncall.EngagementOnCall](t, http.MethodGet, e.panelURL(), http.StatusOK, asContractor)
	if panel.Window == nil || len(panel.Doulas) != 2 {
		t.Fatalf("panel = %+v, want the window and both Doulas on her own birth", panel)
	}
}

func TestPanel_StatesWhyThereIsNoWindow(t *testing.T) {
	e := newEnv(t)

	e.Exec(`UPDATE engagements SET due_date = NULL WHERE id = $1`, e.Birth.ID)
	if panel := e.panel(); panel.NoWindowReason != oncall.NoWindowNoDueDate || panel.Window != nil {
		t.Fatalf("panel = %+v, want no window for want of a due date", panel)
	}

	e.Exec(`UPDATE engagement_attachments SET ended_at = now(), ended_by = staff_id, ended_reason = 'taken_off' WHERE engagement_id = $1`, e.Birth.ID)
	if panel := e.panel(); panel.NoWindowReason != oncall.NoWindowNoDueDateNoDoula {
		t.Fatalf("panel = %+v, want no window for want of a due date and a Doula, as the roster says", panel)
	}

	unknown := e.PracticeURL("/engagements/00000000-0000-0000-0000-000000000000/on-call")
	reqtest.ExpectStatus(t, http.MethodGet, unknown, http.StatusNotFound, e.SignedIn)
}
