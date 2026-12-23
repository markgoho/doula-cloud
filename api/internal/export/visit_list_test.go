package export_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestHandler_ExportsVisitListItemsOfThisPracticeOnly(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	itemID := testdb.SeedVisitListItem(t, e.DB, e.Engagement.ID, "The car seat")
	elsewhere := fixture.Engagement(t, e.DB, fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice")))
	testdb.SeedVisitListItem(t, e.DB, elsewhere.ID, "Not ours")

	// jscpd:ignore-start -- every entity's export test fetches the archive and unzips it the same way
	resp := reqtest.Do(t, http.MethodGet, e.exportURL(), e.SignedIn)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	files := readZIP(t, reqtest.ReadBody(t, resp))
	// jscpd:ignore-end

	row := onlyRow(t, "visit_list_item.csv", parseCSV(t, files["visit_list_item.csv"]))
	if row.get("id") != itemID || row.get("engagement_id") != e.Engagement.ID || row.get("body") != "The car seat" || row.get("added_by_staff_id") != "" {
		t.Fatalf("row = %v, want the Practice's own item, added by its Client", row.cells)
	}
}
