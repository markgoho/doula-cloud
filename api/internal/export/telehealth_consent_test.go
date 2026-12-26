package export_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

func TestHandler_ExportsTelehealthConsentAndKeepsItAfterErasure(t *testing.T) {
	e := newEnv(t, fixture.WithClient())
	clientURL := "/clients/" + e.Engagement.Client.ID
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL(clientURL+"/telehealth-consents"), http.StatusCreated,
		e.SignedIn, reqtest.JSON(client.TelehealthConsentRequest{AgreedOn: "2026-01-05", NotedOn: "2026-01-06", Given: client.ConsentSpoken}))
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL(clientURL+"/erasure"), http.StatusOK, e.SignedIn)

	row := onlyRow(t, "telehealth_consent.csv", e.csvFile("telehealth_consent.csv"))

	if row.get("client_id") != e.Engagement.Client.ID || row.get("agreed_on") != "2026-01-05" || row.get("noted_on") != "2026-01-06" || row.get("given") != "spoken" ||
		row.get("recorded_by_staff_id") != e.Staff.ID || row.get("recorded_at") == "" {
		t.Fatalf("row = %v", row.cells)
	}
}
