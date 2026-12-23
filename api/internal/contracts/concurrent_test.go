package contracts_test

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/contracts"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/pdftext"
	"doula-cloud/api/internal/practicerate"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	holdContract    = `SELECT 1 FROM contracts WHERE engagement_id = $1 FOR UPDATE`
	holdVoidRequest = `SELECT 1 FROM contract_void_requests WHERE engagement_id = $1 FOR UPDATE`

	firstSigner, firstIP   = "Jordan First", "203.0.113.7"
	secondSigner, secondIP = "Morgan Second", "198.51.100.9"

	changedPriceCents = 99900
	changedPrice      = "$999"
)

type raceAnswer struct {
	status int
	body   []byte
}

func (a raceAnswer) String() string { return fmt.Sprintf("%d %s", a.status, a.body) }

type act func() raceAnswer

func (e *env) act(method, url string, opts ...reqtest.Option) act {
	return func() raceAnswer {
		resp := reqtest.Do(e.T, method, url, opts...)
		defer func() { _ = resp.Body.Close() }()
		return raceAnswer{resp.StatusCode, reqtest.ReadBody(e.T, resp)}
	}
}

// race holds the row hold names, starts each act once the one before it is
// waiting on a lock, and lets them all go. Postgres serves a row's waiters in
// the order they came, so the first act is the one that wins.
func (e *env) race(hold string, acts ...act) []raceAnswer {
	e.T.Helper()
	e.DB.OptOutOfOneConnectionPool("the acts overlap on purpose, each on its own connection")
	// jscpd:ignore-start -- the holding transaction each concurrency test opens over the row its own acts meet on
	held, err := e.DB.Admin.BeginTx(e.T.Context(), nil)
	if err != nil {
		e.T.Fatalf("begin the holding transaction: %v", err)
	}
	defer func() { _ = held.Rollback() }()
	if _, err := held.ExecContext(e.T.Context(), hold, e.Engagement.ID); err != nil {
		e.T.Fatalf("hold the row: %v", err)
	}
	answers := make([]chan raceAnswer, len(acts))
	for i, act := range acts {
		answers[i] = make(chan raceAnswer, 1)
		go func() {
			defer close(answers[i])
			answers[i] <- act()
		}()
		e.awaitLockWaiters(i + 1)
	}
	if err := held.Rollback(); err != nil {
		e.T.Fatalf("let the row go: %v", err)
	}
	got := make([]raceAnswer, len(acts))
	for i := range answers {
		got[i] = <-answers[i]
	}
	return got
	// jscpd:ignore-end
}

// jscpd:ignore-start -- the lock probe each concurrency test keeps beside itself (#4216)
func (e *env) awaitLockWaiters(want int) {
	e.T.Helper()
	waiting := 0
	for deadline := time.Now().Add(time.Minute); time.Now().Before(deadline); time.Sleep(5 * time.Millisecond) {
		if waiting = testdb.Scalar[int](e.T, e.DB.Admin,
			`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`); waiting == want {
			return
		}
	}
	e.T.Fatalf("acts waiting on a lock = %d, want %d", waiting, want)
}

// jscpd:ignore-end

// putRecorder is a store that keeps every document put in it.
type putRecorder struct {
	objectstore.ObjectStore

	mu   sync.Mutex
	puts [][]byte
}

func (s *putRecorder) Put(ctx context.Context, path, contentType string, r io.Reader) error {
	body, err := io.ReadAll(r)
	if err != nil {
		return fmt.Errorf("read the document: %w", err)
	}
	s.mu.Lock()
	s.puts = append(s.puts, body)
	s.mu.Unlock()
	if err := s.ObjectStore.Put(ctx, path, contentType, bytes.NewReader(body)); err != nil {
		return fmt.Errorf("put the document: %w", err)
	}
	return nil
}

// raceEnv is an Owner at the screen, an Admin beside the Owner, and a Client
// who can sign in.
type raceEnv struct {
	*env

	docs  *putRecorder
	admin fixture.StaffRecord
	as    reqtest.Option
}

