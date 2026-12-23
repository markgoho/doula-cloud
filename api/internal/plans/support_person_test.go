package plans_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/plans"
	"doula-cloud/api/internal/reqtest"
)

// TestClientBirthPlan_ASupportPersonReadsItAndMarksNothing proves the Client's
// own "I've read this" is neither told to nor made by the Support Person
// (ADR-0083).
func TestClientBirthPlan_ASupportPersonReadsItAndMarksNothing(t *testing.T) {
	e := newEnv(t, withPortalLogin())
	e.seedBirthPlan()
	e.setAcknowledged()
	support := e.As(fixture.SupportPerson(t, e.DB, e.Engagement, "Alex Rivera", false))

	if e.birthPlan().ClientAcknowledgedAt == nil {
		t.Fatal("the Client's own read carries no acknowledgment, so this test proves nothing")
	}
	got := reqtest.Expect[plans.InstanceResponse](t, http.MethodGet, e.portalURL(""), http.StatusOK, support)
	if got.ClientAcknowledgedAt != nil {
		t.Errorf("clientAcknowledgedAt = %v, want it left out", got.ClientAcknowledgedAt)
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL("/pdf"), http.StatusOK, support)
	reqtest.ExpectStatus(t, http.MethodPost, e.portalURL("/acknowledge"), http.StatusForbidden, support)
}
