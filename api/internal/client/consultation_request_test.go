package client_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	requestSenderName  = "Dana Whitfield"
	requestSenderEmail = "dana.whitfield@example.com"
	requestSenderPhone = "585-555-0147"
	requestMessage     = "We are due in March."
	requestWaiting     = "waiting"
	requestAdded       = "added"
)

// seedRequest inserts a waiting Consultation Request at the Practice and
// returns its id.
func (e *env) seedRequest() string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO consultation_requests (practice_id, name, email, phone, message, dedupe_digest, received_at)
		 VALUES ($1, $2, $3, $4, $5, repeat('a', 64), now()) RETURNING id`,
		e.Practice.ID, requestSenderName, requestSenderEmail, requestSenderPhone, requestMessage)
}

// createFromRequest saves a Client from a request, as the person at the
// screen, with an email and a phone in the body that the save must ignore.
func (e *env) createFromRequest(requestID, givenName string, want int, override bool) []byte {
	e.T.Helper()
	return reqtest.ExpectBody(e.T, http.MethodPost, e.PracticeURL("/clients"), want, e.SignedIn, reqtest.JSON(client.CreateRequest{
		GivenName:             givenName,
		Email:                 "attacker@example.com",
		Phone:                 "000-000-0000",
		ConsultationRequestID: requestID,
		Override:              override,
	}))
}

func decodeBody[T any](t *testing.T, body []byte) T {
	t.Helper()
	var out T
	if err := json.Unmarshal(body, &out); err != nil {
		t.Fatalf("decode %s: %v", body, err)
	}
	return out
}

func (e *env) requestRow(requestID string) (state string, name, email, phone, message, clientID *string) {
	e.T.Helper()
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`SELECT state::text, name, email, phone, message, client_id::text FROM consultation_requests WHERE id = $1`, requestID,
	).Scan(&state, &name, &email, &phone, &message, &clientID); err != nil {
		e.T.Fatalf("read request: %v", err)
	}
	return state, name, email, phone, message, clientID
}

func TestCreateHandler_AddsAConsultationRequestAsAClientInOneTransaction(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	requestID := e.seedRequest()

	rec := decodeBody[client.Record](t, e.createFromRequest(requestID, "Dana", http.StatusCreated, false))

	if rec.Email != requestSenderEmail || rec.Phone != requestSenderPhone {
		t.Fatalf("client = %q %q, want the request's own email and phone and nothing from the body", rec.Email, rec.Phone)
	}
	state, name, email, phone, message, clientID := e.requestRow(requestID)
	if state != requestAdded || name != nil || email != nil || phone != nil || message == nil || clientID == nil || *clientID != rec.ID {
		t.Fatalf("request = %s %v %v %v %v %v, want added as %s with the message kept and the rest gone", state, name, email, phone, message, clientID, rec.ID)
	}
	if got := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE subject_kind = 'consultation_request' AND subject_id = $1 AND action = 'consultation_request_added' AND actor_staff_id = $2`,
		requestID, e.Staff.ID); got != 1 {
		t.Fatalf("add activity rows = %d, want 1 by the Owner", got)
	}

	detail := reqtest.Expect[client.DetailResponse](t, http.MethodGet, e.clientURL(rec.ID, ""), http.StatusOK, e.SignedIn)
	if len(detail.ConsultationRequests) != 1 || detail.ConsultationRequests[0].RequestID != requestID {
		t.Fatalf("detail links = %+v, want the request the Client came from", detail.ConsultationRequests)
	}
}

func TestCreateHandler_RunsTheDuplicateCheckOnTheRequestsOwnContactDetails(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	existing := seedClientFull(t, e.DB, e.Practice.ID, "Dana", "", requestSenderEmail, "")
	requestID := e.seedRequest()
	clientsBefore := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM clients`)

	matches := decodeBody[client.CreateResponse](t, e.createFromRequest(requestID, "Dana", http.StatusConflict, false)).Conflict

	if len(matches.Matches) != 1 || matches.Matches[0].ID != existing {
		t.Fatalf("matches = %+v, want the Client who has the request's email", matches.Matches)
	}
	if state, name, _, _, _, _ := e.requestRow(requestID); state != requestWaiting || name == nil {
		t.Fatalf("a refused save changed the request: %s", state)
	}
	if after := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM clients`); after != clientsBefore {
		t.Fatalf("clients %d -> %d, want none created by a refused save", clientsBefore, after)
	}

	e.createFromRequest(requestID, "Dana", http.StatusCreated, true)
	if state, _, _, _, _, _ := e.requestRow(requestID); state != requestAdded {
		t.Fatalf("after \"a different person\" the request is %s, want added", state)
	}
}

func TestCreateHandler_UndoesTheWholeSaveWhenTheRequestCannotBeMarked(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	requestID := e.seedRequest()
	e.Exec(`CREATE FUNCTION refuse_request_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused for the test'; END $$`)
	e.Exec(`CREATE TRIGGER refuse_request_update BEFORE UPDATE ON consultation_requests FOR EACH ROW EXECUTE FUNCTION refuse_request_update()`)
	clientsBefore := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM clients`)
	keysBefore := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM client_data_keys`)
	eventsBefore := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity`)

	e.createFromRequest(requestID, "Dana", http.StatusInternalServerError, false)

	if after := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM clients`); after != clientsBefore {
		t.Fatalf("clients %d -> %d, want the Client undone with the request", clientsBefore, after)
	}
	if after := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM client_data_keys`); after != keysBefore {
		t.Fatalf("client keys %d -> %d, want her key undone too", keysBefore, after)
	}
	if after := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity`); after != eventsBefore {
		t.Fatalf("activity rows %d -> %d, want the Client's created row undone too", eventsBefore, after)
	}
	if state, name, _, _, _, _ := e.requestRow(requestID); state != requestWaiting || name == nil {
		t.Fatalf("request = %s, want it still waiting with its details", state)
	}
}