func newRaceEnv(t *testing.T) *raceEnv {
	t.Helper()
	docs := &putRecorder{ObjectStore: objectstore.NewMemoryStore()}
	e := newEnv(t, signedInAs(fixture.Owner()), withPortalLogin(), withStore(docs),
		alsoMounting(func(g *staffauth.GatedRouter, ir *idempotency.Router) {
			client.Mount(g, ir)
			practicerate.Mount(g, ir)
		}))
	admin := e.Colleague(fixture.Admin())
	return &raceEnv{env: e, docs: docs, admin: admin, as: e.As(admin)}
}

func (e *raceEnv) signs(name, ip string) act {
	return e.act(http.MethodPost, e.portalURL("/sign"), e.AsClient, signing(name, true),
		reqtest.Header("Idempotency-Key", "key of "+name), reqtest.Header("X-Forwarded-For", ip+", 74.125.210.71"))
}

func (e *raceEnv) firstSigns() act { return e.signs(firstSigner, firstIP) }

func (e *raceEnv) sends(as reqtest.Option) act { return e.act(http.MethodPost, e.send(), as) }
func (e *raceEnv) voids(as reqtest.Option) act { return e.act(http.MethodPost, e.voidURL(), as) }
func (e *raceEnv) asksForAVoid() act {
	return e.act(http.MethodPost, e.voidRequestURL(), e.as, reasoned("the plan changed"))
}
func (e *raceEnv) erases() act {
	return e.act(http.MethodPost, e.PracticeURL("/clients/"+e.Engagement.Client.ID+"/erasure"), e.SignedIn)
}
func (e *raceEnv) changesTheRate() act {
	return e.act(http.MethodPut, e.PracticeURL("/rates/birth"), e.SignedIn,
		reqtest.JSON(practicerate.RatePutRequest{AmountCents: changedPriceCents}))
}

func (e *raceEnv) activityRows(action string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE subject_id = $1 AND action = $2`, e.Engagement.ID, action)
}

func (e *raceEnv) requireActivity(action string, want int) {
	e.T.Helper()
	if n := e.activityRows(action); n != want {
		e.T.Errorf("%s Activity entries = %d, want %d", action, n, want)
	}
}

func (e *raceEnv) requireStatus(want string) {
	e.T.Helper()
	if got := e.signRow().status; got != want {
		e.T.Errorf("Contract status = %q, want %q", got, want)
	}
}

func (e *raceEnv) requireNoneQueued() {
	e.T.Helper()
	for _, table := range []string{"contract_notice_outbox", "invoice_notice_outbox", "invoices"} {
		if n := testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM `+table); n != 0 {
			e.T.Errorf("%s rows = %d, want none", table, n)
		}
	}
}

// requireRefused wants a 409, and the answer the same request gets once the race is over.
func requireRefused(t *testing.T, got raceAnswer, again act) {
	t.Helper()
	later := again()
	if got.status != http.StatusConflict || later.status != http.StatusConflict || !bytes.Equal(got.body, later.body) {
		t.Errorf("answer = %s, want 409 and the words a later request gets, %s", got, later)
	}
}

func requireWon(t *testing.T, got raceAnswer, want int) {
	t.Helper()
	if got.status != want {
		t.Errorf("first answer = %s, want %d", got, want)
	}
}

