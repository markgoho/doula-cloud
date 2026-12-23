package idempotency_test

import (
	"bytes"
	"encoding/json/v2"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	jsonType     = "application/json"
	actPath      = "/a/act"
	bodyField    = "body"
	fileField    = "attachment"
	photoName    = "photo.png"
	boundKey     = "bound-key"
	boundWidgets = "/practices/{practiceId}/widgets"
	boundThings  = "/portal/engagements/{engagementId}/things"
)

// boundCaller is one signed-in caller and the routes mounted for that
// population: a collection, an act on one item, and an item that takes a
// PUT and a DELETE.
type boundCaller struct {
	name    string
	base    string
	session string
	calls   *atomic.Int32
}

func (c boundCaller) send(t *testing.T, method, path, key string, opts ...reqtest.Option) (status int, body []byte) {
	t.Helper()
	opts = append(opts, reqtest.Session(c.session), reqtest.HeaderIf(key != "", "Idempotency-Key", key))
	resp := reqtest.Do(t, method, c.base+path, opts...)
	defer func() { _ = resp.Body.Close() }()
	return resp.StatusCode, reqtest.ReadBody(t, resp)
}

// newBoundCallers mounts the same handler through every door that applies
// Wrap or WrapClient. The handler answers with the call's number and the
// body it was given, so a test reads whether it ran and on what.
func newBoundCallers(t *testing.T) []boundCaller {
	t.Helper()
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "bound-owner", []string{ownerRole}, "employee")
	client := seedPortalClient(t, db, practiceID, "bound-client", "Bound Client", "bound@example.com")

	var calls atomic.Int32
	echo := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := calls.Add(1)
		body, err := io.ReadAll(r.Body)
		if err != nil {
			apierr.WriteError(w, "Unreadable", http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(strconv.Itoa(int(n)) + ":" + string(body)))
	})

	mux := http.NewServeMux()
	rt := idempotency.NewRouter(staffauth.NewGatedRouter(mux, db.App), db.App)
	for _, route := range []string{"POST %", "POST %/{itemId}/act", "PUT %/{itemId}", "DELETE %/{itemId}"} {
		rt.Replayable(strings.Replace(route, "%", boundWidgets, 1), false, echo)
		rt.ReplayableGated(strings.Replace(route, "%", "/gated"+boundWidgets, 1), false, []string{ownerRole}, echo)
		rt.PortalReplayable(strings.Replace(route, "%", boundThings, 1), echo)
	}
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	staff := authntest.SeedSession(t, db.App, "bound-owner")
	return []boundCaller{
		{name: "Staff", base: srv.URL + "/practices/" + practiceID + "/widgets", session: staff, calls: &calls},
		{name: "Staff behind a role", base: srv.URL + "/gated/practices/" + practiceID + "/widgets", session: staff, calls: &calls},
		{name: "Client", base: srv.URL + "/portal/engagements/" + client.engagementID + "/things", session: client.session, calls: &calls},
	}
}

// TestKeyIsBoundToItsRequest is #4179: a key replays its stored answer to
// the request that made it and to no other. A different request under the
// same key is refused and runs nothing.
func TestKeyIsBoundToItsRequest(t *testing.T) {
	body := func(s string) reqtest.Option { return reqtest.Body(jsonType, []byte(s)) }
	type sent struct {
		method, path string
		opts         []reqtest.Option
	}
	first := sent{http.MethodPost, actPath, []reqtest.Option{body(`{"n":1}`)}}

	for _, caller := range newBoundCallers(t) {
		for _, tc := range []struct {
			name    string
			first   sent
			second  sent
			replays bool
		}{
			{"the same request", first, first, true},
			{"the same request with no body", sent{http.MethodPost, actPath, nil}, sent{http.MethodPost, actPath, nil}, true},
			{"another route", first, sent{http.MethodPost, "", first.opts}, false},
			{"another path parameter", first, sent{http.MethodPost, "/b/act", first.opts}, false},
			{"another body", first, sent{first.method, first.path, []reqtest.Option{body(`{"n":2}`)}}, false},
			{"no body", first, sent{first.method, first.path, nil}, false},
			{"another query", first, sent{first.method, first.path + "?n=2", first.opts}, false},
			{"another method", sent{http.MethodPut, "/a", nil}, sent{http.MethodDelete, "/a", nil}, false},
		} {
			t.Run(caller.name+"/"+tc.name, func(t *testing.T) {
				key := caller.name + tc.name
				status, stored := caller.send(t, tc.first.method, tc.first.path, key, tc.first.opts...)
				if status != http.StatusCreated {
					t.Fatalf("first request = %d %s, want 201", status, stored)
				}
				ran := caller.calls.Load()

				resp := reqtest.Do(t, tc.second.method, caller.base+tc.second.path,
					append([]reqtest.Option{reqtest.Session(caller.session), reqtest.Header("Idempotency-Key", key)}, tc.second.opts...)...)
				defer func() { _ = resp.Body.Close() }()
				if tc.replays {
					reqtest.RequireStatus(t, resp, http.StatusCreated)
					if got := reqtest.ReadBody(t, resp); !bytes.Equal(got, stored) {
						t.Fatalf("retry = %s, want the stored %s", got, stored)
					}
				} else {
					refusal := reqtest.DecodeStatus[apierr.APIError](t, resp, http.StatusConflict)
					if refusal.Code != "IDEMPOTENCY_KEY_REUSED" || refusal.Message == "" {
						t.Fatalf("refusal = %+v, want IDEMPOTENCY_KEY_REUSED with a message", refusal)
					}
				}
				if got := caller.calls.Load(); got != ran {
					t.Fatalf("the handler ran %d more times, want 0", got-ran)
				}

				if status, got := caller.send(t, tc.first.method, tc.first.path, key, tc.first.opts...); status != http.StatusCreated || !bytes.Equal(got, stored) {
					t.Fatalf("a later retry of the first request = %d %s, want the stored %s", status, got, stored)
				}
			})
		}
	}
}

