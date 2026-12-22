package client_test

import (
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

func (e *env) mergeInto(survivorID, absorbedID string) {
	e.T.Helper()
	email := testdb.Scalar[string](e.T, e.DB.Admin, `SELECT email FROM clients WHERE id = $1`, absorbedID)
	e.mergeOK(absorbedID, client.MergeRequest{GivenName: "Mina Park", Email: email, OtherClientID: survivorID})
}

// TestMergeHandler_AVisitRequestFollowsItsEngagementToTheSurvivor proves a
// waiting Visit Request (#3685) is not left under the tombstone: it hangs
// off the Engagement, so the merge's one move of Engagements carries it, and
// it still answers to the survivor's Staff list.
func TestMergeHandler_AVisitRequestFollowsItsEngagementToTheSurvivor(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	survivorID, absorbedID, absorbedEngagementID := e.twoRecordsOfOneWoman("Mina Park", "postpartum")
	requestID := testdb.SeedVisitRequest(t, e.DB, absorbedEngagementID)

	e.mergeInto(survivorID, absorbedID)

	owner := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT e.client_id::text FROM visit_requests r JOIN engagements e ON e.id = r.engagement_id WHERE r.id = $1`, requestID)
	if owner != survivorID {
		t.Fatalf("the request's Client = %q, want the survivor %q", owner, survivorID)
	}
	if state := testdb.Scalar[string](t, e.DB.Admin, `SELECT state::text FROM visit_requests WHERE id = $1`, requestID); state != "waiting" {
		t.Fatalf("request is %s after the merge, want still waiting", state)
	}
}

// TestMergeHandler_ANoticeOfAddedVisitsGoesToTheSurvivor proves a set's notice
// (#3936) still waiting at the merge names the Engagement, and so the Client
// the Engagement moved to.
func TestMergeHandler_ANoticeOfAddedVisitsGoesToTheSurvivor(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	survivorID, absorbedID, absorbedEngagementID := e.twoRecordsOfOneWoman("Mina Park", "postpartum")
	e.Exec(`INSERT INTO visit_request_notice_outbox (practice_id, engagement_id, visit_ids, next_attempt_at, created_at)
		VALUES ($1, $2, ARRAY[gen_random_uuid()], now(), now())`, e.Practice.ID, absorbedEngagementID)

	e.mergeInto(survivorID, absorbedID)

	owner := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT e.client_id::text FROM visit_request_notice_outbox o JOIN engagements e ON e.id = o.engagement_id WHERE o.status = 'pending'`)
	if owner != survivorID {
		t.Fatalf("the notice's Client = %q, want the survivor %q", owner, survivorID)
	}
}
