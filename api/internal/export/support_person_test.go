package export_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestHandler_ExportsSupportPeopleWithoutTheirAddress(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	person := fixture.SupportPerson(t, e.DB, e.Engagement, "Alex Rivera", true)
	elsewhere := fixture.Engagement(t, e.DB, fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice")))
	testdb.SeedSupportInvite(t, e.DB, elsewhere.ID, "Not ours", "x@example.com")

	// jscpd:ignore-start -- every entity's export test fetches the archive and unzips it the same way
	resp := reqtest.Do(t, http.MethodGet, e.exportURL(), e.SignedIn)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	files := readZIP(t, reqtest.ReadBody(t, resp))
	// jscpd:ignore-end

	row := onlyRow(t, "support_person.csv", parseCSV(t, files["support_person.csv"]))
	if row.get("id") != person.ID || row.get("engagement_id") != e.Engagement.ID || row.get("name") != "Alex Rivera" || row.get("sees_messages") != "true" || row.get("state") == "removed" {
		t.Fatalf("row = %v", row.cells)
	}
	for _, cell := range row.cells {
		if cell == person.PortalUID || cell == person.PortalUID+"@example.com" {
			t.Fatalf("row = %v, want neither the login nor the address", row.cells)
		}
	}
}