// TestKeyStoredBeforeRequestsWereBound proves a row with no request hash,
// written before #4179, matches no request: it is refused, never replayed
// and never run again.
func TestKeyStoredBeforeRequestsWereBound(t *testing.T) {
	db := testdb.New(t)
	practiceID, staffID := testdb.SeedStaffAtNewPractice(t, db, "unbound-owner", []string{doulaRole}, "employee")
	seedStoredKey(t, db, boundKey, practiceID, staffID)
	var calls int
	srv, session := newIdempotencyServer(t, db, "unbound-owner", &calls, http.StatusCreated)
	defer srv.Close()

	resp := postWidget(t, srv, session, practiceID, boundKey)
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusConflict || calls != 0 {
		t.Fatalf("status = %d after %d calls, want 409 after 0", resp.StatusCode, calls)
	}
}

// TestKeyOnABodyAtTheLimit proves the largest body apierr.DecodeJSON takes
// is bound whole, and that one byte more reaches the handler unaltered,
// stores nothing, and is still refused under a key that is already used.
func TestKeyOnABodyAtTheLimit(t *testing.T) {
	caller := newBoundCallers(t)[0]
	atLimit := bytes.Repeat([]byte("a"), apierr.MaxRequestBodyBytes)
	lastByteDiffers := append(bytes.Clone(atLimit[:len(atLimit)-1]), 'b')
	over := append(bytes.Clone(atLimit), 'a')
	post := func(key string, body []byte) (int, []byte) {
		return caller.send(t, http.MethodPost, "", key, reqtest.Body(jsonType, body))
	}

	status, stored := post("at-limit", atLimit)
	if status != http.StatusCreated || !bytes.HasSuffix(stored, append([]byte(":"), atLimit...)) {
		t.Fatalf("at the limit: %d with %d bytes, want 201 echoing every byte", status, len(stored))
	}
	if _, retried := post("at-limit", atLimit); !bytes.Equal(retried, stored) {
		t.Fatal("a retry at the limit was not replayed")
	}
	for name, body := range map[string][]byte{"last byte differs": lastByteDiffers, "over the limit": over} {
		if status, _ := post("at-limit", body); status != http.StatusConflict {
			t.Fatalf("%s: status = %d, want 409", name, status)
		}
	}

	for range 2 {
		ran := caller.calls.Load()
		if status, got := post("over-limit", over); status != http.StatusCreated || !bytes.HasSuffix(got, append([]byte(":"), over...)) {
			t.Fatalf("over the limit: %d with %d bytes, want the handler given every byte", status, len(got))
		}
		if caller.calls.Load() != ran+1 {
			t.Fatal("a body over the limit was replayed, want the handler to run")
		}
	}
}

type formPart struct{ field, filename, content string }

// form encodes parts under a new random boundary, as a browser does each
// time it sends the same FormData.
func form(t *testing.T, parts ...formPart) reqtest.Option {
	t.Helper()
	contentType, content := formBytes(t, parts...)
	return reqtest.Body(contentType, content)
}

