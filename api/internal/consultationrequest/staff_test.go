package consultationrequest_test

import (
	"database/sql"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	waitingState   = "waiting"
	staffURLFormat = "/consultation-requests"
)

func mountStaff(g *staffauth.GatedRouter, ir *idempotency.Router, _ *sql.DB) {
	consultationrequest.MountStaff(g, ir)
}

type staffEnv struct {
	*fixture.Scene
}

func newStaffEnv(t *testing.T) *staffEnv {
	t.Helper()
	return newStaffEnvAs(t, fixture.Owner())
}

func newStaffEnvAs(t *testing.T, who ...fixture.StaffOption) *staffEnv {
	t.Helper()
	return &staffEnv{Scene: fixture.NewScene(t, mountStaff, fixture.SignedInAs(who...), fixture.At(opened))}
}

// seed inserts a request in the state the CHECK constraint names, and
// returns its id. A waiting request holds every detail; a decided one holds
// what its state may.
func (e *staffEnv) seedWaiting(name string, received time.Time) string {
	e.T.Helper()
	var id string
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`INSERT INTO consultation_requests (practice_id, name, email, phone, message, dedupe_digest, received_at)
		 VALUES ($1, $2, $3, '585-555-0147', $4, repeat(md5($2), 2), $5) RETURNING id`,
		e.Practice.ID, name, strings.ToLower(strings.ReplaceAll(name, " ", "."))+"@example.com",
		"We are due in March. See https://example.com/<b>us</b> for the plan.", received,
	).Scan(&id); err != nil {
		e.T.Fatalf("seed request: %v", err)
	}
	return id
}

func (e *staffEnv) seedClient(given string) string {
	e.T.Helper()
	var id string
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`INSERT INTO clients (practice_id, given_name) VALUES ($1, $2) RETURNING id`, e.Practice.ID, given,
	).Scan(&id); err != nil {
		e.T.Fatalf("seed client: %v", err)
	}
	return id
}

func (e *staffEnv) url(suffix string) string { return e.PracticeURL(staffURLFormat + suffix) }

func (e *staffEnv) row(id string) (state string, name, email, phone, message, digest *string) {
	e.T.Helper()
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`SELECT state::text, name, email, phone, message, dedupe_digest FROM consultation_requests WHERE id = $1`, id,
	).Scan(&state, &name, &email, &phone, &message, &digest); err != nil {
		e.T.Fatalf("read request: %v", err)
	}
	return state, name, email, phone, message, digest
}

