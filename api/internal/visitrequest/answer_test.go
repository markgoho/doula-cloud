package visitrequest_test

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"slices"
	"sync"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
	"doula-cloud/api/internal/visitrequest"
)

const notAUUID = "not-a-uuid"

func (e *env) addVisitBody(requestID string) reqtest.Option {
	return reqtest.JSON(visit.CreateRequest{VisitRequestID: &requestID})
}

func (e *env) addVisit(requestID string) visit.CreateResponse {
	e.T.Helper()
	return reqtest.Expect[visit.CreateResponse](e.T, http.MethodPost, e.visitsURL(), http.StatusCreated, e.SignedIn, e.addVisitBody(requestID))
}

func (e *env) refuseVisit(requestID string, want int) apierr.APIError {
	e.T.Helper()
	return reqtest.Expect[apierr.APIError](e.T, http.MethodPost, e.visitsURL(), want, e.SignedIn, e.addVisitBody(requestID))
}

func (e *env) stateOf(requestID string) (state string, visitID, messageID *string) {
	e.T.Helper()
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`SELECT state::text, visit_id::text, closing_message_id::text FROM visit_requests WHERE id = $1`, requestID,
	).Scan(&state, &visitID, &messageID); err != nil {
		e.T.Fatalf("read request: %v", err)
	}
	return state, visitID, messageID
}

func TestAddVisit_AnswersTheRequestInTheSameTransactionAndTellsTheClient(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	asked := e.ask(oneDay())

	out := e.addVisit(asked.ID)

	state, visitID, messageID := e.stateOf(asked.ID)
	if state != visitrequest.StateAdded || visitID == nil || *visitID != out.VisitID || messageID != nil {
		t.Fatalf("request = %s visit %v message %v, want added with the new Visit", state, visitID, messageID)
	}
	if got := e.state(); got.Request != nil || !got.CanAsk {
		t.Fatalf("the Client still sees %+v after the Visit was added", got)
	}
	if got := e.list(); len(got.Items) != 0 {
		t.Fatalf("staff still see %d waiting requests", len(got.Items))
	}
	if got := e.actions(); !slices.Equal(got, []string{loggedAsked, "visit_request_answered/staff"}) {
		t.Fatalf("activity = %v", got)
	}
	if e.count(`SELECT count(*) FROM visit_request_notice_outbox WHERE request_id = $1 AND status = 'pending'`, asked.ID) != 1 {
		t.Fatal("the Client's notice was not queued")
	}
	var endedBy string
	if err := e.DB.Admin.QueryRowContext(t.Context(), `SELECT ended_by_staff_id::text FROM visit_requests WHERE id = $1`, asked.ID).Scan(&endedBy); err != nil || endedBy != e.Staff.ID {
		t.Fatalf("ended by %q (%v), want the Staff member who added the Visit", endedBy, err)
	}
}

func TestAddVisit_ARequestSomeoneElseAnsweredIsA409AndAddsNothing(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	asked := e.ask(oneDay())
	e.addVisit(asked.ID)
	before := e.count(`SELECT count(*) FROM visits WHERE engagement_id = $1`, e.Engagement.ID)

	err := e.refuseVisit(asked.ID, http.StatusConflict)

	if err.Code != apierr.CodeVisitRequestNotWaiting || err.Message != visitrequest.MsgStaffGone {
		t.Fatalf("error = %+v", err)
	}
	if after := e.count(`SELECT count(*) FROM visits WHERE engagement_id = $1`, e.Engagement.ID); after != before {
		t.Fatalf("the refused answer added %d Visits", after-before)
	}
}