func formBytes(t *testing.T, parts ...formPart) (contentType string, content []byte) {
	t.Helper()
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	for _, p := range parts {
		var part io.Writer
		var err error
		if p.filename == "" {
			part, err = w.CreateFormField(p.field)
		} else {
			part, err = w.CreateFormFile(p.field, p.filename)
		}
		if err != nil {
			t.Fatalf("create part %s: %v", p.field, err)
		}
		if _, err := part.Write([]byte(p.content)); err != nil {
			t.Fatalf("write part %s: %v", p.field, err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatalf("close form: %v", err)
	}
	return w.FormDataContentType(), buf.Bytes()
}

// TestKeyOnAMessageWithAFile proves the retry a browser really makes, the
// same form under a new boundary, is replayed on both message routes, and
// that a change to any field or to one byte of the file is refused.
func TestKeyOnAMessageWithAFile(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "form-owner", []string{ownerRole}, "employee")
	client := seedPortalClient(t, db, practiceID, "form-client", "Form Client", "form@example.com")
	srv := newPortalMessageServer(t, db)
	defer srv.Close()

	photo := string(pngBytes) + strings.Repeat("x", 2<<20)
	text := formPart{bodyField, "", "photo attached"}
	file := formPart{fileField, photoName, photo}

	want := 0
	for _, caller := range []struct{ name, url, session string }{
		{"Staff", srv.URL + "/api/practices/" + practiceID, authntest.SeedSession(t, db.App, "form-owner")},
		{"Client", srv.URL + "/api/portal", client.session},
	} {
		t.Run(caller.name, func(t *testing.T) {
			url := caller.url + "/engagements/" + client.engagementID + "/messages"
			send := func(want int, opt reqtest.Option) []byte {
				t.Helper()
				return reqtest.ExpectBody(t, http.MethodPost, url, want, opt,
					reqtest.Session(caller.session), reqtest.Header("Idempotency-Key", boundKey))
			}
			first := send(http.StatusCreated, form(t, text, file))
			if retried := send(http.StatusCreated, form(t, text, file)); !bytes.Equal(retried, first) {
				t.Fatalf("retry = %s, want the stored %s", retried, first)
			}
			for name, changed := range map[string]reqtest.Option{
				"another text":      form(t, formPart{bodyField, "", "photo attached!"}, file),
				"another filename":  form(t, text, formPart{fileField, "photo2.png", photo}),
				"one byte of file":  form(t, text, formPart{fileField, photoName, photo[:len(photo)-1] + "y"}),
				"no file":           form(t, text),
				"a field moved out": form(t, formPart{"other", "", "photo attached"}, file),
				"text as JSON":      reqtest.Body(jsonType, []byte(`{"body":"photo attached"}`)),
			} {
				if refused := send(http.StatusConflict, changed); !bytes.Contains(refused, []byte("IDEMPOTENCY_KEY_REUSED")) {
					t.Errorf("%s: %s, want IDEMPOTENCY_KEY_REUSED", name, refused)
				}
			}
			want++
			if n := countMessages(t, db, client.engagementID); n != want {
				t.Fatalf("messages = %d, want %d", n, want)
			}
		})
	}
}

// TestKeyOnAFormThatCannotBeRead proves the handler still gives its own
// refusal for a form Wrap could not parse, and never a partial form.
func TestKeyOnAFormThatCannotBeRead(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Bad Form Practice")
	client := seedPortalClient(t, db, practiceID, "bad-form-client", "Bad Form", "bad-form@example.com")
	srv := newPortalMessageServer(t, db)
	defer srv.Close()
	url := srv.URL + "/api/portal/engagements/" + client.engagementID + "/messages"

	tooLarge := form(t, formPart{fileField, photoName, string(pngBytes) + strings.Repeat("x", 11<<20)})
	malformed := reqtest.Body("multipart/form-data; boundary=b",
		[]byte("--b\r\nnot a header\r\n\r\n"+strings.Repeat("x", 8<<10)+"\r\n--b\r\nContent-Disposition: form-data; name=\"body\"\r\n\r\nhalf\r\n--b--\r\n"))
	for _, tc := range []struct {
		name string
		body reqtest.Option
		want int
	}{
		{"too large", tooLarge, http.StatusRequestEntityTooLarge},
		{"malformed", malformed, http.StatusBadRequest},
	} {
		for range 2 {
			reqtest.ExpectStatus(t, http.MethodPost, url, tc.want, tc.body,
				reqtest.Session(client.session), reqtest.Header("Idempotency-Key", tc.name))
		}
	}
	if n := countMessages(t, db, client.engagementID); n != 0 {
		t.Fatalf("messages = %d, want 0", n)
	}
}

// TestKeyOnAFormAtTheSizeLimit proves the layer that hashes a form and the
// handler that reads it share one limit: a form of exactly that size is stored
// and replayed, and one byte more gets the Message handler's own refusal.
func TestKeyOnAFormAtTheSizeLimit(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Size Limit Practice")
	client := seedPortalClient(t, db, practiceID, "size-client", "Size Client", "size@example.com")
	srv := newPortalMessageServer(t, db)
	defer srv.Close()
	url := srv.URL + "/api/portal/engagements/" + client.engagementID + "/messages"

	file := formPart{fileField, photoName, string(pngBytes) + strings.Repeat("x", apierr.MaxFormFileBytes-len(pngBytes))}
	formOf := func(size int) reqtest.Option {
		t.Helper()
		_, unpadded := formBytes(t, file, formPart{"pad", "", ""})
		contentType, content := formBytes(t, file, formPart{"pad", "", strings.Repeat("p", size-len(unpadded))})
		if len(content) != size {
			t.Fatalf("form = %d bytes, want %d", len(content), size)
		}
		return reqtest.Body(contentType, content)
	}
	send := func(key string, size, want int) []byte {
		t.Helper()
		return reqtest.ExpectBody(t, http.MethodPost, url, want, formOf(size),
			reqtest.Session(client.session), reqtest.Header("Idempotency-Key", key))
	}

	first := send("at-limit", apierr.MaxFormBodyBytes, http.StatusCreated)
	if again := send("at-limit", apierr.MaxFormBodyBytes, http.StatusCreated); !bytes.Equal(again, first) {
		t.Fatalf("retry = %s, want the stored %s", again, first)
	}
	for range 2 {
		refused := send("over-limit", apierr.MaxFormBodyBytes+1, http.StatusRequestEntityTooLarge)
		var refusal apierr.APIError
		if err := json.Unmarshal(refused, &refusal); err != nil {
			t.Fatalf("decode refusal: %v", err)
		}
		if refusal.Message != message.MsgAttachmentTooLarge || refusal.Details[fileField] != message.MsgAttachmentTooLarge {
			t.Fatalf("refusal = %+v, want the handler's %q", refusal, message.MsgAttachmentTooLarge)
		}
	}
	if n := countMessages(t, db, client.engagementID); n != 1 {
		t.Fatalf("messages = %d, want 1", n)
	}
}

type brokenBody struct{ sent io.Reader }

func (b brokenBody) Read(p []byte) (int, error) {
	n, err := b.sent.Read(p)
	if err == io.EOF {
		err = io.ErrUnexpectedEOF
	}
	return n, err //nolint:wrapcheck // implements io.Reader
}

func (brokenBody) Close() error { return nil }

// TestKeyOnABodyThatBreaksOff proves a body cut short in transit reaches
// the handler as the same broken body, and that its refusal is not kept:
// the whole body sent again under the key runs.
func TestKeyOnABodyThatBreaksOff(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "broken-owner", []string{doulaRole}, "employee")
	mux := http.NewServeMux()
	mux.Handle("POST "+boundWidgets, staffauth.Middleware(db.App)(idempotency.Wrap(http.HandlerFunc(
		func(w http.ResponseWriter, r *http.Request) {
			var in struct{ N int }
			if apierr.DecodeJSON(w, r, &in) {
				w.WriteHeader(http.StatusCreated)
			}
		}))))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Break") != "" {
			r.Body = brokenBody{r.Body}
		}
		mux.ServeHTTP(w, r)
	}))
	defer srv.Close()
	session := authntest.SeedSession(t, db.App, "broken-owner")

	for _, tc := range []struct {
		breaks bool
		want   int
	}{{true, http.StatusBadRequest}, {false, http.StatusCreated}, {true, http.StatusConflict}} {
		reqtest.ExpectStatus(t, http.MethodPost, srv.URL+"/practices/"+practiceID+"/widgets", tc.want,
			reqtest.Body(jsonType, []byte(`{"N":1}`)), reqtest.Session(session),
			reqtest.Header("Idempotency-Key", boundKey), reqtest.HeaderIf(tc.breaks, "X-Break", "1"))
	}
}

// TestKeyOnAFormSentToARouteThatTakesJSON proves a form Wrap has parsed
// does not reach a JSON handler as an empty body.
func TestKeyOnAFormSentToARouteThatTakesJSON(t *testing.T) {
	caller := newBoundCallers(t)[0]
	if status, body := caller.send(t, http.MethodPost, "", boundKey, form(t, formPart{bodyField, "", "hi"})); status != http.StatusBadRequest {
		t.Fatalf("status = %d %s, want 400 from the handler's own read", status, body)
	}
}