// requireOnlyFirstSignature wants every trace of a signature to be the first
// signer's: the row, the one stored document and the one Activity entry.
func (e *raceEnv) requireOnlyFirstSignature() {
	e.T.Helper()
	row := e.signRow()
	if row.signerFullName.String != firstSigner || row.signerIP.String != firstIP || !row.signerAttestation {
		e.T.Errorf("stored signer = %q from %q, want %q from %q", row.signerFullName.String, row.signerIP.String, firstSigner, firstIP)
	}
	e.requireActivity("contract_signed", 1)
	if n := testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE action = 'contract_signed' AND actor_client_id = $1 AND diff ->> 'contractId' = $2`,
		e.Engagement.Client.ID, row.id); n != 1 {
		e.T.Errorf("contract_signed entries by the Client about this Contract = %d, want 1", n)
	}
	if len(e.docs.puts) != 1 {
		e.T.Errorf("documents stored = %d, want 1", len(e.docs.puts))
	}
	obj, err := e.docs.Get(e.T.Context(), row.signedPDFObjectPath.String)
	if err != nil {
		e.T.Fatalf("read the Signed PDF: %v", err)
	}
	defer func() { _ = obj.Close() }()
	pdf, err := io.ReadAll(obj)
	if err != nil {
		e.T.Fatalf("read the Signed PDF: %v", err)
	}
	text := pdftext.Text(pdf)
	if !strings.Contains(text, "Signed electronically by: "+firstSigner) || strings.Contains(text, secondSigner) {
		e.T.Errorf("Signed PDF = %q, want %q and no one else", text, firstSigner)
	}
	if row.signedAt == nil {
		e.T.Fatal("signed_at is empty")
	}
	zone, err := time.LoadLocation(testdb.Scalar[string](e.T, e.DB.Admin, `SELECT timezone FROM practices WHERE id = $1`, e.Practice.ID))
	if err != nil {
		e.T.Fatalf("load the Practice's zone: %v", err)
	}
	if at := row.signedAt.In(zone).Format("Jan 2, 2006, 3:04pm MST"); !strings.Contains(text, "Signed on: "+at) {
		e.T.Errorf("Signed PDF = %q, want the stored time %q", text, at)
	}
}

// TestSign_TwoAtOnce is #4229: one Contract signed twice at one moment, under
// two names and two Idempotency-Keys.
func TestSign_TwoAtOnce(t *testing.T) {
	e := newRaceEnv(t)
	e.seedContract(statusSent)

	got := e.race(holdContract, e.firstSigns(), e.signs(secondSigner, secondIP))

	requireWon(t, got[0], http.StatusOK)
	requireRefused(t, got[1], e.signs("Someone Later", secondIP))
	e.requireStatus(statusSigned)
	e.requireOnlyFirstSignature()
	e.requireNoneQueued()
}

// signedFirst races a signature with a rival that came just after it, and
// wants both to work.
func signedFirst(t *testing.T, rival func(e *raceEnv) act) *raceEnv {
	t.Helper()
	e := newRaceEnv(t)
	e.seedContract(statusSent)

	got := e.race(holdContract, e.firstSigns(), rival(e))

	requireWon(t, got[0], http.StatusOK)
	if got[1].status != http.StatusOK {
		t.Errorf("second answer = %s, want 200", got[1])
	}
	e.requireOnlyFirstSignature()
	return e
}

// TestSign_AgainstAnErasure proves the two acts that end a Sent Contract, a
// signature and the Client's Erasure, take turns and never deadlock.
func TestSign_AgainstAnErasure(t *testing.T) {
	t.Run("signed first", func(t *testing.T) {
		e := signedFirst(t, (*raceEnv).erases)

		e.requireStatus(statusSigned)
		e.requireActivity("contract_voided_by_erasure", 0)
	})
	t.Run("erased first", func(t *testing.T) {
		e := newRaceEnv(t)
		e.seedContract(statusSent)

		got := e.race(holdContract, e.erases(), e.firstSigns())

		requireWon(t, got[0], http.StatusOK)
		if want := "This Contract is voided, so you cannot sign it."; got[1].status != http.StatusConflict || !strings.Contains(string(got[1].body), want) {
			t.Errorf("signature = %s, want 409 %q", got[1], want)
		}
		e.requireStatus(statusVoided)
		e.requireActivity("contract_signed", 0)
		if len(e.docs.puts) != 0 {
			t.Errorf("documents stored = %d, want none for a Client who was erased", len(e.docs.puts))
		}
	})
}

// TestOpen_AgainstAnErasure is the Client's other write to a Sent Contract.
func TestOpen_AgainstAnErasure(t *testing.T) {
	e := newRaceEnv(t)
	e.seedContract(statusSent)

	got := e.race(holdContract, e.act(http.MethodPost, e.portalURL("/open"), e.AsClient), e.erases())

	requireWon(t, got[0], http.StatusNoContent)
	if got[1].status != http.StatusOK {
		t.Errorf("Erasure = %s, want 200", got[1])
	}
	e.requireStatus(statusVoided)
}

// TestSign_AgainstARateChange proves a signed Contract keeps the price its
// Signed PDF states, whichever act came first.
func TestSign_AgainstARateChange(t *testing.T) {
	for _, tc := range []struct {
		name      string
		rateFirst bool
		wantCents int64
		wantPrice string
	}{
		{"signed first", false, 15000, "$150"},
		{"rate changed first", true, changedPriceCents, changedPrice},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newRaceEnv(t)
			testdb.SeedPracticeRate(t, e.DB, e.Practice.ID, "birth", 15000)
			e.seedContract(statusSent)
			acts := []act{e.firstSigns(), e.changesTheRate()}
			if tc.rateFirst {
				slices.Reverse(acts)
			}

			for _, got := range e.race(holdContract, acts...) {
				if got.status != http.StatusOK {
					t.Errorf("answer = %s, want 200", got)
				}
			}

			e.requireOnlyFirstSignature()
			if cents := testdb.Scalar[int64](t, e.DB.Admin, `SELECT amount_cents FROM contracts WHERE engagement_id = $1`, e.Engagement.ID); cents != tc.wantCents {
				t.Errorf("amount_cents = %d, want %d", cents, tc.wantCents)
			}
			if text := pdftext.Text(e.docs.puts[0]); !strings.Contains(text, tc.wantPrice) {
				t.Errorf("Signed PDF = %q, want the price %s", text, tc.wantPrice)
			}
		})
	}
}

// TestAmount_AgainstARateChange proves an amount set by hand survives a rate
// change that was waiting on it.
func TestAmount_AgainstARateChange(t *testing.T) {
	e := newRaceEnv(t)
	testdb.SeedPracticeRate(t, e.DB, e.Practice.ID, "birth", 15000)
	e.seedDraft()

	for _, got := range e.race(holdContract, e.act(http.MethodPut, e.amountURL(), e.as, amounting(20000)), e.changesTheRate()) {
		if got.status != http.StatusOK {
			t.Errorf("answer = %s, want 200", got)
		}
	}

	if cents := testdb.Scalar[int64](t, e.DB.Admin, `SELECT amount_cents FROM contracts WHERE engagement_id = $1`, e.Engagement.ID); cents != 20000 {
		t.Errorf("amount_cents = %d, want the 20000 set by hand", cents)
	}
	e.requireActivity("contract_amount_repriced", 0)
}

// TestSign_AgainstAVoid proves a void waits for the signature it depends on,
// and that neither act undoes the other's record.
func TestSign_AgainstAVoid(t *testing.T) {
	t.Run("signed first", func(t *testing.T) {
		e := signedFirst(t, func(e *raceEnv) act { return e.voids(e.SignedIn) })

		e.requireStatus(statusVoided)
	})
	t.Run("voided first", func(t *testing.T) {
		e := newRaceEnv(t)
		e.seedContract(statusSent)

		got := e.race(holdContract, e.voids(e.SignedIn), e.firstSigns())

		if want := "This Contract has been sent and is not signed yet, so you cannot void it."; got[0].status != http.StatusConflict || !strings.Contains(string(got[0].body), want) {
			t.Errorf("void = %s, want 409 %q", got[0], want)
		}
		if got[1].status != http.StatusOK {
			t.Errorf("signature = %s, want 200", got[1])
		}
		e.requireStatus(statusSigned)
		e.requireOnlyFirstSignature()
	})
}

// TestSend_AgainstEveryRival proves a Contract is sent once, as it stood, and
// that whatever meets it a moment later is told it is sent.
func TestSend_AgainstEveryRival(t *testing.T) {
	const emptiedValues = `{"values":{"client_name":""}}`
	for _, tc := range []struct {
		name  string
		rival func(e *raceEnv) act
	}{
		{"another send", func(e *raceEnv) act { return e.sends(e.as) }},
		{"an edit", func(e *raceEnv) act {
			return e.act(http.MethodPut, e.contractURL(""), e.as, reqtest.RawJSON([]byte(emptiedValues)))
		}},
		{"a new amount", func(e *raceEnv) act { return e.act(http.MethodPut, e.amountURL(), e.as, amounting(changedPriceCents)) }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newRaceEnv(t)
			e.seedFilledDraft()
			testdb.SeedPushSubscription(t, e.DB, "client", e.Engagement.Client.ID, "https://push.example/client")

			got := e.race(holdContract, e.sends(e.SignedIn), tc.rival(e))

			requireWon(t, got[0], http.StatusOK)
			requireRefused(t, got[1], tc.rival(e))
			e.requireStatus(statusSent)
			e.requireActivity("contract_sent", 1)
			e.requireActivity("contract_edited", 0)
			e.requireActivity("contract_amount_overridden", 0)
			if n := testdb.Scalar[int](t, e.DB.Admin,
				`SELECT count(*) FROM contracts WHERE engagement_id = $1 AND sent_by = $2 AND amount_cents = 15000 AND merge_field_values ->> 'client_name' = $3`,
				e.Engagement.ID, e.Staff.ID, jamieName); n != 1 {
				t.Error("the Contract is not the one the first person sent")
			}
			if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM contract_notice_outbox WHERE triggered_by_staff_id = $1`, e.Staff.ID); n != 1 {
				t.Errorf("mails queued = %d, want 1", n)
			}
			if n := len(e.pusher.Calls()); n != 1 {
				t.Errorf("pushes = %d, want 1", n)
			}
		})
	}
}

