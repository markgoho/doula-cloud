package message_test

import (
	"bytes"
	"context"
	"encoding/json/v2"
	"errors"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

// newServer mounts the same routes main.go wires up for this package,
// behind staffauth.Middleware, backed by a fresh in-memory ObjectStore and
// a fresh in-memory Pusher -- no real GCS bucket or VAPID/push service
// reachable from api/ tests, per docs/testing/api.md.
func newServer(t *testing.T, db *testdb.DB, who fixture.Signer) (srv *httptest.Server, session string) {
	t.Helper()
	return newServerWithStoreAndPusher(t, db, who, objectstore.NewMemoryStore(), push.NewFakePusher())
}

// newServerWithStore mirrors newServer but lets the caller inject store
// directly, so a test can exercise the handler's error-handling around a
// store failure (e.g. a GCS outage) -- a path MemoryStore's happy path
// never reaches.
func newServerWithStore(t *testing.T, db *testdb.DB, who fixture.Signer, store objectstore.ObjectStore) (srv *httptest.Server, session string) {
	t.Helper()
	return newServerWithStoreAndPusher(t, db, who, store, push.NewFakePusher())
}

// newServerWithPusher mirrors newServer but lets the caller inject pusher
// directly, so a test can inspect what Message creation sent to it.
func newServerWithPusher(t *testing.T, db *testdb.DB, who fixture.Signer, pusher push.Pusher) (srv *httptest.Server, session string) {
	t.Helper()
	return newServerWithStoreAndPusher(t, db, who, objectstore.NewMemoryStore(), pusher)
}

func newServerWithStoreAndPusher(t *testing.T, db *testdb.DB, who fixture.Signer, store objectstore.ObjectStore, pusher push.Pusher) (srv *httptest.Server, session string) {
	t.Helper()
	mux := http.NewServeMux()
	g := staffauth.NewGatedRouter(mux, db.App)
	ir := idempotency.NewRouter(g, db.App)
	message.Mount(g, ir, db.App, store, pusher)
	return httptest.NewServer(mux), fixture.Session(t, db, who)
}

// failingStore is an objectstore.ObjectStore whose Put and Get always
// fail, standing in for a real GCS outage.
type failingStore struct{}

func (failingStore) Put(_ context.Context, _, _ string, _ io.Reader) error {
	return errors.New("simulated store failure")
}

func (failingStore) Get(_ context.Context, _ string) (io.ReadCloser, error) {
	return nil, errors.New("simulated store failure")
}

func (failingStore) Delete(_ context.Context, _ string) error {
	return errors.New("simulated store failure")
}

func (failingStore) List(_ context.Context, _, _ string, _ int) ([]string, error) {
	return nil, errors.New("simulated store failure")
}

func authedGet(t *testing.T, session, url string) *http.Response {
	t.Helper()
	resp := reqtest.Get(t, url, reqtest.Session(session))
	return resp
}

func authedPost(t *testing.T, session, url string, body []byte) *http.Response {
	t.Helper()
	resp := reqtest.Post(t, url, reqtest.Session(session), reqtest.RawJSON(body))
	return resp
}

// authedMultipartPost posts a multipart/form-data create-Message request:
// a "body" text field plus, when filename is non-empty, an "attachment"
// file field holding content.
func authedMultipartPost(t *testing.T, session, url, body, filename string, content []byte) *http.Response {
	t.Helper()
	return multipartPost(t, url, body, filename, content, reqtest.Session(session))
}

// multipartPost is authedMultipartPost signed in by opts.
func multipartPost(t *testing.T, url, body, filename string, content []byte, opts ...reqtest.Option) *http.Response {
	t.Helper()
	return reqtest.Post(t, url, append(opts, messageForm(t, map[string]string{"body": body}, filename, content))...)
}

// messageForm is a multipart create-Message body: fields, and an
// "attachment" part when filename is non-empty.
func messageForm(t *testing.T, fields map[string]string, filename string, content []byte) reqtest.Option {
	t.Helper()

	var buf bytes.Buffer
	writer := multipart.NewWriter(&buf)
	for name, value := range fields {
		if err := writer.WriteField(name, value); err != nil {
			t.Fatalf("write %s field: %v", name, err)
		}
	}
	if filename != "" {
		part, err := writer.CreateFormFile("attachment", filename)
		if err != nil {
			t.Fatalf("create form file: %v", err)
		}
		if _, err := part.Write(content); err != nil {
			t.Fatalf("write attachment content: %v", err)
		}
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("close multipart writer: %v", err)
	}

	return reqtest.Body(writer.FormDataContentType(), buf.Bytes())
}

// pngContentType is what http.DetectContentType reports for pngBytes.
const pngContentType = "image/png"

// pngBytes is a minimal valid 1x1 PNG, enough for http.DetectContentType
// to recognize it as image/png.
var pngBytes = []byte{
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
	0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
	0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
	0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
	0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
	0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
}

func TestCreateHandler_Success(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p, fixture.StaffName("Jamie Doula"))
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	body, err := json.Marshal(message.CreateRequest{Body: "Hi, checking in on your appointment."})
	if err != nil {
		t.Fatalf("marshal body: %v", err)
	}
	resp := authedPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages", body)
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusCreated)
	out := reqtest.Decode[message.Message](t, resp)
	if out.MessageID == "" || out.SenderType != "staff" || out.SenderID != staff.ID ||
		out.SenderName != "Jamie Doula" || out.Body != "Hi, checking in on your appointment." || out.CreatedAt.IsZero() {
		t.Fatalf("unexpected response: %+v", out)
	}
}