func TestCreateHandler_RefusesARequestAnEmployeeDoulaTriesToAdd(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	requestID := e.seedRequest()
	clientsBefore := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM clients`)

	e.createFromRequest(requestID, "Dana", http.StatusForbidden, false)

	if after := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM clients`); after != clientsBefore {
		t.Fatalf("clients %d -> %d, want no Client for a Doula's refused add", clientsBefore, after)
	}
	if state, name, _, _, _, _ := e.requestRow(requestID); state != requestWaiting || name == nil {
		t.Fatalf("request = %s, want it untouched", state)
	}
}

func TestCreateHandler_RefusesARequestThatIsDecidedAnotherPracticesOrNone(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	decided := e.seedRequest()
	e.createFromRequest(decided, "Dana", http.StatusCreated, false)
	other := fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice"))
	foreign := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO consultation_requests (practice_id, name, email, dedupe_digest, received_at)
		 VALUES ($1, 'Someone', 'someone@example.com', repeat('b', 64), now()) RETURNING id`, other.ID)
	clientsBefore := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM clients`)

	for id, want := range map[string]int{decided: http.StatusConflict, foreign: http.StatusNotFound, missingID: http.StatusNotFound} {
		e.createFromRequest(id, "Dana Again", want, true)
	}
	bad := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.PracticeURL("/clients"), http.StatusBadRequest, e.SignedIn,
		reqtest.JSON(client.CreateRequest{GivenName: givenDana, ConsultationRequestID: notAUUID}))
	if bad.Message == "" {
		t.Fatalf("a request id that is no id got no refusal message")
	}
	if after := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM clients`); after != clientsBefore {
		t.Fatalf("clients %d -> %d, want none created by a refused add", clientsBefore, after)
	}
	if state, _, _, _, _, _ := e.requestRow(foreign); state != requestWaiting {
		t.Fatalf("another Practice's request = %s, want it untouched", state)
	}
}

func TestEraseHandler_EmptiesTheMessageAKeptRequestHolds(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	requestID := e.seedRequest()
	rec := decodeBody[client.Record](t, e.createFromRequest(requestID, "Dana", http.StatusCreated, false))
	if _, _, _, _, message, _ := e.requestRow(requestID); message == nil || !strings.Contains(*message, "March") {
		t.Fatalf("the added request kept no message to erase: %v", message)
	}

	e.erasure(rec.ID)

	state, name, email, phone, message, clientID := e.requestRow(requestID)
	if state != requestAdded || name != nil || email != nil || phone != nil || message != nil || clientID == nil || *clientID != rec.ID {
		t.Fatalf("request after Erasure = %s %v %v %v %v %v, want added, still linked, with no message", state, name, email, phone, message, clientID)
	}
}

func TestMergeHandler_RepointsTheRequestsAddedAsTheAbsorbedRecord(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	survivorID := e.attachedClient(requestSenderName, "first@example.com")
	requestID := e.seedRequest()
	absorbed := decodeBody[client.Record](t, e.createFromRequest(requestID, requestSenderName, http.StatusCreated, true))
	e.setCreatedAt(survivorID, "2024-01-01T00:00:00Z")
	e.setCreatedAt(absorbed.ID, "2025-01-01T00:00:00Z")

	preview := reqtest.Expect[client.MergePreview](t, http.MethodGet, e.clientURL(survivorID, "/merge-preview?other="+absorbed.ID), http.StatusOK, e.SignedIn)
	if preview.Moves.ConsultationRequests != 1 {
		t.Fatalf("preview moves = %+v, want the one request named before the join", preview.Moves)
	}

	out := e.mergeOK(absorbed.ID, client.MergeRequest{GivenName: requestSenderName, OtherClientID: survivorID})

	if out.Moved.ConsultationRequests != 1 {
		t.Fatalf("moved = %+v, want the one request counted", out.Moved)
	}
	if _, _, _, _, _, clientID := e.requestRow(requestID); clientID == nil || *clientID != survivorID {
		t.Fatalf("request client_id = %v, want the survivor %s", clientID, survivorID)
	}
	detail := reqtest.Expect[client.DetailResponse](t, http.MethodGet, e.clientURL(survivorID, ""), http.StatusOK, e.SignedIn)
	if len(detail.ConsultationRequests) != 1 || detail.ConsultationRequests[0].RequestID != requestID {
		t.Fatalf("survivor links = %+v, want the request that followed her", detail.ConsultationRequests)
	}
}

func TestDetailHandler_NamesNoRequestToADoula(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	owner := e.Colleague(fixture.Owner())
	clientID := e.attachedClient(requestSenderName, requestSenderEmail)
	requestID := e.seedRequest()
	e.Exec(`UPDATE consultation_requests
	           SET state = 'added', decided_at = now(), decided_by_staff_id = $2, client_id = $3,
	               name = NULL, email = NULL, phone = NULL, dedupe_digest = NULL
	         WHERE id = $1`, requestID, owner.ID, clientID)
	testdb.SeedGrantedAttachment(t, e.DB, testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM engagements WHERE client_id = $1`, clientID), e.Staff.ID)

	detail := reqtest.Expect[client.DetailResponse](t, http.MethodGet, e.clientURL(clientID, ""), http.StatusOK, e.SignedIn)

	if len(detail.ConsultationRequests) != 0 {
		t.Fatalf("a Doula's read of the record names requests %+v, want none: she cannot read them", detail.ConsultationRequests)
	}
}
