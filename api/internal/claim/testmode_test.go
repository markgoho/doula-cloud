package claim_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/visit"
)

var (
	errNotATestClaim = errors.New("only a claim submission to Stedi goes out")
	errNoTestProof   = errors.New("no claim marked as a test has been accepted, or one was refused since")
)

const (
	currentSubmission = "claims.us.stedi.com/2025-03-07/professional-claim-submissions"
	olderSubmission   = "healthcare.us.stedi.com/2024-04-01/change/medicalnetwork/professionalclaims/v3/submission"
)

// testClaimsOnly lets out nothing but claims. Only Stedi's older endpoint takes
// a mark that a claim is a test, and by its documentation it answers a
// production key's with a 403. So a claim to the other endpoint, which is a
// test by its key alone, goes out only after a marked one was accepted, and
// nothing goes out after a refusal.
type testClaimsOnly struct {
	next              http.RoundTripper
	refused           func(status int, body []byte)
	isTestKey, isDone bool
}

func (o *testClaimsOnly) RoundTrip(r *http.Request) (*http.Response, error) {
	to := r.URL.Host + r.URL.Path
	if r.Method != http.MethodPost || r.URL.Scheme != "https" || (to != currentSubmission && to != olderSubmission) {
		return nil, errNotATestClaim
	}
	if o.isDone || (to == currentSubmission && !o.isTestKey) {
		return nil, errNoTestProof
	}
	if to == olderSubmission {
		sent := map[string]any{}
		if err := json.UnmarshalRead(r.Body, &sent); err != nil {
			return nil, fmt.Errorf("read the claim: %w", err)
		}
		sent["usageIndicator"] = "T"
		marked, err := json.Marshal(sent)
		if err != nil {
			return nil, fmt.Errorf("mark the claim: %w", err)
		}
		r = r.Clone(r.Context())
		r.Body, r.ContentLength = io.NopCloser(bytes.NewReader(marked)), int64(len(marked))
	}
	resp, err := o.next.RoundTrip(r)
	if err != nil {
		o.isDone = true
		return nil, fmt.Errorf("send the claim: %w", err)
	}
	if resp.StatusCode < http.StatusMultipleChoices {
		o.isTestKey = o.isTestKey || to == olderSubmission
		return resp, nil
	}
	o.isDone = true
	body, err := io.ReadAll(resp.Body)
	_ = resp.Body.Close()
	if err != nil {
		return nil, fmt.Errorf("read the refusal: %w", err)
	}
	o.refused(resp.StatusCode, body)
	resp.Body = io.NopCloser(bytes.NewReader(body))
	return resp, nil
}

// fileEach files the claims in order and stops at the first that is refused.
func fileEach(claims []testClaim, file func(testClaim) bool) bool {
	for _, c := range claims {
		if !file(c) {
			return false
		}
	}
	return true
}

// fileTestClaims files the claims one at a time: each is answered before the
// next is sent.
func fileTestClaims(t *testing.T, key string, next http.RoundTripper) bool {
	t.Helper()
	refused := func(status int, body []byte) { t.Logf("Stedi answered %d: %s", status, body) }
	stedi := clearinghouse.NewStedi(key, &http.Client{Timeout: time.Minute, Transport: &testClaimsOnly{next: next, refused: refused}})
	return fileEach(testClaims, func(c testClaim) bool {
		return t.Run(c.name, func(t *testing.T) {
			receipt, err := stedi.SubmitClaim(t.Context(), c.built(t))
			if err != nil {
				t.Fatalf("the claim was not filed: %v (cause: %v)", err, errors.Unwrap(err))
			}
			if !receipt.Accepted || receipt.ClaimID == "" {
				t.Fatalf("Stedi's edits refused the claim: %q", receipt.Problems)
			}
			t.Logf("Stedi accepted claim %s", receipt.ClaimID)
		})
	})
}

type sentClaims struct {
	bodies []string
	status int
	answer string
}

func (s *sentClaims) RoundTrip(r *http.Request) (*http.Response, error) {
	body, err := io.ReadAll(r.Body)
	if err != nil {
		return nil, fmt.Errorf("read: %w", err)
	}
	s.bodies = append(s.bodies, string(body))
	return &http.Response{StatusCode: s.status, Body: io.NopCloser(strings.NewReader(s.answer)), Request: r}, nil
}

type guarded struct {
	t       *testing.T
	stedi   *sentClaims
	client  *http.Client
	refusal string
}

func newGuarded(t *testing.T) *guarded {
	g := &guarded{t: t, stedi: &sentClaims{status: http.StatusOK, answer: `{"message":"why"}`}}
	g.client = &http.Client{Transport: &testClaimsOnly{next: g.stedi, refused: func(_ int, body []byte) { g.refusal = string(body) }}}
	return g
}