func TestAddVisit_TwoAnsweringAtOnceLeaveOneAnswerAndTellTheSecond(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	asked := e.ask(oneDay())

	var wg sync.WaitGroup
	statuses := make([]int, 2)
	for i := range statuses {
		wg.Go(func() {
			resp := reqtest.Do(t, http.MethodPost, e.visitsURL(), e.SignedIn, e.addVisitBody(asked.ID))
			statuses[i] = resp.StatusCode
			_ = resp.Body.Close()
		})
	}
	wg.Wait()

	slices.Sort(statuses)
	if !slices.Equal(statuses, []int{http.StatusCreated, http.StatusConflict}) {
		t.Fatalf("statuses = %v, want one 201 and one 409", statuses)
	}
	if n := e.count(`SELECT count(*) FROM visits WHERE engagement_id = $1`, e.Engagement.ID); n != 1 {
		t.Fatalf("%d Visits added, want 1", n)
	}
	if n := e.count(`SELECT count(*) FROM visit_request_notice_outbox WHERE request_id = $1`, asked.ID); n != 1 {
		t.Fatalf("%d Client notices queued, want 1", n)
	}
}

func TestAddVisit_ARequestThatIsNotOnThisEngagementOrNotAUUIDIsRefused(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	other := e.AnotherEngagement(fixture.NewClient(fixture.WithPortalLogin()))
	elsewhere := reqtest.Expect[visitrequest.Request](t, http.MethodPost, e.URL("/api/portal/engagements/"+other.ID+"/visit-request"), http.StatusCreated,
		e.As(other.Client), reqtest.JSON(oneDay()))
	missing := "00000000-0000-4000-8000-000000000000"

	for _, id := range []string{elsewhere.ID, missing} {
		err := e.refuseVisit(id, http.StatusNotFound)
		if err.Message != visitrequest.MsgNotFound {
			t.Fatalf("error = %+v", err)
		}
	}
	e.refuseVisit(notAUUID, http.StatusBadRequest)
	if state, _, _ := e.stateOf(elsewhere.ID); state != visitrequest.StateWaiting {
		t.Fatalf("another Engagement's request is %s, want still waiting", state)
	}
}

func TestAddVisit_ARefusedVisitLeavesTheRequestWaiting(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	asked := e.ask(oneDay())
	requestID, badTime := asked.ID, "not a time"

	reqtest.ExpectStatus(t, http.MethodPost, e.visitsURL(), http.StatusBadRequest, e.SignedIn,
		reqtest.JSON(visit.CreateRequest{VisitRequestID: &requestID, ScheduledAt: &badTime}))

	if state, _, _ := e.stateOf(asked.ID); state != visitrequest.StateWaiting {
		t.Fatalf("request is %s after a refused Visit, want waiting", state)
	}
}

func TestReply_ClosesTheRequestInTheSameTransaction(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	asked := e.ask(oneDay())

	sent := reqtest.Expect[message.Message](t, http.MethodPost, e.messagesURL(), http.StatusCreated, e.SignedIn,
		reqtest.JSON(message.CreateRequest{Body: "I'm away that week. How about the one after?", ClosesVisitRequestID: asked.ID}))

	state, visitID, messageID := e.stateOf(asked.ID)
	if state != visitrequest.StateClosed || visitID != nil || messageID == nil || *messageID != sent.MessageID {
		t.Fatalf("request = %s visit %v message %v, want closed by the Message", state, visitID, messageID)
	}
	if got := e.actions(); !slices.Equal(got, []string{loggedAsked, "visit_request_closed/staff"}) {
		t.Fatalf("activity = %v", got)
	}
	if e.count(`SELECT count(*) FROM visit_request_notice_outbox WHERE request_id = $1`, asked.ID) != 0 {
		t.Fatal("closing a request by reply queued a Visit notice")
	}
}

