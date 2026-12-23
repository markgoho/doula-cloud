package client_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func (c *cast) recommend(t *testing.T, uid, clientID string, req client.WrittenRecommendationRequest) (int, client.WrittenRecommendation, string) {
	t.Helper()
	srv, session := c.serve(t, uid)
	defer srv.Close()
	resp := reqtest.Do(t, http.MethodPost, c.url(srv, "/clients/"+clientID+"/written-recommendations"), reqtest.Session(session), reqtest.JSON(req))
	defer resp.Body.Close()
	raw := reqtest.ReadBody(t, resp)
	var got client.WrittenRecommendation
	if resp.StatusCode == http.StatusCreated {
		if err := json.Unmarshal(raw, &got); err != nil {
			t.Fatal(err)
		}
	}
	return resp.StatusCode, got, string(raw)
}

func TestWrittenRecommendation_ShowsForMedicaidWithWhoRecordedIt(t *testing.T) {
	c := newCast(t)
	clientID := c.notesClient(t)
	if got := c.detailOf(t, c.OwnerUID, clientID).Recommendation; got != nil {
		t.Fatalf("a Client with no payer is asked for %+v", got)
	}
	engagementID := testdb.Scalar[string](t, c.DB.Admin, `SELECT id FROM engagements WHERE client_id = $1`, clientID)
	c.exec(t, `INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from)
		VALUES ($1, $2, 'medicaid_managed_care', 'NY', 'mmc-ny-fidelis', 'AB12345C', 'F', '2026-01-01')`, c.PracticeID, engagementID)
	got := c.detailOf(t, c.OwnerUID, clientID).Recommendation
	if got == nil || got.OnRecord != nil || got.PayerName != "New York Medicaid" || len(got.Holds) != 6 || got.StandingOrder == nil || got.StandingOrder.LastDay != "2027-06-09" {
		t.Fatalf("asked = %+v", got)
	}

	status, saved, raw := c.recommend(t, c.AttachedUID, clientID, client.WrittenRecommendationRequest{PractitionerName: " Rosa Diaz ", LicenseNumber: " 123456 ", SignedOn: consentDay})
	if status != http.StatusCreated || saved.PractitionerName != "Rosa Diaz" || saved.LicenseNumber != "123456" || saved.SignedOn != consentDay ||
		saved.RecommendationID == "" || saved.RecordedByName == "" || saved.RecordedAt.IsZero() {
		t.Fatalf("recorded %d %+v %s", status, saved, raw)
	}
	if n := testdb.Scalar[int](t, c.DB.Admin, `SELECT count(*) FROM activity WHERE action = 'written_recommendation_recorded' AND subject_id = $1 AND actor_staff_id IS NOT NULL`, clientID); n != 1 {
		t.Errorf("activity rows = %d", n)
	}

	c.exec(t, `UPDATE payer_periods SET kind = 'private_pay', jurisdiction = NULL, plan = NULL, member_id = NULL, sex = NULL WHERE engagement_id = $1`, engagementID)
	if got := c.detailOf(t, c.OwnerUID, clientID).Recommendation; got == nil || got.PayerName != "" || got.StandingOrder != nil || got.OnRecord == nil {
		t.Errorf("a recommendation on record is hidden when no payer asks: %+v", got)
	}

	c.exec(t, `UPDATE payer_periods SET kind = 'medicaid_ffs', jurisdiction = 'AZ', member_id = 'A1', sex = 'F' WHERE engagement_id = $1`, engagementID)
	if got := c.detailOf(t, c.OwnerUID, clientID).Recommendation; got == nil || got.PayerName != "" {
		t.Errorf("a payer that asks for none is named: %+v", got)
	}
}

func TestWrittenRecommendation_RefusesWhatIsMissingAndAnErasedRecord(t *testing.T) {
	c := newCast(t)
	clientID := c.notesClient(t)
	sound := client.WrittenRecommendationRequest{PractitionerName: "Rosa Diaz", LicenseNumber: "123456", SignedOn: consentDay}
	for want, change := range map[string]func(*client.WrittenRecommendationRequest){
		client.MsgPractitionerNameNeeded: func(r *client.WrittenRecommendationRequest) { r.PractitionerName = " " },
		client.MsgPractitionerNameLong:   func(r *client.WrittenRecommendationRequest) { r.PractitionerName = strings.Repeat("a", 201) },
		client.MsgLicenseNumberNeeded:    func(r *client.WrittenRecommendationRequest) { r.LicenseNumber = "" },
		client.MsgLicenseNumberLong:      func(r *client.WrittenRecommendationRequest) { r.LicenseNumber = strings.Repeat("1", 41) },
		client.MsgSignedDayNeeded:        func(r *client.WrittenRecommendationRequest) { r.SignedOn = "June" },
		client.MsgSignedDayFuture:        func(r *client.WrittenRecommendationRequest) { r.SignedOn = "2999-01-01" },
	} {
		req := sound
		change(&req)
		status, _, raw := c.recommend(t, c.OwnerUID, clientID, req)
		wantRefused(t, status, raw, want)
	}
	c.refusesOnceErased(t, clientID, func() int {
		status, _, _ := c.recommend(t, c.OwnerUID, clientID, sound)
		return status
	})
}
