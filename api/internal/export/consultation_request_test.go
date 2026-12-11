package export_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestHandler_ExportsConsultationRequestsWithoutTheDedupeDigest(t *testing.T) {
	e := newEnv(t)
	waiting := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO consultation_requests (practice_id, name, email, phone, message, dedupe_digest, received_at)
		 VALUES ($1, 'Dana Whitfield', 'dana@example.com', '585-555-0147', 'We are due in March.', repeat('d', 64), now()) RETURNING id`,
		e.Practice.ID)
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice"))
	e.Exec(`INSERT INTO consultation_requests (practice_id, name, email, dedupe_digest, received_at)
	        VALUES ($1, 'Someone Else', 'else@example.com', repeat('e', 64), now())`, other.ID)

	resp := reqtest.Do(t, http.MethodGet, e.exportURL(), e.SignedIn)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	files := readZIP(t, reqtest.ReadBody(t, resp))

	body, ok := files["consultation_request.csv"]
	if !ok {
		t.Fatalf("archive missing consultation_request.csv; have %v", keys(files))
	}
	row := onlyRow(t, "consultation_request.csv", parseCSV(t, body))
	if row.get("id") != waiting || row.get("name") != "Dana Whitfield" || row.get("email") != "dana@example.com" ||
		row.get("message") != "We are due in March." || row.get("state") != "waiting" {
		t.Fatalf("row = %v, want the Practice's own waiting request and nothing of another's", row.cells)
	}
	if slices.Contains(parseCSV(t, body)[0], "dedupe_digest") {
		t.Fatalf("header %v holds dedupe_digest, want it left out", parseCSV(t, body)[0])
	}
	for _, digest := range []string{"dddddddd", "eeeeeeee"} {
		if strings.Contains(body, digest) {
			t.Fatalf("the file holds a digest value %q", digest)
		}
	}
	if !strings.Contains(files["README.txt"], "consultation_request.csv") {
		t.Fatalf("the README does not name consultation_request.csv")
	}
}