func TestReply_RefusesToCloseWhatIsGoneMissingMalformedOrAskedByAClient(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	asked := e.ask(oneDay())
	missing := "00000000-0000-4000-8000-000000000000"
	post := func(url string, who reqtest.Option, id string, want int) apierr.APIError {
		return reqtest.Expect[apierr.APIError](t, http.MethodPost, url, want, who,
			reqtest.JSON(message.CreateRequest{Body: "Hello", ClosesVisitRequestID: id}))
	}

	if err := post(e.portalMessagesURL(), e.AsClient, asked.ID, http.StatusBadRequest); err.Details["closesVisitRequestId"] == "" {
		t.Fatalf("a Client closing a request: %+v", err)
	}
	if err := post(e.messagesURL(), e.SignedIn, missing, http.StatusNotFound); err.Message != visitrequest.MsgNotFound {
		t.Fatalf("a missing request: %+v", err)
	}
	post(e.messagesURL(), e.SignedIn, notAUUID, http.StatusBadRequest)
	if state, _, _ := e.stateOf(asked.ID); state != visitrequest.StateWaiting {
		t.Fatalf("request is %s after refused closes, want waiting", state)
	}
	if n := e.count(`SELECT count(*) FROM messages WHERE engagement_id = $1`, e.Engagement.ID); n != 0 {
		t.Fatalf("%d Messages stored by refused replies, want 0", n)
	}

	post(e.messagesURL(), e.SignedIn, asked.ID, http.StatusCreated)
	err := post(e.messagesURL(), e.SignedIn, asked.ID, http.StatusConflict)
	if err.Code != apierr.CodeVisitRequestNotWaiting {
		t.Fatalf("error = %+v", err)
	}
	if n := e.count(`SELECT count(*) FROM messages WHERE engagement_id = $1`, e.Engagement.ID); n != 1 {
		t.Fatalf("%d Messages stored, want 1: the 409 reply stores nothing", n)
	}
}

func (e *env) portalMessagesURL() string {
	return e.URL("/api/portal/engagements/" + e.Engagement.ID + "/messages")
}

func TestReply_AMultipartReplyCanCloseARequestToo(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	asked := e.ask(oneDay())
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	_ = form.WriteField("body", "See you then")
	_ = form.WriteField("closesVisitRequestId", asked.ID)
	_ = form.Close()

	reqtest.ExpectStatus(t, http.MethodPost, e.messagesURL(), http.StatusCreated, e.SignedIn, reqtest.Body(form.FormDataContentType(), body.Bytes()))

	if state, _, _ := e.stateOf(asked.ID); state != visitrequest.StateClosed {
		t.Fatalf("request is %s, want closed", state)
	}
}

func TestCompleting_TheCareClosesAWaitingRequest(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	testdb.SeedBirthOutcome(t, e.DB, e.Engagement.ID)
	asked := e.ask(oneDay())
	reason := "care_complete"

	reqtest.ExpectStatus(t, http.MethodPatch, e.PracticeURL("/engagements/"+e.Engagement.ID+"/status"), http.StatusOK, e.SignedIn,
		reqtest.JSON(engagement.TransitionRequest{Status: engagement.StatusCompleted, EndingReason: &reason}))

	state, visitID, messageID := e.stateOf(asked.ID)
	if state != visitrequest.StateClosed || visitID != nil || messageID != nil {
		t.Fatalf("request = %s visit %v message %v, want closed with neither", state, visitID, messageID)
	}
	if got := e.actions(); !slices.Equal(got, []string{loggedAsked, "visit_request_closed/staff"}) {
		t.Fatalf("activity = %v", got)
	}
	if got := e.state(); got.Request != nil || got.CanAsk {
		t.Fatalf("state = %+v, want nothing waiting and no asking on ended care", got)
	}
}

func TestCompleting_WithNothingWaitingChangesNoRequest(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	testdb.SeedBirthOutcome(t, e.DB, e.Engagement.ID)
	reason := "care_complete"

	reqtest.ExpectStatus(t, http.MethodPatch, e.PracticeURL("/engagements/"+e.Engagement.ID+"/status"), http.StatusOK, e.SignedIn,
		reqtest.JSON(engagement.TransitionRequest{Status: engagement.StatusCompleted, EndingReason: &reason}))

	if got := e.actions(); len(got) != 0 {
		t.Fatalf("activity = %v", got)
	}
}
