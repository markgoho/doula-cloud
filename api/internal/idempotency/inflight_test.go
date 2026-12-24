package idempotency_test

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/clientauth"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	// longWait is an in-flight wait no loaded machine reaches.
	longWait = 5 * time.Minute
	// holdHeader names what a request does once it is inside its handler.
	// No header is part of what a key is bound to, so a duplicate can
	// differ in it.
	holdHeader   = "X-Hold"
	holdThenAct  = "act"
	holdThenFail = "fail"
	inFlightKey  = "in-flight-key"
	inFlightBody = `{"n":1}`
)

// held is a request stopped inside its handler: the backend its
// transaction runs on, and what lets it go on.
type held struct {
	backend int
	release chan struct{}
}

type answer struct {
	status     int
	body       string
	retryAfter string
	err        error
}

type inFlightDoor struct {
	name, url, session string
	client             *http.Client
}

// inFlightEnv mounts one act behind each door that applies Wrap or
// WrapClient. The act is a row in acts, written on the request's own
// transaction, so a test counts what was committed.
type inFlightEnv struct {
	db         *testdb.DB
	practiceID string
	held       chan held
	doors      []inFlightDoor
}

func newInFlightEnv(t *testing.T, wait time.Duration) *inFlightEnv {
	t.Helper()
	idempotency.SetInFlightWait(t, wait)
	db := testdb.New(t)
	db.OptOutOfOneConnectionPool("the requests overlap on purpose, each on its own connection")
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "in-flight-owner", []string{ownerRole}, "employee")
	client := seedPortalClient(t, db, practiceID, "in-flight-client", "In Flight", "in-flight@example.com")
	if _, err := db.Admin.ExecContext(t.Context(), `CREATE TABLE acts (key text); GRANT INSERT ON acts TO app_runtime`); err != nil {
		t.Fatalf("create acts: %v", err)
	}

	e := &inFlightEnv{db: db, practiceID: practiceID, held: make(chan held)}
	mux := http.NewServeMux()
	rt := idempotency.NewRouter(staffauth.NewGatedRouter(mux, db.App), db.App)
	rt.Replayable("POST "+boundWidgets, false, http.HandlerFunc(e.act))
	rt.ReplayableGated("POST /gated"+boundWidgets, false, []string{ownerRole}, http.HandlerFunc(e.act))
	rt.PortalReplayable("POST "+boundThings, http.HandlerFunc(e.act))
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	staff := authntest.SeedSession(t, db.App, "in-flight-owner")
	e.doors = []inFlightDoor{
		{"Replayable", srv.URL + "/practices/" + practiceID + "/widgets", staff, srv.Client()},
		{"ReplayableGated", srv.URL + "/gated/practices/" + practiceID + "/widgets", staff, srv.Client()},
		{"PortalReplayable", srv.URL + "/portal/engagements/" + client.engagementID + "/things", client.session, srv.Client()},
	}
	return e
}

