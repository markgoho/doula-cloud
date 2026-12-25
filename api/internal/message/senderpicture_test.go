package message_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/doulacolor"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/reqtest"
)

const senderPictureVersion = "3f1c2a4e-7d4b-4e57-9a60-0b9d2f6a1c11"

func (e *env) pictureAndVisit(scheduledAt any) {
	e.T.Helper()
	e.Exec(`UPDATE staff SET picture_version = $1 WHERE id = $2`, senderPictureVersion, e.Staff.ID)
	if scheduledAt != nil {
		e.Exec(`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, $3)`,
			e.Engagement.ID, e.Staff.ID, scheduledAt)
	}
}

func TestClientListHandler_CarriesASendersPictureWhereHerVisitsAllowIt(t *testing.T) {
	e := newEnv(t, withPortalClient("Nadia Client"))
	seedMessage(t, e.DB, e.Engagement.ID, "staff", e.Staff.ID, "See you Thursday.")

	e.pictureAndVisit(nil)
	if got := e.portalThread("").Items[0].SenderPicture; got != "" {
		t.Fatalf("senderPicture = %q, want none for a Doula with no scheduled Visit on this Engagement", got)
	}

	e.pictureAndVisit(time.Now().Add(-48 * time.Hour))
	if got := e.portalThread("").Items[0].SenderPicture; got != senderPictureVersion {
		t.Fatalf("senderPicture = %q, want the version for a Doula whose Visit has happened", got)
	}
}

// #4589: a Client's read says the color the Practice picked for the sender; a
// Staff read has it from the session.
func TestListHandler_OnlyAClientsReadCarriesTheSendersColor(t *testing.T) {
	e := newEnv(t, withPortalClient("Nadia Client"))
	seedMessage(t, e.DB, e.Engagement.ID, "staff", e.Staff.ID, "See you Thursday.")
	e.Exec(`UPDATE practice_memberships SET color = 'plum' WHERE staff_id = $1`, e.Staff.ID)

	if got := e.portalThread("").Items[0].SenderColor; got != doulacolor.Plum {
		t.Fatalf("senderColor = %q, want plum", got)
	}
	staffRead := reqtest.Expect[message.ListResponse](t, http.MethodGet, e.staffMessagesURL(), http.StatusOK, e.SignedIn)
	if got := staffRead.Items[0].SenderColor; got != "" {
		t.Fatalf("senderColor on a Staff read = %q, want none", got)
	}
}

func TestClientListHandler_APageAfterACursorCarriesThePictureToo(t *testing.T) {
	e := newEnv(t, withPortalClient("Nadia Client"))
	e.pictureAndVisit(time.Now().Add(48 * time.Hour))
	for range 35 {
		seedMessage(t, e.DB, e.Engagement.ID, "staff", e.Staff.ID, "hello")
	}

	first := e.portalThread("")
	second := e.portalThread("?cursor=" + *first.NextCursor)
	if len(second.Items) != 5 || second.Items[0].SenderPicture != senderPictureVersion {
		t.Fatalf("second page = %+v, want its Messages to carry the version", second.Items)
	}
}

func TestClientListHandler_ADoulaTakenOffKeepsTheIconNotThePicture(t *testing.T) {
	e := newEnv(t, withPortalClient("Nadia Client"))
	seedMessage(t, e.DB, e.Engagement.ID, "staff", e.Staff.ID, "See you Thursday.")
	e.pictureAndVisit(time.Now().Add(48 * time.Hour))
	e.Exec(`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason)
		 VALUES ($1, $2, 'granted', $2, now(), $2, 'taken_off')`, e.Engagement.ID, e.Staff.ID)

	if got := e.portalThread("").Items[0].SenderPicture; got != "" {
		t.Fatalf("senderPicture = %q, want none for a Doula taken off a Visit still to come", got)
	}
}

func TestListHandler_AStaffReadCarriesNoSenderPicture(t *testing.T) {
	e := newEnv(t, withPortalClient("Nadia Client"), signedInAs(fixture.StaffName("Maya Okonkwo")))
	seedMessage(t, e.DB, e.Engagement.ID, "staff", e.Staff.ID, "hello")
	e.pictureAndVisit(time.Now().Add(-48 * time.Hour))

	thread := reqtest.Expect[message.ListResponse](t, http.MethodGet, e.staffMessagesURL(), http.StatusOK, e.SignedIn)
	if len(thread.Items) != 1 || thread.Items[0].SenderPicture != "" {
		t.Fatalf("thread = %+v, want no senderPicture on a Staff read", thread.Items)
	}
}
