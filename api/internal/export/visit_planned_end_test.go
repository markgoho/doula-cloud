package export_test

import "testing"

func TestHandler_ExportCarriesAVisitsPlannedEnd(t *testing.T) {
	e := newEnv(t)
	engagement := e.AnotherEngagement()
	e.Exec(`INSERT INTO visits (engagement_id, staff_id, scheduled_at, scheduled_end_at)
		 VALUES ($1, $2, '2027-03-10T22:00:00Z', '2027-03-11T06:00:00Z')`, engagement.ID, e.Staff.ID)

	row := onlyRow(t, "visit.csv", e.csvFile("visit.csv"))

	if got := row.get("scheduled_end_at"); got != "2027-03-11 06:00:00+00" {
		t.Errorf("scheduled_end_at = %q, want the planned end", got)
	}
}