// TestSend_AfterAnEditThatEmptiesIt proves a send that waited on an edit
// checks what the edit left, not what it read before.
func TestSend_AfterAnEditThatEmptiesIt(t *testing.T) {
	e := newRaceEnv(t)
	e.seedFilledDraft()

	got := e.race(holdContract, e.act(http.MethodPut, e.contractURL(""), e.as, reqtest.RawJSON([]byte(`{"values":{}}`))), e.sends(e.SignedIn))

	requireWon(t, got[0], http.StatusOK)
	requireRefused(t, got[1], e.sends(e.SignedIn))
	e.requireNothingSent()
}

// TestSend_AgainstAnErasure proves neither order leaves a Contract out for a
// Client who is gone.
func TestSend_AgainstAnErasure(t *testing.T) {
	for _, erasedFirst := range []bool{false, true} {
		t.Run(fmt.Sprintf("erased first %t", erasedFirst), func(t *testing.T) {
			e := newRaceEnv(t)
			e.seedFilledDraft()
			acts := []act{e.sends(e.as), e.erases()}
			wantSend, wantEntries := http.StatusOK, 1
			if erasedFirst {
				slices.Reverse(acts)
				wantSend, wantEntries = http.StatusConflict, 0
			}

			got := e.race(holdContract, acts...)

			if erasedFirst {
				slices.Reverse(got)
			}
			if got[0].status != wantSend || got[1].status != http.StatusOK {
				t.Errorf("send = %s, Erasure = %s, want %d and 200", got[0], got[1], wantSend)
			}
			e.requireStatus(statusVoided)
			e.requireActivity("contract_sent", wantEntries)
			e.requireActivity("contract_voided_by_erasure", 1)
		})
	}
}