func (e *staffEnv) activityRows(id string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE subject_kind = 'consultation_request' AND subject_id = $1`, id)
}

func TestStaffRoutes_AreOwnerAndAdminOnly(t *testing.T) {
	for _, tc := range []struct {
		fixture.RoleCase
		allowed bool
	}{
		{fixture.OwnerCase, true},
		{fixture.AdminCase, true},
		{fixture.EmployeeDoulaCase, false},
		{fixture.ContractorDoulaCase, false},
		{fixture.NoRoleCase, false},
	} {
		t.Run(tc.Name, func(t *testing.T) {
			e := newStaffEnvAs(t, tc.Opts...)
			id := e.seedWaiting(danaName, opened)
			want, wantLink := http.StatusForbidden, http.StatusForbidden
			if tc.allowed {
				want, wantLink = http.StatusOK, http.StatusNotFound
			}
			reqtest.ExpectStatus(t, http.MethodGet, e.url(""), want, e.SignedIn)
			reqtest.ExpectStatus(t, http.MethodGet, e.url("/"+id), want, e.SignedIn)
			reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/link"), wantLink, e.SignedIn,
				reqtest.JSON(consultationrequest.LinkRequest{ClientID: "00000000-0000-4000-8000-000000000001"}))
			if tc.allowed {
				return
			}
			reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/dismiss"), http.StatusForbidden, e.SignedIn,
				reqtest.JSON(consultationrequest.DismissRequest{Reason: string(consultationrequest.ReasonDuplicate)}))
			if state, name, _, _, _, _ := e.row(id); state != waitingState || name == nil {
				t.Fatalf("a refused %s changed the request: state %q", tc.Name, state)
			}
		})
	}
}

func TestStaffRoutes_RefuseASignedOutCallerAndAnotherPracticesStaff(t *testing.T) {
	e := newStaffEnv(t)
	id := e.seedWaiting(danaName, opened)
	other := fixture.Staff(t, e.DB, fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice")), fixture.Owner())

	for _, tc := range []struct {
		name string
		opts []reqtest.Option
		want int
	}{
		{"signed out", nil, http.StatusUnauthorized},
		{"another Practice's Owner", []reqtest.Option{e.As(other)}, http.StatusForbidden},
	} {
		t.Run(tc.name, func(t *testing.T) {
			reqtest.ExpectStatus(t, http.MethodGet, e.url(""), tc.want, tc.opts...)
			reqtest.ExpectStatus(t, http.MethodGet, e.url("/"+id), tc.want, tc.opts...)
			reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/dismiss"), tc.want,
				append([]reqtest.Option{reqtest.JSON(consultationrequest.DismissRequest{Reason: string(consultationrequest.ReasonDuplicate)})}, tc.opts...)...)
			reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/link"), tc.want,
				append([]reqtest.Option{reqtest.JSON(consultationrequest.LinkRequest{ClientID: id})}, tc.opts...)...)
		})
	}
	if state, name, _, _, _, _ := e.row(id); state != waitingState || name == nil {
		t.Fatalf("a refused caller changed the request: state %q", state)
	}
}

func TestList_ShowsWaitingRequestsOldestFirstWithTheDayEachIsDeleted(t *testing.T) {
	e := newStaffEnv(t)
	older := e.seedWaiting("Older Request", opened.Add(-48*time.Hour))
	newer := e.seedWaiting("Newer Request", opened.Add(-2*time.Hour))
	dismissed := e.seedWaiting("Dismissed Request", opened.Add(-24*time.Hour))
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+dismissed+"/dismiss"), http.StatusOK, e.SignedIn,
		reqtest.JSON(consultationrequest.DismissRequest{Reason: string(consultationrequest.ReasonNotARealRequest)}))

	got := reqtest.Expect[consultationrequest.ListResponse](t, http.MethodGet, e.url(""), http.StatusOK, e.SignedIn)

	if len(got.Items) != 2 || got.Items[0].RequestID != older || got.Items[1].RequestID != newer {
		t.Fatalf("list = %+v, want the two waiting requests, oldest first, and not the dismissed one", got.Items)
	}
	first := got.Items[0]
	if want := opened.Add(-48 * time.Hour).Add(90 * 24 * time.Hour); !first.DeleteOn.Equal(want) {
		t.Fatalf("deleteOn = %v, want 90 days after receipt, %v", first.DeleteOn, want)
	}
	if first.Name != "Older Request" || first.Email != "older.request@example.com" {
		t.Fatalf("item = %+v, want the name and email the request holds", first)
	}
	if first.Phone == nil || *first.Phone != danaPhone || first.Message == nil || !strings.HasPrefix(*first.Message, "We are due in March.") {
		t.Fatalf("item = %+v, want the phone and message the request holds, for the Overview's panel", first)
	}
}

func TestList_LeavesOutAPhoneAndMessageNobodyGave(t *testing.T) {
	e := newStaffEnv(t)
	id := e.seedWaiting(danaName, opened)
	if _, err := e.DB.Admin.ExecContext(e.T.Context(),
		`UPDATE consultation_requests SET phone = NULL, message = NULL WHERE id = $1`, id); err != nil {
		t.Fatalf("blank the phone and message: %v", err)
	}

	got := reqtest.Expect[consultationrequest.ListResponse](t, http.MethodGet, e.url(""), http.StatusOK, e.SignedIn)

	if len(got.Items) != 1 || got.Items[0].Phone != nil || got.Items[0].Message != nil {
		t.Fatalf("list = %+v, want one request with no phone and no message", got.Items)
	}
}

func TestList_PagesWhenMoreThanAPageWaits(t *testing.T) {
	e := newStaffEnv(t)
	for i := range 31 {
		e.seedWaiting("Person", opened.Add(-time.Duration(i)*time.Minute))
	}

	first := reqtest.Expect[consultationrequest.ListResponse](t, http.MethodGet, e.url(""), http.StatusOK, e.SignedIn)
	if len(first.Items) != 30 || !first.HasMore || first.NextCursor == nil {
		t.Fatalf("first page = %d items, hasMore %v, cursor %v; want 30 and more", len(first.Items), first.HasMore, first.NextCursor)
	}
	pagecursortest.RequireTimeAndID(t, first.NextCursor, first.Items[29].ReceivedAt, first.Items[29].RequestID)
	second := reqtest.Expect[consultationrequest.ListResponse](t, http.MethodGet, e.url("?cursor="+*first.NextCursor), http.StatusOK, e.SignedIn)
	if len(second.Items) != 1 || second.HasMore {
		t.Fatalf("second page = %d items, hasMore %v; want the last one", len(second.Items), second.HasMore)
	}
}

func TestDetail_ReadsARequestInEveryState(t *testing.T) {
	e := newStaffEnv(t)
	waiting := e.seedWaiting(danaName, opened.Add(-24*time.Hour))
	got := reqtest.Expect[consultationrequest.DetailResponse](t, http.MethodGet, e.url("/"+waiting), http.StatusOK, e.SignedIn)
	if got.State != waitingState || got.Name == nil || *got.Name != danaName || got.Message == nil ||
		!strings.Contains(*got.Message, "<b>us</b>") || got.DeleteOn == nil || got.DecidedAt != nil {
		t.Fatalf("waiting detail = %+v, want every detail, the day it is deleted, and nothing decided", got)
	}

	added := e.seedWaiting("Added Person", opened)
	clientID := e.seedClient("Added")
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+added+"/link"), http.StatusOK, e.SignedIn,
		reqtest.JSON(consultationrequest.LinkRequest{ClientID: clientID}))
	got = reqtest.Expect[consultationrequest.DetailResponse](t, http.MethodGet, e.url("/"+added), http.StatusOK, e.SignedIn)
	if got.State != consultationrequest.StateAdded || got.Name != nil || got.Email != nil || got.Phone != nil ||
		got.Message == nil || got.ClientID == nil || *got.ClientID != clientID || got.ClientName == nil || *got.ClientName != "Added" ||
		got.DecidedByName == nil || *got.DecidedByName != e.Staff.Name || got.DecidedAt == nil || got.DeleteOn != nil {
		t.Fatalf("added detail = %+v, want the message, the Client, who added it and when, and no contact detail", got)
	}

	dismissed := e.seedWaiting("Dismissed Person", opened)
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+dismissed+"/dismiss"), http.StatusOK, e.SignedIn,
		reqtest.JSON(consultationrequest.DismissRequest{Reason: string(consultationrequest.ReasonCouldNotReach)}))
	got = reqtest.Expect[consultationrequest.DetailResponse](t, http.MethodGet, e.url("/"+dismissed), http.StatusOK, e.SignedIn)
	if got.State != consultationrequest.StateDismissed || got.Name != nil || got.Message != nil ||
		got.DismissalReason == nil || *got.DismissalReason != consultationrequest.ReasonCouldNotReach ||
		got.DecidedByName == nil || *got.DecidedByName != e.Staff.Name {
		t.Fatalf("dismissed detail = %+v, want the reason and who decided, and no detail", got)
	}

	expired := e.seedWaiting("Expired Person", opened.Add(-91*24*time.Hour))
	e.Exec(`UPDATE consultation_requests
	           SET state = 'expired', decided_at = $2, details_removed_at = $2,
	               name = NULL, email = NULL, phone = NULL, message = NULL, dedupe_digest = NULL
	         WHERE id = $1`, expired, opened)
	got = reqtest.Expect[consultationrequest.DetailResponse](t, http.MethodGet, e.url("/"+expired), http.StatusOK, e.SignedIn)
	if got.State != consultationrequest.StateExpired || got.DecidedByName == nil || *got.DecidedByName != consultationrequest.SystemDecider {
		t.Fatalf("expired detail = %+v, want DoulaCloud as who decided", got)
	}
}

func TestDetail_IsNotFoundForAnUnknownOrAnotherPracticesRequest(t *testing.T) {
	e := newStaffEnv(t)
	otherPractice := fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice"))
	var foreign string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`INSERT INTO consultation_requests (practice_id, name, email, dedupe_digest, received_at)
		 VALUES ($1, 'Someone', 'someone@example.com', repeat('a', 64), $2) RETURNING id`, otherPractice.ID, opened,
	).Scan(&foreign); err != nil {
		t.Fatalf("seed: %v", err)
	}

	for _, id := range []string{foreign, "00000000-0000-4000-8000-000000000002"} {
		reqtest.ExpectStatus(t, http.MethodGet, e.url("/"+id), http.StatusNotFound, e.SignedIn)
		reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/dismiss"), http.StatusNotFound, e.SignedIn,
			reqtest.JSON(consultationrequest.DismissRequest{Reason: string(consultationrequest.ReasonDuplicate)}))
	}
	reqtest.ExpectStatus(t, http.MethodGet, e.url("/not-an-id"), http.StatusBadRequest, e.SignedIn)
	if state, _, _, _, _, _ := e.row(foreign); state != waitingState {
		t.Fatalf("another Practice's request is %q, want it untouched", state)
	}
}

func TestDismiss_DeletesEveryDetailAtOnceKeepsTheRowAndRecordsWhoAndWhen(t *testing.T) {
	e := newStaffEnv(t)
	id := e.seedWaiting(danaName, opened.Add(-time.Hour))
	outboxBefore := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM consultation_request_outbox`)

	got := reqtest.Expect[consultationrequest.DismissResponse](t, http.MethodPost, e.url("/"+id+"/dismiss"), http.StatusOK, e.SignedIn,
		reqtest.JSON(consultationrequest.DismissRequest{Reason: string(consultationrequest.ReasonAskedToDelete)}))

	if got.State != consultationrequest.StateDismissed {
		t.Fatalf("state = %q, want dismissed", got.State)
	}
	state, name, email, phone, message, digest := e.row(id)
	if state != string(consultationrequest.StateDismissed) || name != nil || email != nil || phone != nil || message != nil || digest != nil {
		t.Fatalf("row = %s %v %v %v %v %v, want dismissed with every detail gone", state, name, email, phone, message, digest)
	}
	var decidedBy, reason string
	var decidedAt, removedAt time.Time
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT decided_by_staff_id::text, dismissal_reason::text, decided_at, details_removed_at FROM consultation_requests WHERE id = $1`, id,
	).Scan(&decidedBy, &reason, &decidedAt, &removedAt); err != nil {
		t.Fatal(err)
	}
	if decidedBy != e.Staff.ID || reason != string(consultationrequest.ReasonAskedToDelete) || !decidedAt.Equal(opened) || !removedAt.Equal(opened) {
		t.Fatalf("decided by %s for %s at %v, removed at %v; want the Owner, the reason, and the instant %v", decidedBy, reason, decidedAt, removedAt, opened)
	}

	var action, actorStaff, diff string
	var at time.Time
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT action, actor_staff_id::text, diff::text, created_at FROM activity WHERE subject_kind = 'consultation_request' AND subject_id = $1`, id,
	).Scan(&action, &actorStaff, &diff, &at); err != nil {
		t.Fatalf("the dismissal wrote no activity row: %v", err)
	}
	if action != "consultation_request_dismissed" || actorStaff != e.Staff.ID || !at.Equal(opened) {
		t.Fatalf("activity = %s by %s at %v, want the Owner's dismissal at %v", action, actorStaff, at, opened)
	}
	if found := reqtest.NumbersIn(diff, "585"); len(found) > 0 {
		t.Fatalf("activity diff %s holds %q, a detail the dismissal deleted", diff, found)
	}
	for _, leaked := range []string{danaGiven, "example.com", "March"} {
		if strings.Contains(diff, leaked) {
			t.Fatalf("activity diff %s holds %q, a detail the dismissal deleted", diff, leaked)
		}
	}
	if after := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM consultation_request_outbox`); after != outboxBefore {
		t.Fatalf("outbox rows %d -> %d, want nobody emailed", outboxBefore, after)
	}
}

func TestDismiss_RefusesAReasonItDoesNotKnowAndASecondDismissal(t *testing.T) {
	e := newStaffEnv(t)
	id := e.seedWaiting(danaName, opened)

	for _, reason := range []string{"", "   ", "because", "NOT_A_REAL_REQUEST"} {
		got := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.url("/"+id+"/dismiss"), http.StatusBadRequest, e.SignedIn,
			reqtest.JSON(consultationrequest.DismissRequest{Reason: reason}))
		if got.Code != "INVALID_ARGUMENT" || got.Details["reason"] != consultationrequest.MsgReasonNeeded {
			t.Fatalf("refusal for %q = %+v, want INVALID_ARGUMENT naming reason", reason, got)
		}
	}
	if state, name, _, _, _, _ := e.row(id); state != waitingState || name == nil {
		t.Fatalf("a refused dismissal changed the request: %q", state)
	}
	if n := e.activityRows(id); n != 0 {
		t.Fatalf("a refused dismissal wrote %d activity rows", n)
	}

	for _, reason := range []consultationrequest.DismissalReason{consultationrequest.ReasonNotARealRequest, consultationrequest.ReasonDuplicate,
		consultationrequest.ReasonNotGoingAhead, consultationrequest.ReasonCouldNotReach, consultationrequest.ReasonAskedToDelete} {
		fresh := e.seedWaiting("Person "+string(reason), opened)
		reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+fresh+"/dismiss"), http.StatusOK, e.SignedIn,
			reqtest.JSON(consultationrequest.DismissRequest{Reason: string(reason)}))
	}

	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/dismiss"), http.StatusOK, e.SignedIn,
		reqtest.JSON(consultationrequest.DismissRequest{Reason: string(consultationrequest.ReasonDuplicate)}))
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/dismiss"), http.StatusConflict, e.SignedIn,
		reqtest.JSON(consultationrequest.DismissRequest{Reason: string(consultationrequest.ReasonDuplicate)}))
	if n := e.activityRows(id); n != 1 {
		t.Fatalf("activity rows = %d after a repeated dismissal, want 1", n)
	}
}

func TestLink_AddsTheRequestToAClientAlreadyOnFileAndCreatesNone(t *testing.T) {
	e := newStaffEnv(t)
	id := e.seedWaiting(danaName, opened)
	clientID := e.seedClient(danaGiven)
	clientsBefore := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM clients`)

	got := reqtest.Expect[consultationrequest.LinkResponse](t, http.MethodPost, e.url("/"+id+"/link"), http.StatusOK, e.SignedIn,
		reqtest.JSON(consultationrequest.LinkRequest{ClientID: clientID}))

	if got.State != consultationrequest.StateAdded || got.ClientID != clientID {
		t.Fatalf("link = %+v, want added to %s", got, clientID)
	}
	state, name, email, phone, message, digest := e.row(id)
	if state != string(consultationrequest.StateAdded) || name != nil || email != nil || phone != nil || digest != nil || message == nil {
		t.Fatalf("row = %s %v %v %v %v %v, want added with the message kept and the rest gone", state, name, email, phone, message, digest)
	}
	if after := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM clients`); after != clientsBefore {
		t.Fatalf("clients %d -> %d, want none created", clientsBefore, after)
	}
	if n := e.activityRows(id); n != 1 {
		t.Fatalf("activity rows = %d, want the one add", n)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/link"), http.StatusConflict, e.SignedIn,
		reqtest.JSON(consultationrequest.LinkRequest{ClientID: clientID}))
}

func (e *staffEnv) expectBothActsFail(dismissing, linking, clientID string) {
	e.T.Helper()
	reqtest.ExpectStatus(e.T, http.MethodPost, e.url("/"+dismissing+"/dismiss"), http.StatusInternalServerError, e.SignedIn,
		reqtest.JSON(consultationrequest.DismissRequest{Reason: string(consultationrequest.ReasonDuplicate)}))
	reqtest.ExpectStatus(e.T, http.MethodPost, e.url("/"+linking+"/link"), http.StatusInternalServerError, e.SignedIn,
		reqtest.JSON(consultationrequest.LinkRequest{ClientID: clientID}))
}

func TestActs_AreUndoneWhenTheirRecordCannotBeWritten(t *testing.T) {
	e := newStaffEnv(t)
	dismissing := e.seedWaiting("Dismissing Person", opened)
	linking := e.seedWaiting("Linking Person", opened)
	clientID := e.seedClient(danaGiven)

	e.Exec(`CREATE FUNCTION refuse_activity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused for the test'; END $$`)
	e.Exec(`CREATE TRIGGER refuse_activity BEFORE INSERT ON activity FOR EACH ROW EXECUTE FUNCTION refuse_activity()`)
	e.expectBothActsFail(dismissing, linking, clientID)
	e.Exec(`DROP TRIGGER refuse_activity ON activity`)

	e.Exec(`CREATE FUNCTION refuse_request_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused for the test'; END $$`)
	e.Exec(`CREATE TRIGGER refuse_request_update BEFORE UPDATE ON consultation_requests FOR EACH ROW EXECUTE FUNCTION refuse_request_update()`)
	e.expectBothActsFail(dismissing, linking, clientID)

	for _, id := range []string{dismissing, linking} {
		if state, name, _, _, _, _ := e.row(id); state != waitingState || name == nil {
			t.Fatalf("request %s = %q after a failed act, want it still waiting with its details", id, state)
		}
		if n := e.activityRows(id); n != 0 {
			t.Fatalf("request %s has %d activity rows after a failed act, want none", id, n)
		}
	}
}