// act answers with the lock_timeout it runs under, which a wait for the
// key must not leave changed.
func (e *inFlightEnv) act(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	tx, ok := staffauth.Tx(ctx)
	if !ok {
		tx, _ = clientauth.Tx(ctx)
	}
	var backend int
	var lockTimeout string
	if err := tx.QueryRowContext(ctx, `SELECT pg_backend_pid(), current_setting('lock_timeout')`).Scan(&backend, &lockTimeout); err != nil {
		apierr.WriteError(w, err.Error(), http.StatusInternalServerError)
		return
	}
	hold := r.Header.Get(holdHeader)
	if hold != "" {
		h := held{backend, make(chan struct{})}
		e.held <- h
		select {
		case <-h.release:
		case <-ctx.Done():
		}
	}
	if hold == holdThenFail {
		apierr.WriteError(w, "Failed", http.StatusInternalServerError)
		return
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO acts VALUES ($1)`, r.Header.Get("Idempotency-Key")); err != nil {
		apierr.WriteError(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusCreated)
	_, _ = fmt.Fprintf(w, `{"backend":%d,"lockTimeout":%q}`, backend, lockTimeout)
}

// send posts body to door in the background. It never fails the test
// itself: the caller reads the answer.
func (d inFlightDoor) send(ctx context.Context, key, body, hold string) <-chan answer {
	answered := make(chan answer, 1)
	go func() {
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.url, strings.NewReader(body))
		if err != nil {
			answered <- answer{err: err}
			return
		}
		authntest.AddSessionCookie(req, d.session)
		req.Header.Set("Content-Type", jsonType)
		req.Header.Set("Idempotency-Key", key)
		if hold != "" {
			req.Header.Set(holdHeader, hold)
		}
		resp, err := d.client.Do(req)
		if err != nil {
			answered <- answer{err: err}
			return
		}
		defer func() { _ = resp.Body.Close() }()
		got, err := io.ReadAll(resp.Body)
		answered <- answer{resp.StatusCode, string(got), resp.Header.Get("Retry-After"), err}
	}()
	return answered
}

// hold sends a request and returns once it is inside its handler.
func (e *inFlightEnv) hold(ctx context.Context, door inFlightDoor, key, how string) (<-chan answer, held) {
	answered := door.send(ctx, key, inFlightBody, how)
	return answered, <-e.held
}

// requireReplay sends door's request again and wants the stored answer.
func (d inFlightDoor) requireReplay(t *testing.T, key string, want answer) {
	t.Helper()
	if got := <-d.send(t.Context(), key, inFlightBody, ""); got != want {
		t.Fatalf("a later retry = %+v, want the stored answer %+v", got, want)
	}
}

// atEachDoor runs one subtest for each door, under a key of its own.
func (e *inFlightEnv) atEachDoor(t *testing.T, run func(t *testing.T, door inFlightDoor, key string)) {
	t.Helper()
	for _, door := range e.doors {
		t.Run(door.name, func(t *testing.T) { run(t, door, door.name) })
	}
}

// awaitWaiter returns once one request is waiting for a key's claim.
func (e *inFlightEnv) awaitWaiter(t *testing.T) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), time.Minute)
	defer cancel()
	for {
		var waiting int
		if err := e.db.Admin.QueryRowContext(ctx,
			`SELECT count(*) FROM pg_locks l JOIN pg_database d ON d.oid = l.database
			  WHERE d.datname = current_database() AND l.locktype = 'advisory' AND NOT l.granted`,
		).Scan(&waiting); err != nil {
			t.Fatalf("no request came to wait for the key: %v", err)
		}
		if waiting == 1 {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func (e *inFlightEnv) requireOneAct(t *testing.T, key string) {
	t.Helper()
	if n := testdb.Scalar[int](t, e.db.Admin, `SELECT count(*) FROM acts WHERE key = $1`, key); n != 1 {
		t.Fatalf("the act happened %d times, want 1", n)
	}
}

func requireRan(t *testing.T, got answer) {
	t.Helper()
	if got.err != nil || got.status != http.StatusCreated || !strings.Contains(got.body, `"lockTimeout":"0"`) {
		t.Fatalf("answer = %+v, want 201 from a handler with no lock_timeout", got)
	}
}

// TestKeyInFlight_DuplicateWaitsAndReplays is #4198: a duplicate sent while
// the first request runs waits for it and gets its answer, and the act
// happens once. Meanwhile the claim locks nothing but the key.
func TestKeyInFlight_DuplicateWaitsAndReplays(t *testing.T) {
	e := newInFlightEnv(t, longWait)
	e.atEachDoor(t, func(t *testing.T, door inFlightDoor, key string) {
		t.Helper()
		first, h := e.hold(t.Context(), door, key, holdThenAct)
		duplicate := door.send(t.Context(), key, inFlightBody, "")
		e.awaitWaiter(t)

		if _, err := e.db.Admin.ExecContext(t.Context(), `SELECT 1 FROM practices WHERE id = $1 FOR UPDATE NOWAIT`, e.practiceID); err != nil {
			t.Errorf("the claim holds the Practice against an act that locks it: %v", err)
		}
		requireRan(t, <-door.send(t.Context(), key+"-other", inFlightBody, ""))

		close(h.release)
		want := <-first
		requireRan(t, want)
		if got := <-duplicate; got != want {
			t.Fatalf("duplicate = %+v, want the first answer %+v", got, want)
		}
		door.requireReplay(t, key, want)
		e.requireOneAct(t, key)
	})
}

// TestKeyInFlight_AnotherRequestUnderTheKeyIsRefused proves a different
// request waits as a duplicate does and is then told the key is taken.
func TestKeyInFlight_AnotherRequestUnderTheKeyIsRefused(t *testing.T) {
	e := newInFlightEnv(t, longWait)
	door := e.doors[0]
	first, h := e.hold(t.Context(), door, inFlightKey, holdThenAct)
	other := door.send(t.Context(), inFlightKey, `{"n":2}`, "")
	e.awaitWaiter(t)
	close(h.release)

	requireRan(t, <-first)
	if got := <-other; got.status != http.StatusConflict || !strings.Contains(got.body, "IDEMPOTENCY_KEY_REUSED") {
		t.Fatalf("another request = %+v, want 409 IDEMPOTENCY_KEY_REUSED", got)
	}
	e.requireOneAct(t, inFlightKey)
}

// TestKeyInFlight_FirstRequestFails proves the claim ends with its request
// however the request ends, and the duplicate then does the act itself:
// a 5xx, a caller who went away, and a connection that was lost.
func TestKeyInFlight_FirstRequestFails(t *testing.T) {
	e := newInFlightEnv(t, longWait)
	for name, tc := range map[string]struct {
		hold string
		end  func(t *testing.T, h held, hangUp context.CancelFunc)
	}{
		"5xx":         {holdThenFail, func(_ *testing.T, h held, _ context.CancelFunc) { close(h.release) }},
		"caller gone": {holdThenAct, func(_ *testing.T, _ held, hangUp context.CancelFunc) { hangUp() }},
		"connection lost": {holdThenAct, func(t *testing.T, h held, _ context.CancelFunc) {
			t.Helper()
			if !testdb.Scalar[bool](t, e.db.Admin, `SELECT pg_terminate_backend($1)`, h.backend) {
				t.Fatal("the first request's connection was not ended")
			}
			close(h.release)
		}},
	} {
		for _, door := range e.doors {
			t.Run(name+"/"+door.name, func(t *testing.T) {
				key := name + door.name
				ctx, hangUp := context.WithCancel(t.Context())
				defer hangUp()
				first, h := e.hold(ctx, door, key, tc.hold)
				duplicate := door.send(t.Context(), key, inFlightBody, "")
				e.awaitWaiter(t)
				tc.end(t, h, hangUp)

				if got := <-first; got.err == nil && got.status != http.StatusInternalServerError {
					t.Fatalf("first = %+v, want a 500 or no answer", got)
				}
				want := <-duplicate
				requireRan(t, want)
				door.requireReplay(t, key, want)
				e.requireOneAct(t, key)
			})
		}
	}
}

// TestKeyInFlight_StopsWaiting proves a duplicate gives its connection back
// when the first request outlasts the wait: a 409 with its own code and
// Retry-After, after which the same key replays.
func TestKeyInFlight_StopsWaiting(t *testing.T) {
	e := newInFlightEnv(t, 50*time.Millisecond)
	e.atEachDoor(t, func(t *testing.T, door inFlightDoor, key string) {
		t.Helper()
		first, h := e.hold(t.Context(), door, key, holdThenAct)

		resp := reqtest.Do(t, http.MethodPost, door.url, reqtest.Session(door.session),
			reqtest.Body(jsonType, []byte(inFlightBody)), reqtest.Header("Idempotency-Key", key))
		defer func() { _ = resp.Body.Close() }()
		refusal := reqtest.DecodeStatus[apierr.APIError](t, resp, http.StatusConflict)
		if refusal.Code != "IDEMPOTENCY_KEY_IN_FLIGHT" || refusal.Message == "" || resp.Header.Get("Retry-After") != "2" {
			t.Fatalf("refusal = %+v, Retry-After %q, want IDEMPOTENCY_KEY_IN_FLIGHT and 2", refusal, resp.Header.Get("Retry-After"))
		}

		close(h.release)
		want := <-first
		requireRan(t, want)
		door.requireReplay(t, key, want)
		e.requireOneAct(t, key)
	})
}