func (g *guarded) post(url string) error {
	g.t.Helper()
	req, err := http.NewRequestWithContext(g.t.Context(), http.MethodPost, url, strings.NewReader(`{"a":1}`))
	if err != nil {
		g.t.Fatal(err)
	}
	resp, err := g.client.Do(req)
	if err != nil {
		return fmt.Errorf("post: %w", err)
	}
	_ = resp.Body.Close()
	return nil
}

func TestTestClaimsOnly_AnUnmarkedClaimWaitsForAMarkedOneToBeAccepted(t *testing.T) {
	g := newGuarded(t)
	if err := g.post("https://" + currentSubmission); !errors.Is(err, errNoTestProof) || len(g.stedi.bodies) != 0 {
		t.Fatalf("an unmarked claim went first: %v, %v", err, g.stedi.bodies)
	}
	for _, to := range []string{olderSubmission, currentSubmission} {
		if err := g.post("https://" + to); err != nil {
			t.Fatal(err)
		}
	}
	if len(g.stedi.bodies) != 2 || !strings.Contains(g.stedi.bodies[0], `"usageIndicator":"T"`) || g.stedi.bodies[1] != `{"a":1}` {
		t.Fatalf("sent %v", g.stedi.bodies)
	}
}

func TestTestClaimsOnly_NothingGoesOutAfterARefusal(t *testing.T) {
	for name, accepted := range map[string]int{"the marked claim is refused": 0, "a later claim is refused": 1} {
		t.Run(name, func(t *testing.T) {
			g := newGuarded(t)
			for range accepted {
				if err := g.post("https://" + olderSubmission); err != nil {
					t.Fatal(err)
				}
			}
			g.stedi.status = http.StatusForbidden
			if err := g.post("https://" + olderSubmission); err != nil || g.refusal != `{"message":"why"}` {
				t.Fatalf("refusal = %q, %v, want Stedi's own words", g.refusal, err)
			}
			g.stedi.status = http.StatusOK
			for _, to := range []string{olderSubmission, currentSubmission} {
				if err := g.post("https://" + to); !errors.Is(err, errNoTestProof) {
					t.Errorf("%s: %v", to, err)
				}
			}
			if len(g.stedi.bodies) != accepted+1 {
				t.Errorf("sent %v", g.stedi.bodies)
			}
		})
	}
}

func TestTestClaimsOnly_LetsNothingButAClaimOut(t *testing.T) {
	g := newGuarded(t)
	for _, url := range []string{"https://enrollments.us.stedi.com/2024-09-01/enrollments", "http://" + olderSubmission} {
		if err := g.post(url); !errors.Is(err, errNotATestClaim) || len(g.stedi.bodies) != 0 {
			t.Errorf("%s went out: %v", url, err)
		}
	}
}

func TestTestClaims_AreFiledOneAtATime(t *testing.T) {
	t.Parallel()
	stedi := &sentClaims{status: http.StatusOK, answer: `{"status":"SUCCESS","claimReference":{"correlationId":"1"},"claimId":"1"}`}
	if !fileTestClaims(t, "a-key", stedi) || len(stedi.bodies) != len(testClaims) {
		t.Fatalf("%d of %d claims were filed", len(stedi.bodies), len(testClaims))
	}
}

func TestTestClaims_TheMarkedOneIsFiledFirstAndARefusalStopsTheRest(t *testing.T) {
	t.Parallel()
	for refusedAt := range testClaims {
		filed := 0
		isAllTaken := fileEach(testClaims, func(testClaim) bool {
			filed++
			return filed <= refusedAt
		})
		if isAllTaken || filed != refusedAt+1 {
			t.Errorf("claim %d refused: %d filed", refusedAt+1, filed)
		}
	}
	for i, c := range testClaims {
		if isMarked := c.built(t).DelayReasonCode != ""; isMarked != (i == 0) {
			t.Errorf("claim %d, %s: marked = %v", i+1, c.name, isMarked)
		}
	}
}

// testClaim is one kind of claim filed in Stedi's test mode. What the mode
// needs is put over what the builder made: its mock NPI, subscriber and payer,
// and a recent day of care.
type testClaim struct {
	name, letter string
	daysAgo      int
	build        func(*env)
	is           func(clearinghouse.ClaimSubmission) bool
}

