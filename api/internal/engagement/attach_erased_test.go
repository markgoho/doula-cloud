package engagement_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/clientstanding"
	"doula-cloud/api/internal/fixture"
)

// The tests in this file are #3112: no new Doula goes on an erased
// Client's Engagement (ADR-0027), whoever presses, and the Engagement read
// says so; taking one off still works.

func TestAttachSelfHandler_RefusesAnErasedClientsEngagement(t *testing.T) {
	e := newEnv(t, withEngagement(fixture.Status(fixture.StatusActive)))
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)

	d := e.detail()
	if d.CanAttachSelf || d.CanAddDoulas {
		t.Fatalf("detail canAttachSelf = %v, canAddDoulas = %v on an erased Client's Engagement, want both false", d.CanAttachSelf, d.CanAddDoulas)
	}
	body := e.attachSelf(http.StatusConflict)

	if _, want := clientstanding.ActAttachDoula.Check(clientstanding.Erased); body.Message != want {
		t.Fatalf("message = %q, want %q", body.Message, want)
	}
	if got := e.attachments(); len(got) != 0 {
		t.Fatalf("a refused press wrote an attachment: %+v", got)
	}
}

func TestAttachDoulaHandler_RefusesAnErasedClientsEngagement(t *testing.T) {
	e := newAttachingEnv(t, fixture.OwnerCase, nil, withEngagement(fixture.Status(fixture.StatusActive)))
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)

	body := e.put(http.StatusConflict)

	if _, want := clientstanding.ActAttachDoula.Check(clientstanding.Erased); body.Message != want {
		t.Fatalf("message = %q, want %q", body.Message, want)
	}
	if got := readOpenAttachments(t, e.DB, e.Engagement.ID, e.Doula.ID); len(got) != 0 {
		t.Fatalf("a refused press wrote an attachment: %+v", got)
	}
}

func TestTakeOffDoulaHandler_StillWorksAfterErasure(t *testing.T) {
	e := newAttachingEnv(t, fixture.OwnerCase, nil, withEngagement(fixture.Status(fixture.StatusActive)))
	e.put(http.StatusOK)
	fixture.EraseClient(t, e.DB, e.Engagement.Client.ID)

	body := e.takeOff(e.Engagement.ID, e.Doula.ID, http.StatusOK)

	if len(body.Doulas) != 0 {
		t.Fatalf("doulas = %+v, want none", body.Doulas)
	}
}

func TestDetail_ALiveActiveEngagementCanAddDoulas(t *testing.T) {
	e := newEnv(t, withEngagement(fixture.Status(fixture.StatusActive)))

	if !e.detail().CanAddDoulas {
		t.Fatal("canAddDoulas = false on a live, active Engagement, want true")
	}
}
