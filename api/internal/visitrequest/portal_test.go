package visitrequest_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/visitrequest"
)

func TestGet_NothingWaitingIsA200WithANullRequestAndTheDaysToPickFrom(t *testing.T) {
	e := newEnv(t)

	got := e.state()

	if got.Request != nil || !got.CanAsk {
		t.Fatalf("state = %+v, want no request and canAsk", got)
	}
	if len(got.AskableDays) != 14 || got.AskableDays[0] != today || got.AskableDays[13] != lastDay {
		t.Fatalf("askableDays = %v, want %s through %s", got.AskableDays, today, lastDay)
	}
}

func TestGet_AWaitingRequestIsShownAndTheClientMayNotAskAgain(t *testing.T) {
	e := newEnv(t)
	asked := e.ask(visitrequest.Input{Days: []string{nextWeek, today}, TimesOfDay: []visitrequest.TimeOfDay{evening, morning}, Note: "  After work  "})

	got := e.state()

	if got.CanAsk || got.Request == nil || got.Request.ID != asked.ID {
		t.Fatalf("state = %+v, want the waiting request and no canAsk", got)
	}
	if !slices.Equal(got.Request.Days, []string{today, nextWeek}) || !slices.Equal(got.Request.TimesOfDay, []visitrequest.TimeOfDay{morning, evening}) || got.Request.Note != "After work" {
		t.Fatalf("request = %+v, want days and times in order and a trimmed note", got.Request)
	}
	if got.Request.ChangedAt != nil {
		t.Fatalf("changedAt = %v on a request never changed", got.Request.ChangedAt)
	}
}

func TestGet_CompletedCareTakesNoRequest(t *testing.T) {
	e := newEnv(t, fixture.WithEngagement(fixture.Status("completed")))

	if got := e.state(); got.CanAsk || got.Request != nil {
		t.Fatalf("state = %+v, want canAsk false", got)
	}
	err := refuse(t, http.MethodPost, e.portalURL(), http.StatusConflict, e.AsClient, reqtest.JSON(oneDay()))
	if err.Code != apierr.CodeFailedPrecondition || err.Message != visitrequest.MsgCareEnded {
		t.Fatalf("error = %+v", err)
	}
}

func TestAsk_RecordsWhoAskedAndTellsTheDoulaOnTheEngagement(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	colleague := e.Colleague(fixture.Owner())

	asked := e.ask(oneDay())

	if asked.ID == "" || !asked.RequestedAt.Equal(now) {
		t.Fatalf("asked = %+v, want an id and the served instant", asked)
	}
	if got := e.actions(); !slices.Equal(got, []string{loggedAsked}) {
		t.Fatalf("activity = %v", got)
	}
	told := e.count(`SELECT count(*) FROM staff_notice_outbox WHERE kind = 'visit_requested' AND subject_id = $1 AND recipient_staff_id = $2`, asked.ID, e.Staff.ID)
	if told != 1 {
		t.Fatalf("the Doula on the Engagement was told %d times, want 1", told)
	}
	if e.count(`SELECT count(*) FROM staff_notice_outbox WHERE kind = 'visit_requested' AND recipient_staff_id = $1`, colleague.ID) != 0 {
		t.Fatal("an Owner was told of a request a Doula already holds")
	}
}

func TestAsk_WithNoDoulaOnTheEngagementTellsEveryOwnerAndAdmin(t *testing.T) {
	e := newEnv(t)
	owner := e.Colleague(fixture.Owner())
	admin := e.Colleague(fixture.Admin())

	asked := e.ask(oneDay())

	for _, who := range []string{owner.ID, admin.ID} {
		if e.count(`SELECT count(*) FROM staff_notice_outbox WHERE kind = 'visit_requested' AND subject_id = $1 AND recipient_staff_id = $2`, asked.ID, who) != 1 {
			t.Fatalf("%s was not told", who)
		}
	}
	if e.count(`SELECT count(*) FROM staff_notice_outbox WHERE kind = 'visit_requested' AND recipient_staff_id = $1`, e.Staff.ID) != 0 {
		t.Fatal("a Doula with no Attachment was told")
	}
}