// testClaims has the marked claim first: testClaimsOnly lets no other out until
// Stedi took it.
var testClaims = []testClaim{
	{"a late claim with a delay reason", "D", 100, func(e *env) {
		e.send(e.lateDraft().ClaimID, http.StatusOK, eligibilityDelay())
		e.drain()
	}, func(s clearinghouse.ClaimSubmission) bool { return s.DelayReasonCode == codeEligibility }},
	{"a group's claim", "G", 7, func(e *env) { e.sent() },
		func(s clearinghouse.ClaimSubmission) bool { return s.Lines[0].RenderingNPI != "" }},
	{"a Doula billing alone", "I", 7, func(e *env) { e.asIndividual(); e.sent() },
		func(s clearinghouse.ClaimSubmission) bool {
			return s.BillingProvider.Person != "" && s.Lines[0].RenderingNPI == ""
		}},
	{"a video Visit", "V", 7, func(e *env) { e.sentFrom(visit.PlaceVideoHome) },
		func(s clearinghouse.ClaimSubmission) bool {
			return s.Lines[0].Modifiers[0] == "95" && s.Lines[0].PlaceOfService == "10"
		}},
	{"a phone Visit", "P", 7, func(e *env) { e.sentFrom(visit.PlacePhoneAway) },
		func(s clearinghouse.ClaimSubmission) bool {
			return s.Lines[0].Modifiers[0] == "93" && s.Lines[0].PlaceOfService == "02"
		}},
	{"a correction", "C", 7, func(e *env) { e.correctAndSend(e.partlyPaid()) },
		func(s clearinghouse.ClaimSubmission) bool { return s.Resubmission != nil && !s.Resubmission.Void }},
	{"a void", "W", 7, func(e *env) {
		e.void(e.partlyPaid().ClaimID, http.StatusOK, reasonWithdraw)
		e.drain()
	}, func(s clearinghouse.ClaimSubmission) bool { return s.Resubmission != nil && s.Resubmission.Void }},
}

const mockNPI = "1999999984"

func asMock(c clearinghouse.ClaimSubmission, kind testClaim) clearinghouse.ClaimSubmission {
	c.BillingProvider.NPI = mockNPI
	c.PayerID, c.PayerName, c.MemberID = "STEDI", "Stedi Test Payer", "STEDI_PAID_AETNA12345"
	c.Subscriber = clearinghouse.Person{FirstName: "Jane", LastName: "Doe"}
	c.DateOfBirth = "2004-04-04"
	lines := make([]clearinghouse.ClaimLine, len(c.Lines))
	for i, l := range c.Lines {
		l.ServiceDate = clearinghouse.Date(time.Now().UTC().AddDate(0, 0, -kind.daysAgo).Format(time.DateOnly))
		if l.RenderingNPI != "" {
			l.RenderingNPI = mockNPI
		}
		lines[i] = l
	}
	c.Lines = lines
	c.PatientControlNumber, c.IdempotencyKey = "", ""
	content, err := json.Marshal(c, json.Deterministic(true))
	if err != nil {
		panic(err)
	}
	sum := sha256.Sum256(content)
	c.PatientControlNumber = "T" + time.Now().UTC().Format("060102") + kind.letter + hex.EncodeToString(sum[:4])
	c.IdempotencyKey = "test-mode-" + c.PatientControlNumber
	return c
}

func (e *env) sentFrom(place visit.Place) {
	e.T.Helper()
	e.consent(visitDay)
	id := e.visit(visitDay, 45)
	e.setPlace(id, place)
	v := e.draft(id)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
}

// built keeps the test serial: newEnv would let the next claim start first.
func (c testClaim) built(t *testing.T) clearinghouse.ClaimSubmission {
	t.Helper()
	e := serialEnvAs(t, ownerDoula())
	c.build(e)
	built := e.lastSubmission()
	if !c.is(built) {
		t.Fatalf("the builder made another kind of claim: %+v", built)
	}
	return asMock(built, c)
}

func TestTestClaims_AreOneOfEachKindAndNameNobody(t *testing.T) {
	t.Parallel()
	for _, c := range testClaims {
		t.Run(c.name, func(t *testing.T) {
			t.Parallel()
			got := c.built(t)
			if len(got.PatientControlNumber) > 17 || got.BillingProvider.NPI != mockNPI || got.Subscriber.LastName != "Doe" || got.PayerID != "STEDI" {
				t.Errorf("claim = %+v", got)
			}
		})
	}
}

func TestTestClaims_ASecondRunOnTheSameDayHasTheSameKeys(t *testing.T) {
	t.Parallel()
	for _, c := range testClaims {
		first, second := c.built(t), c.built(t)
		if first.IdempotencyKey != second.IdempotencyKey {
			t.Errorf("%s: %s, then %s", c.name, first.IdempotencyKey, second.IdempotencyKey)
		}
	}
}
