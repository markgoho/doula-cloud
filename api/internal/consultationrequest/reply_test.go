package consultationrequest_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/consultationrequest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func (e *staffEnv) repliedBy(id string) (by *string, at *time.Time) {
	e.T.Helper()
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`SELECT replied_by_staff_id::text, replied_at FROM consultation_requests WHERE id = $1`, id,
	).Scan(&by, &at); err != nil {
		e.T.Fatalf("read reply mark: %v", err)
	}
	return by, at
}

func (e *staffEnv) activityAction(id, action string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE subject_kind = 'consultation_request' AND subject_id = $1 AND action = $2`, id, action)
}

func TestReply_RecordsWhoAndWhenAndLeavesTheRequestWaitingWithItsDeletionDay(t *testing.T) {
	e := newStaffEnv(t)
	id := e.seedWaiting(danaName, opened.Add(-time.Hour))

	got := reqtest.Expect[consultationrequest.ReplyResponse](t, http.MethodPost, e.url("/"+id+"/reply"), http.StatusOK, e.SignedIn)

	if got.RepliedAt == nil || !got.RepliedAt.Equal(opened) {
		t.Fatalf("reply = %+v, want the instant %v", got, opened)
	}
	by, at := e.repliedBy(id)
	if by == nil || *by != e.Staff.ID || at == nil || !at.Equal(opened) {
		t.Fatalf("mark = %v at %v, want the Owner at %v", by, at, opened)
	}
	if state, name, _, _, _, _ := e.row(id); state != waitingState || name == nil {
		t.Fatalf("row = %q, want it still waiting with its details", state)
	}
	if n := e.activityAction(id, "consultation_request_replied"); n != 1 {
		t.Fatalf("replied activity rows = %d, want 1", n)
	}

	detail := reqtest.Expect[consultationrequest.DetailResponse](t, http.MethodGet, e.url("/"+id), http.StatusOK, e.SignedIn)
	if detail.RepliedAt == nil || detail.RepliedByName == nil || *detail.RepliedByName != e.Staff.Name {
		t.Fatalf("detail = %+v, want who replied and when", detail)
	}
	if want := opened.Add(-time.Hour).Add(consultationrequest.RetentionPeriod); detail.DeleteOn == nil || !detail.DeleteOn.Equal(want) {
		t.Fatalf("deleteOn = %v, want %v: a reply does not move the deletion", detail.DeleteOn, want)
	}

	list := reqtest.Expect[consultationrequest.ListResponse](t, http.MethodGet, e.url(""), http.StatusOK, e.SignedIn)
	if len(list.Items) != 1 || list.Items[0].RepliedByName == nil || *list.Items[0].RepliedByName != e.Staff.Name || list.Items[0].RepliedAt == nil {
		t.Fatalf("list = %+v, want the replied request still listed, with who replied", list.Items)
	}
}

func TestReply_ASecondPressByTheSamePersonChangesNothingAndAnotherPersonIsToldWhoReplied(t *testing.T) {
	e := newStaffEnv(t)
	id := e.seedWaiting(danaName, opened)
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/reply"), http.StatusOK, e.SignedIn)

	e.MoveClockTo(opened.Add(time.Hour))
	again := reqtest.Expect[consultationrequest.ReplyResponse](t, http.MethodPost, e.url("/"+id+"/reply"), http.StatusOK, e.SignedIn)
	if again.RepliedAt == nil || !again.RepliedAt.Equal(opened) {
		t.Fatalf("repeat = %+v, want the first instant %v kept", again, opened)
	}

	admin := e.Colleague(fixture.Admin())
	refusal := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.url("/"+id+"/reply"), http.StatusConflict, e.As(admin))
	if want := consultationrequest.MsgAlreadyReplied(e.Staff.Name); refusal.Message != want || refusal.Details[consultationrequest.DetailRepliedByName] != e.Staff.Name {
		t.Fatalf("refusal = %q %v, want %q naming %s", refusal.Message, refusal.Details, want, e.Staff.Name)
	}
	by, _ := e.repliedBy(id)
	if by == nil || *by != e.Staff.ID {
		t.Fatalf("mark = %v, want the first kept", by)
	}
	if n := e.activityAction(id, "consultation_request_replied"); n != 1 {
		t.Fatalf("replied activity rows = %d, want 1", n)
	}
}

func TestUnreply_TakesTheMarkBackWhoeverPutItThereAndRecordsIt(t *testing.T) {
	e := newStaffEnv(t)
	id := e.seedWaiting(danaName, opened)
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/reply"), http.StatusOK, e.SignedIn)

	admin := e.Colleague(fixture.Admin())
	got := reqtest.Expect[consultationrequest.ReplyResponse](t, http.MethodPost, e.url("/"+id+"/unreply"), http.StatusOK, e.As(admin))
	if got.RepliedAt != nil {
		t.Fatalf("unreply = %+v, want no mark", got)
	}
	if by, at := e.repliedBy(id); by != nil || at != nil {
		t.Fatalf("mark = %v %v, want none", by, at)
	}
	if n := e.activityAction(id, "consultation_request_reply_undone"); n != 1 {
		t.Fatalf("undone activity rows = %d, want 1", n)
	}

	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/unreply"), http.StatusOK, e.SignedIn)
	if n := e.activityAction(id, "consultation_request_reply_undone"); n != 1 {
		t.Fatalf("undone activity rows = %d after a repeat, want 1", n)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/reply"), http.StatusOK, e.As(admin))
}

func TestReply_ARepliedRequestCanStillBeAddedOrDismissed(t *testing.T) {
	e := newStaffEnv(t)
	adding := e.seedWaiting("Adding Person", opened)
	dismissing := e.seedWaiting("Dismissing Person", opened)
	clientID := e.seedClient(danaGiven)
	for _, id := range []string{adding, dismissing} {
		reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/reply"), http.StatusOK, e.SignedIn)
	}

	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+adding+"/link"), http.StatusOK, e.SignedIn,
		reqtest.JSON(consultationrequest.LinkRequest{ClientID: clientID}))
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+dismissing+"/dismiss"), http.StatusOK, e.SignedIn,
		reqtest.JSON(consultationrequest.DismissRequest{Reason: consultationrequest.ReasonNotGoingAhead}))

	for _, id := range []string{adding, dismissing} {
		reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/reply"), http.StatusConflict, e.SignedIn)
		reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/unreply"), http.StatusConflict, e.SignedIn)
	}
}

func TestReply_RefusesAnUnknownRequestAndARoleThatMayNotAct(t *testing.T) {
	e := newStaffEnv(t)
	for _, path := range []string{"/reply", "/unreply"} {
		reqtest.ExpectStatus(t, http.MethodPost, e.url("/00000000-0000-4000-8000-000000000009"+path), http.StatusNotFound, e.SignedIn)
	}

	doula := newStaffEnvAs(t, fixture.Doula())
	id := doula.seedWaiting(danaName, opened)
	for _, path := range []string{"/reply", "/unreply"} {
		reqtest.ExpectStatus(t, http.MethodPost, doula.url("/"+id+path), http.StatusForbidden, doula.SignedIn)
	}
	if by, _ := doula.repliedBy(id); by != nil {
		t.Fatalf("a refused reply left a mark: %v", *by)
	}
}

func TestReply_IsUndoneWhenItsRecordCannotBeWritten(t *testing.T) {
	e := newStaffEnv(t)
	id := e.seedWaiting(danaName, opened)
	other := e.seedWaiting("Other Person", opened)
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+other+"/reply"), http.StatusOK, e.SignedIn)

	e.Exec(`CREATE FUNCTION refuse_activity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'refused for the test'; END $$`)
	e.Exec(`CREATE TRIGGER refuse_activity BEFORE INSERT ON activity FOR EACH ROW EXECUTE FUNCTION refuse_activity()`)

	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/reply"), http.StatusInternalServerError, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+other+"/unreply"), http.StatusInternalServerError, e.SignedIn)

	if by, _ := e.repliedBy(id); by != nil {
		t.Fatalf("a failed reply left a mark: %v", *by)
	}
	if by, _ := e.repliedBy(other); by == nil {
		t.Fatal("a failed undo took the mark back")
	}
}

func TestReply_NamesAStaffMemberWhoHasLeft(t *testing.T) {
	e := newStaffEnv(t)
	id := e.seedWaiting(danaName, opened)
	leaver := e.Colleague(fixture.Admin())
	reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/reply"), http.StatusOK, e.As(leaver))
	testdb.EndMembership(t, e.DB, e.Practice.ID, leaver.ID, e.Staff.ID)
	testdb.RedactDeletedLogin(t, e.DB, leaver.ID)

	refusal := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.url("/"+id+"/reply"), http.StatusConflict, e.SignedIn)
	if want := consultationrequest.MsgAlreadyReplied(activity.DepartedStaffName); refusal.Message != want {
		t.Fatalf("refusal = %q, want %q", refusal.Message, want)
	}
	list := reqtest.Expect[consultationrequest.ListResponse](t, http.MethodGet, e.url(""), http.StatusOK, e.SignedIn)
	if len(list.Items) != 1 || list.Items[0].RepliedByName == nil || *list.Items[0].RepliedByName != activity.DepartedStaffName {
		t.Fatalf("list = %+v, want the departed name on the mark", list.Items)
	}
}

func TestList_UnrepliedLeavesOutRepliedRequestsSoTheyCannotFillThePage(t *testing.T) {
	e := newStaffEnv(t)
	for i := range 31 {
		id := e.seedWaiting("Replied Person", opened.Add(-48*time.Hour+time.Duration(i)*time.Minute))
		reqtest.ExpectStatus(t, http.MethodPost, e.url("/"+id+"/reply"), http.StatusOK, e.SignedIn)
	}
	newest := e.seedWaiting("Newest Person", opened)

	all := reqtest.Expect[consultationrequest.ListResponse](t, http.MethodGet, e.url(""), http.StatusOK, e.SignedIn)
	if len(all.Items) != 30 || !all.HasMore {
		t.Fatalf("list = %d items, hasMore %v, want a full page of replied requests", len(all.Items), all.HasMore)
	}
	unreplied := reqtest.Expect[consultationrequest.ListResponse](t, http.MethodGet, e.url("?unreplied=true"), http.StatusOK, e.SignedIn)
	if len(unreplied.Items) != 1 || unreplied.Items[0].RequestID != newest || unreplied.HasMore {
		t.Fatalf("unreplied = %+v, want only the request nobody replied to", unreplied.Items)
	}
}

func TestExpirer_ARepliedRequestStillExpiresNinetyDaysAfterItArrived(t *testing.T) {
	e := newEnv(t)
	e.send("replied but undecided")
	id := e.onlyRequestID()
	e.exec(`UPDATE consultation_requests SET replied_at = $2, replied_by_staff_id = $3 WHERE id = $1`, id, opened, e.owner.ID)

	e.advance(consultationrequest.Retention - time.Second)
	e.drain(consultationrequest.Expirer{})
	if got := e.request(id); got.state != stateWaiting || !got.name.Valid {
		t.Fatalf("a replied request one second short of 90 days = %+v, want untouched", got)
	}

	e.advance(time.Second)
	e.drain(consultationrequest.Expirer{})
	if got := e.request(id); got.state != stateExpired || got.name.Valid || got.message.Valid {
		t.Fatalf("a replied request at 90 days = %+v, want it expired with its details gone", got)
	}
}
