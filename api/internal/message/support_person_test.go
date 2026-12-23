package message_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/reqtest"
)

const fromClient = "client"

// TestClientMessages_NameWhoeverWroteThem proves the Client's side of a
// thread says which of two people wrote each Message (ADR-0083).
func TestClientMessages_NameWhoeverWroteThem(t *testing.T) {
	e := newEnv(t, fixture.WithClient(fixture.WithPortalLogin(), fixture.ClientName("Jordan")))
	person := fixture.SupportPerson(t, e.DB, e.Engagement, "Alex Rivera", true)
	support := e.As(person)
	url := e.URL("/api/portal/engagements/" + e.Engagement.ID + "/messages")

	written := reqtest.Expect[message.Message](t, http.MethodPost, url, http.StatusCreated, support, reqtest.JSON(message.CreateRequest{Body: "On our way"}))
	if written.SenderName != "Alex Rivera" || written.SupportPersonID != person.ID || written.SenderType != fromClient {
		t.Errorf("written = %+v", written)
	}
	own := reqtest.Expect[message.Message](t, http.MethodPost, url, http.StatusCreated, e.AsClient, reqtest.JSON(message.CreateRequest{Body: "Thank you"}))
	if own.SenderName != "Jordan" || own.SupportPersonID != "" {
		t.Errorf("the Client's own = %+v", own)
	}

	for who, read := range map[string]struct {
		url string
		as  reqtest.Option
	}{
		"the Client":         {url, e.AsClient},
		"the Support Person": {url, support},
		"Staff":              {e.PracticeURL("/engagements/" + e.Engagement.ID + "/messages"), e.SignedIn},
	} {
		names := map[string]string{}
		for _, m := range reqtest.Expect[message.ListResponse](t, http.MethodGet, read.url, http.StatusOK, read.as).Items {
			names[m.Body] = m.SenderName
		}
		if names["On our way"] != "Alex Rivera" || names["Thank you"] != "Jordan" {
			t.Errorf("%s reads %v", who, names)
		}
	}
}