func TestCreateHandler_EmptyBodyRejected(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	body, _ := json.Marshal(message.CreateRequest{Body: "   "})
	resp := authedPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages", body)
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusBadRequest)
}

func TestCreateHandler_InvalidJSONBody(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages", []byte("not json"))
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusBadRequest)
}

func TestCreateHandler_InvalidEngagementID(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	body, _ := json.Marshal(message.CreateRequest{Body: "hello"})
	resp := authedPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/not-a-uuid/messages", body)
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusBadRequest)
}

// TestCreateHandler_NotFoundForEngagementAtDifferentPractice proves the
// ticket's practice-tier isolation AC from the HTTP layer: a Staff member
// at a different Practice can't post into an Engagement's thread, even
// knowing its id. This 404 comes from requireEngagementAtPractice's
// explicit practice_id check, not from messages' own RLS policy -- that
// policy is exercised directly (bypassing any handler) by rls_test.go's
// TestRLS_MessagesPracticeTierScopedToOwnPractice, added in #57.
func TestCreateHandler_NotFoundForEngagementAtDifferentPractice(t *testing.T) {
	db := testdb.New(t)
	homePractice := fixture.Practice(t, db, fixture.PracticeName("Home Practice"))
	staff := fixture.Staff(t, db, homePractice)

	otherPractice := fixture.Practice(t, db, fixture.PracticeName("Other Practice"))
	engagement := fixture.Engagement(t, db, otherPractice, fixture.NewClient(fixture.ClientName("Other Client"), fixture.ClientEmail("other@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	body, _ := json.Marshal(message.CreateRequest{Body: "hello"})
	resp := authedPost(t, session, srv.URL+"/api/practices/"+homePractice.ID+"/engagements/"+engagement.ID+"/messages", body)
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusNotFound)
}

func TestListHandler_EmptyThread(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages")
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusOK)
	out := reqtest.Decode[message.ListResponse](t, resp)
	if len(out.Items) != 0 || out.HasMore || out.NextCursor != nil {
		t.Fatalf("unexpected response: %+v", out)
	}
}

func TestListHandler_InvalidEngagementID(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/not-a-uuid/messages")
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusBadRequest)
}

// TestListHandler_NotFoundForEngagementAtDifferentPractice mirrors
// TestCreateHandler_NotFoundForEngagementAtDifferentPractice for reads: a
// Staff member at a different Practice gets zero rows / 404, per the
// ticket's practice-tier isolation AC -- see that test's comment for why
// this is the app-layer check, not messages' own RLS policy.
func TestListHandler_NotFoundForEngagementAtDifferentPractice(t *testing.T) {
	db := testdb.New(t)
	homePractice := fixture.Practice(t, db, fixture.PracticeName("Home Practice"))
	homeStaff := fixture.Staff(t, db, homePractice)

	otherPractice := fixture.Practice(t, db, fixture.PracticeName("Other Practice"))
	otherStaff := fixture.Staff(t, db, otherPractice)
	engagement := fixture.Engagement(t, db, otherPractice, fixture.NewClient(fixture.ClientName("Other Client"), fixture.ClientEmail("other@example.com")))
	seedMessage(t, db, engagement.ID, "staff", otherStaff.ID, "not visible across practices")

	srv, session := newServer(t, db, homeStaff)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+homePractice.ID+"/engagements/"+engagement.ID+"/messages")
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusNotFound)
}