// TestVoid_AgainstEveryRival proves a Contract is voided once, by one person.
func TestVoid_AgainstEveryRival(t *testing.T) {
	for _, tc := range []struct {
		name  string
		rival func(e *raceEnv) act
	}{
		{"another void", func(e *raceEnv) act { return e.voids(e.as) }},
		{"a void request", (*raceEnv).asksForAVoid},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newRaceEnv(t)
			_, _ = seedSignedContract(t, e.DB, e.Engagement.ID)

			got := e.race(holdContract, e.voids(e.SignedIn), tc.rival(e))

			requireWon(t, got[0], http.StatusOK)
			requireRefused(t, got[1], tc.rival(e))
			e.requireStatus(statusVoided)
			e.requireActivity("contract_voided", 1)
			e.requireActivity("contract_void_requested", 0)
			if by := testdb.Scalar[string](t, e.DB.Admin, `SELECT voided_by FROM contracts WHERE engagement_id = $1`, e.Engagement.ID); by != e.Staff.ID {
				t.Errorf("voided_by = %s, want the first person, %s", by, e.Staff.ID)
			}
			if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM contract_void_requests WHERE status = 'open'`); n != 0 {
				t.Errorf("open void requests on a voided Contract = %d, want none", n)
			}
		})
	}
}

// TestVoid_ClosesARequestMadeAMomentBefore proves a request that got in first
// is answered by the void that follows it.
func TestVoid_ClosesARequestMadeAMomentBefore(t *testing.T) {
	e := newRaceEnv(t)
	_, _ = seedSignedContract(t, e.DB, e.Engagement.ID)

	got := e.race(holdContract, e.asksForAVoid(), e.voids(e.SignedIn))

	requireWon(t, got[0], http.StatusCreated)
	if got[1].status != http.StatusOK {
		t.Errorf("void = %s, want 200", got[1])
	}
	if status := testdb.Scalar[string](t, e.DB.Admin, `SELECT status::text FROM contract_void_requests`); status != statusVoided {
		t.Errorf("void request = %q, want %q", status, statusVoided)
	}
}

// TestVoidRequest_AnsweredTwiceAtOnce proves a request gets one answer, and
// its asker one notice.
func TestVoidRequest_AnsweredTwiceAtOnce(t *testing.T) {
	declining := func(as func(e *raceEnv) reqtest.Option) func(e *raceEnv, id string) act {
		return func(e *raceEnv, id string) act {
			return e.act(http.MethodPost, e.declineURL(id), as(e), reasoned("the Contract stands"))
		}
	}
	byOwner := func(e *raceEnv) reqtest.Option { return e.SignedIn }
	byAdmin := func(e *raceEnv) reqtest.Option { return e.as }
	granting := func(e *raceEnv, _ string) act { return e.voids(e.SignedIn) }
	for _, tc := range []struct {
		name          string
		first, second func(e *raceEnv, id string) act
		wantSecond    int
		wantContract  string
		wantRequest   string
	}{
		{"granted, then declined", granting, declining(byAdmin), http.StatusNotFound, statusVoided, statusVoided},
		{"declined, then the Contract is voided", declining(byAdmin), granting, http.StatusOK, statusVoided, string(contracts.VoidRequestDeclined)},
		{"declined twice", declining(byOwner), declining(byAdmin), http.StatusNotFound, statusSigned, string(contracts.VoidRequestDeclined)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newRaceEnv(t)
			_, _ = seedSignedContract(t, e.DB, e.Engagement.ID)
			id := e.seedVoidRequestBy(e.Colleague(fixture.Doula()), "the plan changed")

			got := e.race(holdVoidRequest, tc.first(e, id), tc.second(e, id))

			requireWon(t, got[0], http.StatusOK)
			if got[1].status != tc.wantSecond {
				t.Errorf("second answer = %s, want %d", got[1], tc.wantSecond)
			}
			e.requireStatus(tc.wantContract)
			if status := testdb.Scalar[string](t, e.DB.Admin, `SELECT status::text FROM contract_void_requests WHERE id = $1`, id); status != tc.wantRequest {
				t.Errorf("void request = %q, want %q", status, tc.wantRequest)
			}
			if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM staff_notice_outbox WHERE subject_id = $1`, id); n != 1 {
				t.Errorf("answers sent to the person who asked = %d, want 1", n)
			}
		})
	}
}
