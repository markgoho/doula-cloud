package message_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func (e *env) storedAttachments() []string {
	e.T.Helper()
	paths, err := e.store.List(e.T.Context(), "messages/")
	if err != nil {
		e.T.Fatalf("list the store: %v", err)
	}
	return paths
}

func TestCreate_AFailureAfterTheUploadLeavesNoAttachment(t *testing.T) {
	for _, tc := range []struct {
		name, table, refusal string
		asClient             bool
	}{
		{"a Staff member's Message is not saved", "messages", `attachment_object_path IS NULL`, false},
		{"a Client's Message is not saved", "messages", `attachment_object_path IS NULL`, true},
		{"the Visit Request it answers is not closed", "visit_requests", `state <> 'closed'`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, fixture.Attached(), withPortalClient("Jordan Client"))
			fields := map[string]string{"body": "Here it is"}
			url, who := e.staffMessagesURL(), e.SignedIn
			if tc.asClient {
				url, who = e.portalMessagesURL(e.Engagement.ID, ""), e.AsClient
			} else {
				fields["closesVisitRequestId"] = testdb.SeedVisitRequest(t, e.DB, e.Engagement.ID)
			}
			send := func(want int) {
				t.Helper()
				reqtest.ExpectStatus(t, http.MethodPost, url, want, who,
					reqtest.Header("Idempotency-Key", "one-send"), messageForm(t, fields, "photo.png", pngBytes))
			}
			e.Exec(`ALTER TABLE ` + tc.table + ` ADD CONSTRAINT refused_by_test CHECK (` + tc.refusal + `)`)

			send(http.StatusInternalServerError)

			if left := e.storedAttachments(); len(left) != 0 {
				t.Errorf("stored attachments = %q, want none", left)
			}
			if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM messages`); n != 0 {
				t.Errorf("Messages = %d, want none", n)
			}

			e.Exec(`ALTER TABLE ` + tc.table + ` DROP CONSTRAINT refused_by_test`)
			send(http.StatusCreated)
			send(http.StatusCreated)
			path := testdb.Scalar[string](t, e.DB.Admin, `SELECT attachment_object_path FROM messages`)
			if got := e.storedAttachments(); len(got) != 1 || got[0] != path {
				t.Errorf("stored attachments after a send and its replay = %q, want %q alone", got, path)
			}
		})
	}
}

func TestCreate_ARefusedCloseStoresNoAttachment(t *testing.T) {
	e := newEnv(t, fixture.Attached(), withPortalClient("Jordan Client"))
	requestID := testdb.SeedVisitRequest(t, e.DB, e.Engagement.ID)
	e.Exec(`UPDATE visit_requests SET state = 'canceled', ended_at = now() WHERE id = $1`, requestID)

	reqtest.ExpectStatus(t, http.MethodPost, e.staffMessagesURL(), http.StatusConflict, e.SignedIn,
		messageForm(t, map[string]string{"closesVisitRequestId": requestID}, "photo.png", pngBytes))

	if left := e.storedAttachments(); len(left) != 0 {
		t.Errorf("stored attachments = %q, want none", left)
	}
}
