package message_test

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const noSuchRequest = "00000000-0000-4000-8000-000000000000"

func (e *env) requestState(requestID string) (state string, messageID *string) {
	e.T.Helper()
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`SELECT state::text, closing_message_id::text FROM visit_requests WHERE id = $1`, requestID).Scan(&state, &messageID); err != nil {
		e.T.Fatalf("read request: %v", err)
	}
	return state, messageID
}

func newEnvWithACanceledRequest(t *testing.T) (e *env, requestID string) {
	t.Helper()
	e = newEnv(t, fixture.Attached(), withPortalClient("Jordan Client"))
	requestID = testdb.SeedVisitRequest(t, e.DB, e.Engagement.ID)
	e.Exec(`UPDATE visit_requests SET state = 'canceled', ended_at = now() WHERE id = $1`, requestID)
	return e, requestID
}

func TestCreateHandler_AReplyCanCloseTheClientsWaitingRequest(t *testing.T) {
	e := newEnv(t, fixture.Attached(), withPortalClient("Jordan Client"))
	requestID := testdb.SeedVisitRequest(t, e.DB, e.Engagement.ID)

	sent := reqtest.Expect[message.Message](t, http.MethodPost, e.staffMessagesURL(), http.StatusCreated, e.SignedIn,
		reqtest.JSON(message.CreateRequest{Body: "That week is full. The next?", ClosesVisitRequestID: requestID}))

	state, closedBy := e.requestState(requestID)
	if state != "closed" || closedBy == nil || *closedBy != sent.MessageID {
		t.Fatalf("request = %s by %v, want closed by Message %s", state, closedBy, sent.MessageID)
	}
}

func TestCreateHandler_AMultipartReplyCanCloseARequestToo(t *testing.T) {
	e := newEnv(t, fixture.Attached(), withPortalClient("Jordan Client"))
	requestID := testdb.SeedVisitRequest(t, e.DB, e.Engagement.ID)
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	_ = form.WriteField("body", "See you then")
	_ = form.WriteField("closesVisitRequestId", requestID)
	_ = form.Close()

	reqtest.ExpectStatus(t, http.MethodPost, e.staffMessagesURL(), http.StatusCreated, e.SignedIn, reqtest.Body(form.FormDataContentType(), body.Bytes()))

	if state, _ := e.requestState(requestID); state != "closed" {
		t.Fatalf("request is %s, want closed", state)
	}
}

func TestCreateHandler_ARefusedCloseStoresNoMessageAndLeavesTheRequest(t *testing.T) {
	e := newEnv(t, fixture.Attached(), withPortalClient("Jordan Client"))
	requestID := testdb.SeedVisitRequest(t, e.DB, e.Engagement.ID)
	other := e.AnotherEngagement()
	elsewhere := testdb.SeedVisitRequest(t, e.DB, other.ID)
	send := func(url string, who reqtest.Option, id string, want int) apierr.APIError {
		return apierrtest.Expect(t, http.MethodPost, url, want, who, reqtest.JSON(message.CreateRequest{Body: "Hello", ClosesVisitRequestID: id}))
	}

	if got := send(e.portalMessagesURL(e.Engagement.ID, ""), e.AsClient, requestID, http.StatusBadRequest); got.Details["closesVisitRequestId"] == "" {
		t.Fatalf("a Client closing a request: %+v", got)
	}
	send(e.staffMessagesURL(), e.SignedIn, "not-a-uuid", http.StatusBadRequest)
	send(e.staffMessagesURL(), e.SignedIn, noSuchRequest, http.StatusNotFound)
	send(e.staffMessagesURL(), e.SignedIn, elsewhere, http.StatusNotFound)

	for _, id := range []string{requestID, elsewhere} {
		if state, _ := e.requestState(id); state != "waiting" {
			t.Fatalf("request %s is %s, want waiting", id, state)
		}
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM messages WHERE engagement_id = $1`, e.Engagement.ID); n != 0 {
		t.Fatalf("%d Messages stored by refused replies, want 0", n)
	}
}

func TestCreateHandler_ARequestAlreadyAnsweredIsA409AndStoresNothing(t *testing.T) {
	e, requestID := newEnvWithACanceledRequest(t)

	got := apierrtest.Expect(t, http.MethodPost, e.staffMessagesURL(), http.StatusConflict, e.SignedIn,
		reqtest.JSON(message.CreateRequest{Body: "Hello", ClosesVisitRequestID: requestID}))

	if got.Code != apierr.CodeVisitRequestNotWaiting {
		t.Fatalf("error = %+v", got)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM messages WHERE engagement_id = $1`, e.Engagement.ID); n != 0 {
		t.Fatalf("%d Messages stored, want 0", n)
	}
}