func TestListHandler_InvalidCursorRejected(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	// Three distinct ways a cursor can be malformed: not valid base64 at
	// all, valid base64 but missing the "created_at|id" separator, and
	// valid base64 with the separator but an unparseable timestamp.
	cases := []string{
		"not!valid!base64!",
		"not-a-cursor",
		"YmFkdGltZXxzb21lLWlk", // base64("badtime|some-id")
	}
	for _, cursor := range cases {
		resp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages?cursor="+cursor)
		defer resp.Body.Close()

		if resp.StatusCode != http.StatusBadRequest {
			t.Fatalf("cursor %q: status = %d, want %d", cursor, resp.StatusCode, http.StatusBadRequest)
		}
	}
}

// TestListHandler_AnyStaffAtSamePracticeSeesAndCanReplyToSameThread proves
// the ticket's "no per-Staff-member sub-threads" AC: Staff A posts, Staff
// B at the same Practice -- who neither created the Engagement nor sent
// the first message -- lists the thread, sees A's message under A's own
// name, and can reply into the same thread.
func TestListHandler_AnyStaffAtSamePracticeSeesAndCanReplyToSameThread(t *testing.T) {
	const messageFromA = "message from A"

	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Shared Practice"))
	staffA := fixture.Staff(t, db, p, fixture.StaffName("Staff A"))
	staffB := fixture.Staff(t, db, p, fixture.StaffName("Staff B"))
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srvA, sessionA := newServer(t, db, staffA)
	defer srvA.Close()
	bodyA, _ := json.Marshal(message.CreateRequest{Body: messageFromA})
	respA := authedPost(t, sessionA, srvA.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages", bodyA)
	defer respA.Body.Close()
	if respA.StatusCode != http.StatusCreated {
		t.Fatalf("Staff A create status = %d, want %d", respA.StatusCode, http.StatusCreated)
	}

	srvB, sessionB := newServer(t, db, staffB)
	defer srvB.Close()

	listResp := authedGet(t, sessionB, srvB.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages")
	defer listResp.Body.Close()
	if listResp.StatusCode != http.StatusOK {
		t.Fatalf("Staff B list status = %d, want %d", listResp.StatusCode, http.StatusOK)
	}
	listed := reqtest.Decode[message.ListResponse](t, listResp)
	if len(listed.Items) != 1 || listed.Items[0].Body != messageFromA || listed.Items[0].SenderName != "Staff A" {
		t.Fatalf("Staff B's view of the thread = %+v, want A's message with A's name", listed.Items)
	}

	bodyB, _ := json.Marshal(message.CreateRequest{Body: "reply from B"})
	replyResp := authedPost(t, sessionB, srvB.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages", bodyB)
	defer replyResp.Body.Close()
	if replyResp.StatusCode != http.StatusCreated {
		t.Fatalf("Staff B reply status = %d, want %d", replyResp.StatusCode, http.StatusCreated)
	}

	finalResp := authedGet(t, sessionA, srvA.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages")
	defer finalResp.Body.Close()
	final := reqtest.Decode[message.ListResponse](t, finalResp)
	if len(final.Items) != 2 {
		t.Fatalf("final thread = %+v, want both messages visible to Staff A", final.Items)
	}
	// Newest first: B's reply was sent after A's message.
	if final.Items[0].Body != "reply from B" || final.Items[1].Body != messageFromA {
		t.Fatalf("final thread order = %+v, want newest first", final.Items)
	}
}

// TestListHandler_ContractorWithoutAttachmentForbidden proves ADR-0008's
// attachment rule: a contractor Doula with no engagement_attachments row
// gets the same "not found" response an out-of-practice Engagement gets.
func TestListHandler_ContractorWithoutAttachmentForbidden(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Contractor Messages Practice"))
	contractor := fixture.Staff(t, db, p, fixture.Contractor())
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client-cm@example.com")))

	srv, session := newServer(t, db, contractor)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages")
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusNotFound)
}

// TestListHandler_ContractorWithGrantedAttachmentSucceeds proves the
// other half: an open, granted attachment reaches.
func TestListHandler_ContractorWithGrantedAttachmentSucceeds(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Contractor Messages Practice 2"))
	staff := fixture.Staff(t, db, p, fixture.Contractor())
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client-cm2@example.com")))
	testdb.SeedGrantedAttachment(t, db, engagement.ID, staff.ID)

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages")
	defer resp.Body.Close()

	reqtest.RequireStatus(t, resp, http.StatusOK)
}

// TestListHandler_PaginatesNewestFirst seeds more than one page of
// Messages and walks the cursor to prove: newest-first ordering, a
// truncated first page with hasMore/nextCursor set, and a second page
// that reaches the remainder with hasMore false.
func TestListHandler_PaginatesNewestFirst(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	const total = 35 // pageSize (30) + 5, to force a second page
	for i := range total {
		seedMessage(t, db, engagement.ID, "staff", staff.ID, "message "+string(rune('A'+i%26)))
	}

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	firstResp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages")
	defer firstResp.Body.Close()
	if firstResp.StatusCode != http.StatusOK {
		t.Fatalf("first page status = %d, want %d", firstResp.StatusCode, http.StatusOK)
	}
	first := reqtest.Decode[message.ListResponse](t, firstResp)
	if len(first.Items) != 30 || !first.HasMore || first.NextCursor == nil {
		t.Fatalf("first page = %d items, hasMore=%v, cursor=%v; want 30/true/non-nil",
			len(first.Items), first.HasMore, first.NextCursor)
	}

	pagecursortest.RequireTimeAndID(t, first.NextCursor, first.Items[29].CreatedAt, first.Items[29].MessageID)
	secondResp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages?cursor="+*first.NextCursor)
	defer secondResp.Body.Close()
	if secondResp.StatusCode != http.StatusOK {
		t.Fatalf("second page status = %d, want %d", secondResp.StatusCode, http.StatusOK)
	}
	second := reqtest.Decode[message.ListResponse](t, secondResp)
	if len(second.Items) != 5 || second.HasMore || second.NextCursor != nil {
		t.Fatalf("second page = %d items, hasMore=%v, cursor=%v; want 5/false/nil",
			len(second.Items), second.HasMore, second.NextCursor)
	}

	seen := map[string]bool{}
	for _, it := range append(first.Items, second.Items...) {
		if seen[it.MessageID] {
			t.Fatalf("message %q appeared on both pages", it.MessageID)
		}
		seen[it.MessageID] = true
	}
	if len(seen) != total {
		t.Fatalf("saw %d distinct messages across both pages, want %d", len(seen), total)
	}
}

// TestCreateHandler_AttachmentUploadAndDownloadRoundTrip proves #60's core
// AC end to end: a multipart create with a valid image attachment succeeds,
// the response DTO carries the attachment metadata, and the attachment
// download endpoint serves back the exact bytes with the sniffed (not
// client-declared) content type.
func TestCreateHandler_AttachmentUploadAndDownloadRoundTrip(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedMultipartPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages",
		"Here's the photo", "photo.png", pngBytes)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusCreated)
	created := reqtest.Decode[message.Message](t, resp)
	if created.AttachmentContentType != pngContentType || created.AttachmentFilename != "photo.png" {
		t.Fatalf("attachment metadata = %+v, want image/png photo.png", created)
	}

	dlResp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages/"+created.MessageID+"/attachment")
	defer dlResp.Body.Close()
	if dlResp.StatusCode != http.StatusOK {
		t.Fatalf("download status = %d, want %d", dlResp.StatusCode, http.StatusOK)
	}
	if got := dlResp.Header.Get("Content-Type"); got != pngContentType {
		t.Fatalf("Content-Type = %q, want image/png", got)
	}
	if got := dlResp.Header.Get("Content-Disposition"); got != `attachment; filename="photo.png"` {
		t.Fatalf("Content-Disposition = %q", got)
	}
	body, err := io.ReadAll(dlResp.Body)
	if err != nil {
		t.Fatalf("read download body: %v", err)
	}
	if !bytes.Equal(body, pngBytes) {
		t.Fatalf("downloaded bytes don't match uploaded bytes")
	}
}

// TestCreateHandler_MultipartTextOnlyNoAttachmentField proves a
// multipart request with a body and no "attachment" field at all
// succeeds as a text-only Message, the same as the JSON path.
func TestCreateHandler_MultipartTextOnlyNoAttachmentField(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedMultipartPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages",
		"text only, sent as multipart", "", nil)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusCreated)
	created := reqtest.Decode[message.Message](t, resp)
	if created.Body != "text only, sent as multipart" || created.AttachmentFilename != "" {
		t.Fatalf("unexpected response: %+v", created)
	}
}

