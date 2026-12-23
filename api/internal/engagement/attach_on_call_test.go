package engagement_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// #4357: a Doula put on so as to be on call is mailed that, and not that a
// client was added.
func TestAttachDoulaHandler_OnCallQueuesTheOnCallNotice(t *testing.T) {
	e := newAttachingEnv(t, fixture.OwnerCase, nil, withEngagement(fixture.Status(fixture.StatusActive)))

	reqtest.ExpectStatus(t, http.MethodPut, e.urlOf(e.Engagement.ID, "/attachments/"+e.Doula.ID+"?onCall=true"), http.StatusOK, e.SignedIn)

	kinds := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT string_agg(kind::text, ',') FROM staff_notice_outbox WHERE recipient_staff_id = $1`, e.Doula.ID)
	if kinds != "on_call" {
		t.Fatalf("queued %q, want on_call alone", kinds)
	}
}
