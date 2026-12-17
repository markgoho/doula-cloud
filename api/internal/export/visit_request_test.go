package export_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestHandler_ExportsVisitRequestsOfThisPracticeOnly(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement())
	requestID := testdb.SeedVisitRequest(t, e.DB, e.Engagement.ID, "2026-12-21", "2026-12-22")
	e.Exec(`UPDATE visit_requests SET times_of_day = ARRAY['morning', 'evening'], note = 'After school pickup' WHERE id = $1`, requestID)
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice"))
	elsewhere := fixture.Engagement(t, e.DB, other)
	testdb.SeedVisitRequest(t, e.DB, elsewhere.ID)

	// jscpd:ignore-start -- every entity's export test fetches the archive and unzips it the same way
	resp := reqtest.Do(t, http.MethodGet, e.exportURL(), e.SignedIn)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	files := readZIP(t, reqtest.ReadBody(t, resp))
	// jscpd:ignore-end

	body, ok := files["visit_request.csv"]
	if !ok {
		t.Fatalf("archive missing visit_request.csv; have %v", keys(files))
	}
	row := onlyRow(t, "visit_request.csv", parseCSV(t, body))
	if row.get("id") != requestID || row.get("engagement_id") != e.Engagement.ID || row.get("state") != "waiting" ||
		row.get("days") != "2026-12-21 2026-12-22" || row.get("times_of_day") != "morning evening" || row.get("note") != "After school pickup" {
		t.Fatalf("row = %v, want the Practice's own waiting request and nothing of another's", row.cells)
	}
	if !strings.Contains(files["README.txt"], "visit_request.csv") {
		t.Fatal("the README does not name visit_request.csv")
	}
}