// TestCreateHandler_AttachmentOnlyNoBody proves an attachment alone
// satisfies messages_has_content -- body is optional once an attachment
// is present.
func TestCreateHandler_AttachmentOnlyNoBody(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedMultipartPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages",
		"", "photo.png", pngBytes)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusCreated)
	created := reqtest.Decode[message.Message](t, resp)
	if created.Body != "" || created.AttachmentFilename != "photo.png" {
		t.Fatalf("unexpected response: %+v", created)
	}
}

// TestCreateHandler_AttachmentPDFAccepted proves the second allowed
// content type -- image/* isn't the only kind #56's resolution allows.
func TestCreateHandler_AttachmentPDFAccepted(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	pdfBytes := []byte("%PDF-1.4\nfake pdf content for content-type sniffing\n")
	resp := authedMultipartPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages",
		"Here's the contract", "form.pdf", pdfBytes)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusCreated)
	created := reqtest.Decode[message.Message](t, resp)
	if created.AttachmentContentType != "application/pdf" {
		t.Fatalf("attachmentContentType = %q, want application/pdf", created.AttachmentContentType)
	}
}

// TestCreateHandler_AttachmentTypeList proves the exact list the sniff
// accepts -- JPG, PNG, GIF, WEBP and PDF, the list
// MsgAttachmentWrongType names -- and that everything else is refused in
// those words (#1977). An iPhone's HEIC photo is the case that named it:
// http.DetectContentType does not know HEIC, and most browsers cannot
// show one inline, so it is refused rather than stored. BMP is on the
// list of refusals because the sniff knows it and the old image/* prefix
// let it through.
func TestCreateHandler_AttachmentTypeList(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()
	url := srv.URL + "/api/practices/" + p.ID + "/engagements/" + engagement.ID + "/messages"

	accepted := []struct {
		filename, contentType string
		content               []byte
	}{
		{"photo.jpg", "image/jpeg", []byte("\xFF\xD8\xFF\xE0\x00\x10JFIF\x00")},
		{"pixel.png", pngContentType, pngBytes},
		{"photo.gif", "image/gif", []byte("GIF89a\x01\x00\x01\x00")},
		{"photo.webp", "image/webp", []byte("RIFF\x24\x00\x00\x00WEBPVP8 ")},
		{"form.pdf", "application/pdf", []byte("%PDF-1.4\n")},
	}
	for _, tc := range accepted {
		t.Run("accepts "+tc.filename, func(t *testing.T) {
			resp := authedMultipartPost(t, session, url, "", tc.filename, tc.content)
			defer resp.Body.Close()
			reqtest.RequireStatus(t, resp, http.StatusCreated)
			created := reqtest.Decode[message.Message](t, resp)
			if created.AttachmentContentType != tc.contentType {
				t.Fatalf("attachmentContentType = %q, want %q", created.AttachmentContentType, tc.contentType)
			}
		})
	}

	refused := []struct {
		filename string
		content  []byte
	}{
		// The ftyp box that opens an iPhone's HEIC photo.
		{"IMG_0001.HEIC", []byte("\x00\x00\x00\x18ftypheic\x00\x00\x00\x00mif1heic")},
		{"scan.bmp", []byte("BM\x46\x00\x00\x00\x00\x00\x00\x00\x36\x00\x00\x00")},
		{"notes.txt", []byte("just plain text, not an image or PDF")},
	}
	for _, tc := range refused {
		t.Run("refuses "+tc.filename, func(t *testing.T) {
			resp := authedMultipartPost(t, session, url, "", tc.filename, tc.content)
			defer resp.Body.Close()
			assertFieldRefusal(t, resp, http.StatusBadRequest, "attachment", message.MsgAttachmentWrongType)
		})
	}

	if message.MsgAttachmentWrongType != "The selected file must be a JPG, PNG, GIF, WEBP or PDF" {
		t.Fatalf("MsgAttachmentWrongType = %q, want the list in GOV.UK's form", message.MsgAttachmentWrongType)
	}
}