func TestStaffRoutes_RefuseMalformedInput(t *testing.T) {
	e := newStaffEnv(t)
	id := e.seedWaiting(danaName, opened)

	reqtest.ExpectStatus(t, http.MethodGet, e.url("?cursor=not-a-cursor"), http.StatusBadRequest, e.SignedIn)
	for _, path := range []string{"/dismiss", "/link"} {
		reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+path), http.StatusBadRequest, e.SignedIn, reqtest.RawJSON([]byte(`{"reason":`)))
	}
}

func TestLink_RefusesAClientItCannotUse(t *testing.T) {
	e := newStaffEnv(t)
	id := e.seedWaiting(danaName, opened)
	otherPractice := fixture.Practice(t, e.DB, fixture.PracticeName("Another Practice"))
	var foreignClient string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`INSERT INTO clients (practice_id, given_name) VALUES ($1, 'Other') RETURNING id`, otherPractice.ID,
	).Scan(&foreignClient); err != nil {
		t.Fatal(err)
	}

	for _, clientID := range []string{foreignClient, "00000000-0000-4000-8000-000000000003"} {
		reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/link"), http.StatusNotFound, e.SignedIn,
			reqtest.JSON(consultationrequest.LinkRequest{ClientID: clientID}))
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/link"), http.StatusBadRequest, e.SignedIn,
		reqtest.JSON(consultationrequest.LinkRequest{ClientID: "not-an-id"}))
	if state, name, _, _, _, _ := e.row(id); state != waitingState || name == nil {
		t.Fatalf("a refused link changed the request: %q", state)
	}
}
