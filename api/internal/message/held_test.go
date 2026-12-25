package message_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/devicetime"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/reqtest"
)

// A Message written with no signal is added once however often it is sent, and
// says when it was written beside when it arrived (#1933).
func TestCreateHandler_AHeldMessageKeepsBothTimes(t *testing.T) {
	now := time.Date(2027, 1, 5, 17, 0, 0, 0, time.UTC)
	written := time.Date(2027, 1, 5, 14, 14, 0, 0, time.UTC)
	e := newEnv(t, fixture.Attached(), withPortalClient("Jordan Client"), fixture.At(now))
	send := func() message.Message {
		return reqtest.Expect[message.Message](t, http.MethodPost, e.staffMessagesURL(), http.StatusCreated, e.SignedIn,
			reqtest.Header(devicetime.Header, written.Format(time.RFC3339)), reqtest.Header("Idempotency-Key", "made-on-the-device"),
			reqtest.JSON(message.CreateRequest{Body: "On my way"}))
	}
	sent, again := send(), send()
	reqtest.ExpectStatus(t, http.MethodPost, e.staffMessagesURL(), http.StatusCreated, e.SignedIn, reqtest.JSON(message.CreateRequest{Body: "Here"}))

	thread := reqtest.Expect[message.ListResponse](t, http.MethodGet, e.staffMessagesURL(), http.StatusOK, e.SignedIn).Items
	if len(thread) != 2 || sent.MessageID != again.MessageID {
		t.Fatalf("thread = %+v, want the held Message once", thread)
	}
	for _, m := range thread {
		isHeld := m.MessageID == sent.MessageID
		if (m.WrittenAt != nil) != isHeld || (isHeld && (!m.WrittenAt.Equal(written) || !m.CreatedAt.Equal(now))) {
			t.Fatalf("Message %q = written %v, received %v", m.Body, m.WrittenAt, m.CreatedAt)
		}
	}
}
