package export_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

const signedDay = "2026-02-06"

func TestHandler_ExportsAWrittenRecommendationAndKeepsItAfterErasure(t *testing.T) {
	e := newEnv(t, fixture.WithClient())
	clientURL := "/clients/" + e.Engagement.Client.ID
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL(clientURL+"/written-recommendations"), http.StatusCreated,
		e.SignedIn, reqtest.JSON(client.WrittenRecommendationRequest{PractitionerName: "Rosa Diaz", LicenseNumber: "123456", SignedOn: signedDay}))
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL(clientURL+"/erasure"), http.StatusOK, e.SignedIn)

	row := onlyRow(t, "written_recommendation.csv", e.csvFile("written_recommendation.csv"))

	if row.get("client_id") != e.Engagement.Client.ID || row.get("practitioner_name") != "Rosa Diaz" || row.get("license_number") != "123456" ||
		row.get("signed_on") != signedDay || row.get("recorded_by_staff_id") != e.Staff.ID || row.get("recorded_at") == "" {
		t.Fatalf("row = %v", row.cells)
	}
}