// TestCreateHandler_AttachmentEmptyRejected proves a 0-byte file is
// refused as empty, in GOV.UK's words, rather than read as the wrong type
// -- http.DetectContentType calls no bytes "text/plain" (#1952).
func TestCreateHandler_AttachmentEmptyRejected(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedMultipartPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages",
		"an empty file", "empty.png", nil)
	defer resp.Body.Close()
	assertFieldRefusal(t, resp, http.StatusBadRequest, "attachment", message.MsgAttachmentEmpty)
}

// assertFieldRefusal checks a refusal's status and that it names field in
// details with exactly want -- the key the compose form maps onto its
// control, and the words the person reads there (#1952).
func assertFieldRefusal(t *testing.T, resp *http.Response, status int, field, want string) {
	t.Helper()
	reqtest.RequireStatus(t, resp, status)
	refusal := reqtest.Decode[apierr.APIError](t, resp)
	if refusal.Message != want || refusal.Details[field] != want {
		t.Fatalf("refusal = %+v, want message and details[%q] = %q", refusal, field, want)
	}
}

// TestCreateHandler_AttachmentOversizedRejected proves the ~10MB cap is
// enforced against the actual (post-parse) attachment size, before Put is
// ever called.
func TestCreateHandler_AttachmentOversizedRejected(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	oversized := bytes.Repeat([]byte("a"), 10<<20+32<<10) // 10MB + 32KB: over the cap, under the request-body ceiling
	resp := authedMultipartPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages",
		"too big", "big.png", oversized)
	defer resp.Body.Close()
	assertFieldRefusal(t, resp, http.StatusRequestEntityTooLarge, "attachment", message.MsgAttachmentTooLarge)
}

