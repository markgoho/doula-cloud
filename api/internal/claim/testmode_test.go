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
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/visit"
)

var errNotATestClaim = errors.New("only a claim submission to Stedi goes out, and only as a test")

// stediSubmissions are the two endpoints the adapter files a claim at.
var stediSubmissions = map[string]bool{
	"claims.us.stedi.com/2025-03-07/professional-claim-submissions":                             true,
	"healthcare.us.stedi.com/2024-04-01/change/medicalnetwork/professionalclaims/v3/submission": true,
}

// testClaimsOnly marks each claim as a test, which Stedi refuses from a
// production key with a 403, and lets nothing else out.
type testClaimsOnly struct{ next http.RoundTripper }

func (o testClaimsOnly) RoundTrip(r *http.Request) (*http.Response, error) {
	if r.Method != http.MethodPost || r.URL.Scheme != "https" || !stediSubmissions[r.URL.Host+r.URL.Path] {
		return nil, errNotATestClaim
	}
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
	resp, err := o.next.RoundTrip(r)
	if err != nil {
		return nil, fmt.Errorf("send the claim: %w", err)
	}
	return resp, nil
}

type sentClaims struct{ bodies []string }

func (s *sentClaims) RoundTrip(r *http.Request) (*http.Response, error) {
	body, err := io.ReadAll(r.Body)
	if err != nil {
		return nil, fmt.Errorf("read: %w", err)
	}
	s.bodies = append(s.bodies, string(body))
	return &http.Response{StatusCode: http.StatusOK, Body: http.NoBody, Request: r}, nil
}

func TestTestClaimsOnly_MarksEachClaimAndLetsNothingElseOut(t *testing.T) {
	out := &sentClaims{}
	client := &http.Client{Transport: testClaimsOnly{out}}
	for url := range stediSubmissions {
		req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, "https://"+url, strings.NewReader(`{"usageIndicator":"P"}`))
		if err != nil {
			t.Fatal(err)
		}
		resp, err := client.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		reqtest.RequireStatus(t, resp, http.StatusOK)
		_ = resp.Body.Close()
	}
	if len(out.bodies) != 2 || out.bodies[0] != `{"usageIndicator":"T"}` || out.bodies[1] != out.bodies[0] {
		t.Fatalf("sent %v", out.bodies)
	}

	for _, url := range []string{"https://enrollments.us.stedi.com/2024-09-01/enrollments", "http://claims.us.stedi.com/2025-03-07/professional-claim-submissions"} {
		req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, url, strings.NewReader(`{}`))
		if err != nil {
			t.Fatal(err)
		}
		if resp, err := client.Do(req); !errors.Is(err, errNotATestClaim) {
			if err == nil {
				_ = resp.Body.Close()
			}
			t.Errorf("%s went out: %v", url, err)
		}
	}
	if len(out.bodies) != 2 {
		t.Errorf("sent %v", out.bodies)
	}
}

// testClaim is one kind of claim filed in Stedi's test mode. What the mode
// needs is put over what the builder made: its mock NPI and subscriber, and a
// recent day of care.
type testClaim struct {
	name, letter string
	daysAgo      int
	build        func(*env)
	is           func(clearinghouse.ClaimSubmission) bool
}

var testClaims = []testClaim{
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
	{"a late claim with a delay reason", "D", 100, func(e *env) {
		e.send(e.lateDraft().ClaimID, http.StatusOK, eligibilityDelay())
		e.drain()
	}, func(s clearinghouse.ClaimSubmission) bool { return s.DelayReasonCode == codeEligibility }},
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
	id := e.visit(visitDay, 45)
	e.setPlace(id, place)
	v := e.draft(id)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
}

func (c testClaim) built(t *testing.T) clearinghouse.ClaimSubmission {
	t.Helper()
	e := newEnv(t)
	c.build(e)
	built := e.lastSubmission()
	if !c.is(built) {
		t.Fatalf("the builder made another kind of claim: %+v", built)
	}
	return asMock(built, c)
}

func TestTestClaims_AreOneOfEachKindAndNameNobody(t *testing.T) {
	for _, c := range testClaims {
		t.Run(c.name, func(t *testing.T) {
			got := c.built(t)
			if len(got.PatientControlNumber) > 17 || got.BillingProvider.NPI != mockNPI || got.Subscriber.LastName != "Doe" {
				t.Errorf("claim = %+v", got)
			}
		})
	}
}

func TestTestClaims_ASecondRunOnTheSameDayHasTheSameKeys(t *testing.T) {
	for _, c := range testClaims {
		first, second := c.built(t), c.built(t)
		if first.IdempotencyKey != second.IdempotencyKey {
			t.Errorf("%s: %s, then %s", c.name, first.IdempotencyKey, second.IdempotencyKey)
		}
	}
}
