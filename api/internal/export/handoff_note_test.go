package export_test

import (
	"testing"

	"doula-cloud/api/internal/fixture"
)

func TestHandler_ExportsHandoffNotesOfThisPracticeOnly(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice"))
	elsewhere := fixture.Engagement(t, e.DB, other)
	insert := `INSERT INTO engagement_handoff_notes (practice_id, engagement_id, author_staff_id, body, created_at)
		 VALUES ($1, $2, $3, $4, '2027-03-10T22:00:00Z')`
	e.Exec(insert, e.Practice.ID, e.Engagement.ID, e.Staff.ID, "Lights low")
	e.Exec(insert, other.ID, elsewhere.ID, fixture.Staff(t, e.DB, other).ID, "Not theirs")

	row := onlyRow(t, "handoff_note.csv", e.csvFile("handoff_note.csv"))

	if row.get("engagement_id") != e.Engagement.ID || row.get("author_staff_id") != e.Staff.ID ||
		row.get("body") != "Lights low" || row.get("created_at") != "2027-03-10 22:00:00+00" {
		t.Fatalf("row = %v", row.cells)
	}
}