// TestCreateHandler_RequestWayOversizedRejectedAtParse proves the
// http.MaxBytesReader wrap: a request so large it can't even be parsed is
// rejected while parsing, before FileHeader.Size is ever consulted --
// with the same 413 status as the post-parse size check, since both are
// the same "attachment too large" failure from the caller's perspective.
func TestCreateHandler_RequestWayOversizedRejectedAtParse(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	wayOversized := bytes.Repeat([]byte("a"), 11<<20) // past apierr.MaxFormBodyBytes entirely
	resp := authedMultipartPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages",
		"way too big", "big.png", wayOversized)
	defer resp.Body.Close()
	assertFieldRefusal(t, resp, http.StatusRequestEntityTooLarge, "attachment", message.MsgAttachmentTooLarge)
}

// TestCreateHandler_MalformedMultipartRejected proves a genuinely
// malformed multipart body (not merely oversized) still gets a distinct
// 400, not the 413 reserved for the size failure.
func TestCreateHandler_MalformedMultipartRejected(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := reqtest.Post(t, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages", reqtest.Session(session), reqtest.Body("multipart/form-data; boundary=doesnotmatch", []byte("not actually multipart")))
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusBadRequest)
}

// TestCreateHandler_EmptyBodyAndNoAttachmentRejected proves
// messages_has_content's "one or the other" rule is enforced by the
// handler too, not just the DB constraint.
func TestCreateHandler_EmptyBodyAndNoAttachmentRejected(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedMultipartPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages", "", "", nil)
	defer resp.Body.Close()
	assertFieldRefusal(t, resp, http.StatusBadRequest, "body", message.MsgMessageOrFile)
}

// TestCreateHandler_StorePutFailureReturns500 exercises the handler's
// error handling around a failed ObjectStore.Put (e.g. a GCS outage) --
// injecting failingStore rather than relying on a coverage:ignore, since
// #60 built ObjectStore as a seam specifically so this path is testable.
func TestCreateHandler_StorePutFailureReturns500(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServerWithStore(t, db, staff, failingStore{})
	defer srv.Close()

	resp := authedMultipartPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages",
		"", "photo.png", pngBytes)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusInternalServerError)
}

// TestAttachmentHandler_StoreGetFailureReturns500 mirrors
// TestCreateHandler_StorePutFailureReturns500 for the download side: a
// Message with attachment metadata already in the DB (seeded directly,
// bypassing Put) whose ObjectStore.Get fails.
func TestAttachmentHandler_StoreGetFailureReturns500(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))
	messageID := seedMessageWithAttachment(t, db, engagement.ID, "staff", staff.ID,
		"messages/whatever/path", pngContentType, "photo.png", int64(len(pngBytes)))

	srv, session := newServerWithStore(t, db, staff, failingStore{})
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages/"+messageID+"/attachment")
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusInternalServerError)
}

// TestAttachmentHandler_StoreGetNotFoundReturns404 proves a Message whose
// attachment metadata is in the DB but whose object was never Put (or is
// otherwise gone from the store) 404s with objectstore.ErrNotFound,
// distinct from TestAttachmentHandler_StoreGetFailureReturns500's genuine
// storage-layer failure.
func TestAttachmentHandler_StoreGetNotFoundReturns404(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))
	messageID := seedMessageWithAttachment(t, db, engagement.ID, "staff", staff.ID,
		"messages/never/put", pngContentType, "photo.png", int64(len(pngBytes)))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages/"+messageID+"/attachment")
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusNotFound)
}

