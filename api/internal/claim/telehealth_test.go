package claim_test

import (
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/visit"
)

func (e *env) consent(agreed, noted string) {
	e.T.Helper()
	e.Exec(`INSERT INTO telehealth_consents (practice_id, client_id, agreed_on, noted_on, given, recorded_by, recorded_at)
	        VALUES ($1, $2, $3, $4, 'spoken', $5, clock_timestamp())`, e.Practice.ID, e.Engagement.Client.ID, agreed, noted, e.Staff.ID)
}

func (e *env) visitAt(day string, at visit.Place) string {
	e.T.Helper()
	id := e.visit(day, 45)
	e.setPlace(id, at)
	return id
}

func TestSend_AVisitByVideoWaitsForTheClientsConsentToTelehealth(t *testing.T) {
	e := newEnv(t)
	inPerson, byVideo := e.visitAt(dayBefore, visit.PlaceHome), e.visitAt(visitDay, visit.PlaceVideoHome)
	v := e.draft(inPerson, byVideo)

	e.wantCodes(v, claim.CodeTelehealthConsentNeeded)
	if p := v.Problems[0]; p.Overridable || p.LineID != v.Lines[1].LineID ||
		p.Text != "No telehealth consent on record. New York Medicaid asks for it by the first Visit by video or phone, Mar 10, 2027" {
		t.Errorf("problem = %+v, lines = %+v", p, v.Lines)
	}
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})

	e.consent(visitDay, "2027-03-11")
	late := e.read(v.ClaimID)
	e.wantCodes(late, claim.CodeTelehealthConsentNeeded)
	if late.Problems[0].Text != "Telehealth consent was first written down Mar 11, 2027. New York Medicaid asks for it by the first Visit by video or phone, Mar 10, 2027" {
		t.Errorf("text = %q", late.Problems[0].Text)
	}

	e.consent(visitDay, visitDay)
	e.wantCodes(e.read(v.ClaimID))
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
}

func TestDraft_ConsentIsHeldToTheClientsFirstVisitByPhoneOrVideo(t *testing.T) {
	e := newEnv(t)
	e.visitAt("2027-02-03", visit.PlacePhoneAway)
	e.consent("2027-02-20", "2027-02-20")

	v := e.draft(e.visitAt(visitDay, visit.PlaceVideoHome))

	e.wantCodes(v, claim.CodeTelehealthConsentNeeded)
	if !strings.HasSuffix(v.Problems[0].Text, "Feb 3, 2027") {
		t.Errorf("text = %q", v.Problems[0].Text)
	}
}

func TestDraft_AVisitByVideoAnotherPayerCoveredDoesNotCount(t *testing.T) {
	e := newEnv(t)
	e.Exec(`UPDATE payer_periods SET effective_from = '2027-03-01' WHERE engagement_id = $1`, e.Engagement.ID)
	e.visitAt("2027-02-03", visit.PlacePhoneAway)
	e.consent("2027-02-20", "2027-02-20")

	e.wantCodes(e.draft(e.visitAt(visitDay, visit.PlaceVideoHome)))
}