func TestAsk_OneRequestWaitsPerEngagement(t *testing.T) {
	e := newEnv(t)
	e.ask(oneDay())

	err := refuse(t, http.MethodPost, e.portalURL(), http.StatusConflict, e.AsClient, reqtest.JSON(oneDay()))

	if err.Code != apierr.CodeConflict || err.Message != visitrequest.MsgAlreadyAsked {
		t.Fatalf("error = %+v", err)
	}
	if n := e.count(`SELECT count(*) FROM visit_requests WHERE engagement_id = $1`, e.Engagement.ID); n != 1 {
		t.Fatalf("%d requests, want 1", n)
	}
}

func TestAsk_RefusesWhatTheDaysTheTimesAndTheNoteCannotBe(t *testing.T) {
	cases := []struct {
		name    string
		in      visitrequest.Input
		field   string
		message string
	}{
		{"no day", visitrequest.Input{}, fieldDays, visitrequest.MsgNoDays},
		{"a day that is past", visitrequest.Input{Days: []string{pastDay}}, fieldDays, visitrequest.MsgDaysOutOfSpan},
		{"a day beyond the 14", visitrequest.Input{Days: []string{beyond}}, fieldDays, visitrequest.MsgDaysOutOfSpan},
		{"not a date", visitrequest.Input{Days: []string{"tomorrow"}}, fieldDays, visitrequest.MsgDaysOutOfSpan},
		{"a time not on the list", visitrequest.Input{Days: []string{today}, TimesOfDay: []visitrequest.TimeOfDay{"midnight"}}, "timesOfDay", visitrequest.MsgBadTime},
		{"a note over 500 characters", visitrequest.Input{Days: []string{today}, Note: strings.Repeat("é", 501)}, "note", visitrequest.MsgNoteLength},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)

			err := refuse(t, http.MethodPost, e.portalURL(), http.StatusUnprocessableEntity, e.AsClient, reqtest.JSON(tc.in))

			if err.Code != apierr.CodeInvalidArgument || err.Details[tc.field] != tc.message {
				t.Fatalf("error = %+v, want %s: %q", err, tc.field, tc.message)
			}
		})
	}
}

func TestAsk_ADayNamedTwiceIsOneDayAndAnEmptyNoteIsNone(t *testing.T) {
	e := newEnv(t)

	asked := e.ask(visitrequest.Input{Days: []string{today, today}, Note: "   "})

	if !slices.Equal(asked.Days, []string{today}) || asked.Note != "" || len(asked.TimesOfDay) != 0 {
		t.Fatalf("asked = %+v", asked)
	}
}

func TestAsk_RefusesABodyThatIsNotJSON(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodPost, e.portalURL(), http.StatusBadRequest, e.AsClient, reqtest.RawJSON([]byte("{")))
}

func TestAsk_IsRefusedToAPersonWhoIsNotThisClient(t *testing.T) {
	e := newEnv(t)
	other := e.AnotherEngagement(fixture.NewClient(fixture.WithPortalLogin()))
	asOther := e.As(other.Client)

	reqtest.ExpectStatus(t, http.MethodPost, e.portalURL(), http.StatusForbidden, asOther, reqtest.JSON(oneDay()))
	reqtest.ExpectStatus(t, http.MethodGet, e.portalURL(), http.StatusForbidden, asOther)
	reqtest.ExpectStatus(t, http.MethodPost, e.portalURL(), http.StatusUnauthorized, reqtest.JSON(oneDay()))
	if e.count(`SELECT count(*) FROM visit_requests`) != 0 {
		t.Fatal("a request was stored for a Client who is not on the Engagement")
	}
}

func TestAsk_IsRateLimitedSoAskAndCancelCannotLoopMail(t *testing.T) {
	e := newEnv(t)

	for range 10 {
		e.ask(oneDay())
		reqtest.ExpectStatus(t, http.MethodDelete, e.portalURL(), http.StatusNoContent, e.AsClient)
	}

	reqtest.ExpectStatus(t, http.MethodPost, e.portalURL(), http.StatusTooManyRequests, e.AsClient, reqtest.JSON(oneDay()))
}