// TestAttachmentHandler_NoAttachmentNotFound proves a text-only Message
// has no attachment to download.
func TestAttachmentHandler_NoAttachmentNotFound(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))
	seedMessage(t, db, engagement.ID, "staff", staff.ID, "text only, no attachment")

	var messageID string
	if err := db.Admin.QueryRowContext(t.Context(), `SELECT id FROM messages WHERE engagement_id = $1`, engagement.ID).Scan(&messageID); err != nil {
		t.Fatalf("query message id: %v", err)
	}

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages/"+messageID+"/attachment")
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusNotFound)
}

// TestAttachmentHandler_InvalidMessageID proves the messageId path param
// is validated the same way engagementId is.
func TestAttachmentHandler_InvalidMessageID(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages/not-a-uuid/attachment")
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusBadRequest)
}

// TestAttachmentHandler_InvalidEngagementID mirrors
// TestCreateHandler_InvalidEngagementID for the attachment download route.
func TestAttachmentHandler_InvalidEngagementID(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/not-a-uuid/messages/00000000-0000-0000-0000-000000000000/attachment")
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusBadRequest)
}

// TestAttachmentHandler_EngagementNotFoundAtDifferentPractice mirrors
// TestCreateHandler_NotFoundForEngagementAtDifferentPractice for the
// attachment download route: a Staff member at a different Practice can't
// reach the Engagement at all, let alone its attachment.
func TestAttachmentHandler_EngagementNotFoundAtDifferentPractice(t *testing.T) {
	db := testdb.New(t)
	homePractice := fixture.Practice(t, db, fixture.PracticeName("Home Practice"))
	staff := fixture.Staff(t, db, homePractice)

	otherPractice := fixture.Practice(t, db, fixture.PracticeName("Other Practice"))
	engagement := fixture.Engagement(t, db, otherPractice, fixture.NewClient(fixture.ClientName("Other Client"), fixture.ClientEmail("other@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+homePractice.ID+"/engagements/"+engagement.ID+"/messages/00000000-0000-0000-0000-000000000000/attachment")
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusNotFound)
}

// TestAttachmentHandler_ContractorWithoutAttachmentForbidden proves
// ADR-0008's attachment rule on the attachment-download route too.
func TestAttachmentHandler_ContractorWithoutAttachmentForbidden(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Contractor Attachment Practice"))
	contractor := fixture.Staff(t, db, p, fixture.Contractor())
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client-ca@example.com")))

	srv, session := newServer(t, db, contractor)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages/00000000-0000-0000-0000-000000000000/attachment")
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusNotFound)
}

// TestAttachmentHandler_WrongEngagementNotFound proves the messageId path
// param is checked against engagement_id explicitly (app-layer, on top of
// RLS): a Message's attachment can't be fetched through a different
// Engagement's URL, even one at the same Practice.
func TestAttachmentHandler_WrongEngagementNotFound(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client One"), fixture.ClientEmail("one@example.com")))
	otherEngagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client Two"), fixture.ClientEmail("two@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	createResp := authedMultipartPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages",
		"", "photo.png", pngBytes)
	defer createResp.Body.Close()
	created := reqtest.Decode[message.Message](t, createResp)

	resp := authedGet(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+otherEngagement.ID+"/messages/"+created.MessageID+"/attachment")
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusNotFound)
}

