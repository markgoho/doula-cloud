package visitrequest_test

import (
	"net/http"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visitrequest"
)

func TestList_ShowsTheWaitingRequestsOfTheClientsTheDoulaIsOn(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	asked := e.ask(visitrequest.Input{Days: []string{today, nextWeek}, TimesOfDay: []visitrequest.TimeOfDay{morning}, Note: mornings})
	e.Colleague(fixture.Doula())

	got := e.list()

	if len(got.Items) != 1 {
		t.Fatalf("items = %+v, want 1", got.Items)
	}
	item := got.Items[0]
	if item.ID != asked.ID || item.EngagementID != e.Engagement.ID || item.ClientID != e.Engagement.Client.ID || item.ClientName != "Jordan Client" {
		t.Fatalf("item = %+v", item)
	}
	if !slices.Equal(item.Days, []string{today, nextWeek}) || item.Note != mornings || len(item.Doulas) != 1 || item.Doulas[0].StaffID != e.Staff.ID {
		t.Fatalf("item = %+v", item)
	}
}

func TestList_OldestFirstAndNarrowedToOneClientOrOneDoula(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	owner := e.Colleague(fixture.Owner())
	e.ask(oneDay())
	e.MoveClockTo(now.Add(time.Minute))
	second := e.AnotherEngagement(fixture.NewClient(fixture.WithPortalLogin(), fixture.ClientName(secondClient)), fixture.WithDoula(owner))
	reqtest.Expect[visitrequest.Request](t, http.MethodPost, e.URL("/api/portal/engagements/"+second.ID+"/visit-request"), http.StatusCreated,
		e.As(second.Client), reqtest.JSON(oneDay()))
	asOwner := e.As(owner)

	all := reqtest.Expect[visitrequest.ListResponse](t, http.MethodGet, e.listURL(""), http.StatusOK, asOwner)
	if len(all.Items) != 2 || all.Items[0].ClientName != "Jordan Client" || all.Items[1].ClientName != secondClient {
		t.Fatalf("items = %+v, want both, oldest first", all.Items)
	}
	one := reqtest.Expect[visitrequest.ListResponse](t, http.MethodGet, e.listURL("?clientId="+second.Client.ID), http.StatusOK, asOwner)
	if len(one.Items) != 1 || one.Items[0].ClientName != secondClient {
		t.Fatalf("items = %+v, want the second Client's", one.Items)
	}
	byDoula := reqtest.Expect[visitrequest.ListResponse](t, http.MethodGet, e.listURL("?staffId="+owner.ID), http.StatusOK, asOwner)
	if len(byDoula.Items) != 1 || byDoula.Items[0].ClientName != secondClient || byDoula.Items[0].Doulas[0].StaffID != owner.ID {
		t.Fatalf("items = %+v, want the owner's one", byDoula.Items)
	}
	const nobody = "00000000-0000-0000-0000-000000000000"
	either := reqtest.Expect[visitrequest.ListResponse](t, http.MethodGet, e.listURL("?staffId="+nobody+","+owner.ID), http.StatusOK, asOwner)
	if len(either.Items) != 1 {
		t.Fatalf("items = %+v, want the owner's one with several Doulas named", either.Items)
	}
}

func TestList_AContractorSeesOnlyTheRequestsOfEngagementsShesGrantedOn(t *testing.T) {
	e := newEnv(t, fixture.SignedInAs(fixture.Contractor(), fixture.Doula()))
	e.ask(oneDay())

	if got := e.list(); len(got.Items) != 0 {
		t.Fatalf("a contractor with no Attachment sees %d requests", len(got.Items))
	}
	testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, e.Staff.ID)
	if got := e.list(); len(got.Items) != 1 {
		t.Fatalf("a contractor with an Attachment sees %d requests, want 1", len(got.Items))
	}
}

func TestList_LeavesOutWhatIsNoLongerWaitingAndAnotherPracticesAndAnErasedClients(t *testing.T) {
	e := newEnv(t, fixture.Attached())
	e.ask(oneDay())
	otherPractice := fixture.Practice(t, e.DB)
	elsewhere := fixture.Engagement(t, e.DB, otherPractice, fixture.NewClient(fixture.WithPortalLogin()))
	reqtest.Expect[visitrequest.Request](t, http.MethodPost, e.URL("/api/portal/engagements/"+elsewhere.ID+"/visit-request"), http.StatusCreated,
		e.As(elsewhere.Client), reqtest.JSON(oneDay()))

	if got := e.list(); len(got.Items) != 1 || got.Items[0].EngagementID != e.Engagement.ID {
		t.Fatalf("items = %+v, want this Practice's one", got.Items)
	}

	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)
	if got := e.list(); len(got.Items) != 0 {
		t.Fatalf("items = %+v, want none once the Client is erased", got.Items)
	}
}

func TestList_RefusesAnIdThatIsNotAUUID(t *testing.T) {
	e := newEnv(t)

	reqtest.ExpectStatus(t, http.MethodGet, e.listURL("?clientId=nope"), http.StatusBadRequest, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodGet, e.listURL("?staffId=nope"), http.StatusBadRequest, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodGet, e.listURL(""), http.StatusUnauthorized)
}