func TestChange_ReplacesWhatWasAskedAndTellsNobody(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	asked := e.ask(oneDay())
	before := e.count(`SELECT count(*) FROM staff_notice_outbox`)

	changed := reqtest.Expect[visitrequest.Request](t, http.MethodPut, e.portalURL(), http.StatusOK, e.AsClient,
		reqtest.JSON(visitrequest.Input{Days: []string{today, nextWeek}, TimesOfDay: []visitrequest.TimeOfDay{visitrequest.TimeAfternoon}, Note: "Any afternoon"}))

	if changed.ID != asked.ID || !slices.Equal(changed.Days, []string{today, nextWeek}) || changed.Note != "Any afternoon" || changed.ChangedAt == nil {
		t.Fatalf("changed = %+v", changed)
	}
	if after := e.count(`SELECT count(*) FROM staff_notice_outbox`); after != before {
		t.Fatalf("changing queued %d notices", after-before)
	}
	if got := e.actions(); !slices.Equal(got, []string{loggedAsked, "visit_request_changed/client"}) {
		t.Fatalf("activity = %v", got)
	}
}

func TestChange_RefusesWhatAskRefusesAndWhatIsNoLongerWaiting(t *testing.T) {
	e := newEnv(t)

	gone := refuse(t, http.MethodPut, e.portalURL(), http.StatusConflict, e.AsClient, reqtest.JSON(oneDay()))
	if gone.Code != apierr.CodeVisitRequestNotWaiting || gone.Message != visitrequest.MsgClientGone {
		t.Fatalf("error = %+v", gone)
	}

	e.ask(oneDay())
	bad := refuse(t, http.MethodPut, e.portalURL(), http.StatusUnprocessableEntity, e.AsClient, reqtest.JSON(visitrequest.Input{}))
	if bad.Details[fieldDays] != visitrequest.MsgNoDays {
		t.Fatalf("error = %+v", bad)
	}
	reqtest.ExpectStatus(t, http.MethodPut, e.portalURL(), http.StatusBadRequest, e.AsClient, reqtest.RawJSON([]byte("[")))
}

func TestCancel_EndsTheRequestAndTheClientMayAskAgain(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	e.ask(oneDay())

	reqtest.ExpectStatus(t, http.MethodDelete, e.portalURL(), http.StatusNoContent, e.AsClient)

	if got := e.state(); got.Request != nil || !got.CanAsk {
		t.Fatalf("state = %+v", got)
	}
	if got := e.list(); len(got.Items) != 0 {
		t.Fatalf("staff still see %d requests", len(got.Items))
	}
	gone := refuse(t, http.MethodDelete, e.portalURL(), http.StatusConflict, e.AsClient)
	if gone.Code != apierr.CodeVisitRequestNotWaiting {
		t.Fatalf("error = %+v", gone)
	}
	e.ask(oneDay())
	if got := e.actions(); !slices.Equal(got, []string{loggedAsked, "visit_request_canceled/client", loggedAsked}) {
		t.Fatalf("activity = %v", got)
	}
}

func TestAskAndChange_AreRefusedForAnErasedClient(t *testing.T) {
	e := newEnv(t)
	asked := e.ask(oneDay())
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)
	_, wantAsk := clientstanding.ActRequestVisit.Check(clientstanding.Erased)
	_, wantChange := clientstanding.ActChangeVisitRequest.Check(clientstanding.Erased)

	ask := refuse(t, http.MethodPost, e.portalURL(), http.StatusConflict, e.AsClient, reqtest.JSON(oneDay()))
	change := refuse(t, http.MethodPut, e.portalURL(), http.StatusConflict, e.AsClient, reqtest.JSON(oneDay()))

	if ask.Message != wantAsk || change.Message != wantChange {
		t.Fatalf("messages = %q / %q, want %q / %q", ask.Message, change.Message, wantAsk, wantChange)
	}
	if state, _, _ := e.stateOf(asked.ID); state != visitrequest.StateWaiting {
		t.Fatalf("request is %s, want untouched", state)
	}
}

func TestEvery_TheClientRoutesRefuseARequestOnAnEngagementThatIsNotTheirs(t *testing.T) {
	e := newEnv(t)
	other := e.AnotherEngagement(fixture.NewClient(fixture.WithPortalLogin()))
	url := e.URL("/api/portal/engagements/" + other.ID + "/visit-request")

	for _, method := range []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodDelete} {
		reqtest.ExpectStatus(t, method, url, http.StatusForbidden, e.AsClient, reqtest.JSON(oneDay()))
	}
}