// TestCreateHandler_JSONRequestStillTextOnly proves the original
// application/json contract is untouched by #60: it never carries an
// attachment, matching pre-#60 behavior exactly.
func TestCreateHandler_JSONRequestStillTextOnly(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Practice"))
	staff := fixture.Staff(t, db, p)
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Client"), fixture.ClientEmail("client@example.com")))

	srv, session := newServer(t, db, staff)
	defer srv.Close()

	body, _ := json.Marshal(message.CreateRequest{Body: "plain JSON, no attachment"})
	resp := authedPost(t, session, srv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages", body)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusCreated)
	created := reqtest.Decode[message.Message](t, resp)
	if created.AttachmentFilename != "" || created.AttachmentContentType != "" {
		t.Fatalf("unexpected attachment on JSON-only create: %+v", created)
	}
}

// TestListHandler_SenderWhoDeletedHerLoginShowsAFormerColleague is #1322's
// fix for the gap #1198 AC2 left standing: staff_practice_visibility
// (00002) reaches a staff row only through a live practice_memberships
// row, same as the gap #887/#1150 named activity.DepartedStaffName ("a
// former colleague") for the Activity ledger, so a Staff reader here now
// reads that same word rather than the "" the code produced before this
// fix -- and still not the redacted "Deleted Staff Member" ADR-0033
// writes to it. Her departure carries the 'removed' event
// endEveryMembership writes (#1455), with her as her own actor, so this
// is 00116's own carve-out at work: the Membership history names her,
// but staff_visible_to_own_practice_membership_history refuses a row
// with deleted_at set.
func TestListHandler_SenderWhoDeletedHerLoginShowsAFormerColleague(t *testing.T) {
	const body = "See you Thursday."

	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Staff Side Deleted Login Practice"))
	sender := fixture.Staff(t, db, p, fixture.StaffName("Maya Okonkwo"))
	staff := fixture.Staff(t, db, p, fixture.Owner())
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Nadia Client"), fixture.ClientEmail("nadia-staff-side@example.com")))

	senderSrv, senderSession := newServer(t, db, sender)
	defer senderSrv.Close()
	b, _ := json.Marshal(message.CreateRequest{Body: body})
	created := authedPost(t, senderSession, senderSrv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages", b)
	defer created.Body.Close()
	if created.StatusCode != http.StatusCreated {
		t.Fatalf("create status = %d, want %d", created.StatusCode, http.StatusCreated)
	}

	testdb.EndMembership(t, db, p.ID, sender.ID, sender.ID)
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE staff SET first_name = $1, last_name = $2, deleted_at = now() WHERE id = $3`,
		staffauth.DeletedStaffFirstName, staffauth.DeletedStaffLastName, sender.ID,
	); err != nil {
		t.Fatalf("redact staff row: %v", err)
	}

	readerSrv, readerSession := newServer(t, db, staff)
	defer readerSrv.Close()
	resp := authedGet(t, readerSession, readerSrv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages")
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)

	thread := reqtest.Decode[message.ListResponse](t, resp)
	if len(thread.Items) != 1 {
		t.Fatalf("thread = %+v, want the one Message she sent", thread.Items)
	}
	if thread.Items[0].SenderName != activity.DepartedStaffName {
		t.Fatalf("senderName = %q, want %q", thread.Items[0].SenderName, activity.DepartedStaffName)
	}
}

// TestListHandler_SenderWhoPlainlyLeftStillNamesHer is
// TestListHandler_SenderWhoDeletedHerLoginShowsAFormerColleague's sibling
// for a plain departure -- no ADR-0033 login deletion, no redacted staff
// row, and the 'removed' activity event every real removal path writes
// (#1455). staff_practice_visibility (00002) no longer reaches her row
// once the Membership is gone, but 00116's
// staff_visible_to_own_practice_membership_history does: the Practice's
// own Membership history names her, so the thread still does too.
func TestListHandler_SenderWhoPlainlyLeftStillNamesHer(t *testing.T) {
	const body = "See you Thursday."

	db := testdb.New(t)
	p := fixture.Practice(t, db, fixture.PracticeName("Staff Side Plain Departure Practice"))
	sender := fixture.Staff(t, db, p, fixture.StaffName("Priya Chandra"))
	owner := fixture.Staff(t, db, p, fixture.Owner())
	engagement := fixture.Engagement(t, db, p, fixture.NewClient(fixture.ClientName("Nadia Client"), fixture.ClientEmail("nadia-staff-side-plain@example.com")))

	senderSrv, senderSession := newServer(t, db, sender)
	defer senderSrv.Close()
	b, _ := json.Marshal(message.CreateRequest{Body: body})
	created := authedPost(t, senderSession, senderSrv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages", b)
	defer created.Body.Close()
	if created.StatusCode != http.StatusCreated {
		t.Fatalf("create status = %d, want %d", created.StatusCode, http.StatusCreated)
	}

	testdb.EndMembership(t, db, p.ID, sender.ID, owner.ID)

	readerSrv, readerSession := newServer(t, db, owner)
	defer readerSrv.Close()
	resp := authedGet(t, readerSession, readerSrv.URL+"/api/practices/"+p.ID+"/engagements/"+engagement.ID+"/messages")
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)

	thread := reqtest.Decode[message.ListResponse](t, resp)
	if len(thread.Items) != 1 {
		t.Fatalf("thread = %+v, want the one Message she sent", thread.Items)
	}
	if thread.Items[0].SenderName != "Priya Chandra" {
		t.Fatalf("senderName = %q, want %q", thread.Items[0].SenderName, "Priya Chandra")
	}
}
