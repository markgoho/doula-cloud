//go:build stedismoke

package clearinghouse

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

// Run with a Stedi TEST key in the environment only:
//
//	STEDI_API_KEY="$(gcloud secrets versions access 1 --secret=doula-cloud-stedi-api-key --project=doula-cloud)" \
//	  go test -tags stedismoke -run TestStediSmoke -v ./internal/clearinghouse/
//
// Every value is synthetic: Stedi's documented eligibility mock requests, and
// a made-up claim.

const mockDOB = "2004-04-04"

var mockMember = Person{FirstName: "Jane", LastName: "Doe"}

type loggingTransport struct {
	t    *testing.T
	next http.RoundTripper
}

func (l loggingTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	if r.GetBody != nil {
		sent, err := r.GetBody()
		if err != nil {
			return nil, fmt.Errorf("read request: %w", err)
		}
		body, _ := io.ReadAll(sent)
		l.t.Logf("SENT %s %s: %s", r.Method, r.URL.Path, body)
	}
	resp, err := l.next.RoundTrip(r)
	if err != nil {
		return nil, fmt.Errorf("round trip: %w", err)
	}
	body, _ := io.ReadAll(resp.Body)
	_ = resp.Body.Close()
	shown := string(body)
	if len(shown) > 2500 {
		shown = shown[:2500] + "...(truncated)"
	}
	l.t.Logf("HTTP %s %s -> %d: %s", r.Method, r.URL.Path, resp.StatusCode, shown)
	resp.Body = io.NopCloser(strings.NewReader(string(body)))
	return resp, nil
}

func smokeClient(t *testing.T) *Stedi {
	key := os.Getenv("STEDI_API_KEY")
	if key == "" {
		t.Skip("STEDI_API_KEY is not set")
	}
	return NewStedi(key, &http.Client{Timeout: stediTimeout, Transport: loggingTransport{t, &http.Transport{}}})
}

func smokeEligibility(t *testing.T, day Date) EligibilityResult {
	t.Helper()
	res, err := smokeClient(t).CheckEligibility(context.Background(), EligibilityRequest{
		PayerID: "60054", ProviderNPI: "1999999984", MemberID: "AETNA12345",
		Name: mockMember, DateOfBirth: mockDOB, ServiceTypeCode: "30",
		DateOfService: day,
	})
	t.Logf("err=%v plans=%+v rejections=%+v name=%+v dob=%s", err, res.Plans, res.Rejections, res.Name, res.DateOfBirth)
	if err != nil {
		t.Fatal(err)
	}
	return res
}

func TestStediSmokeEligibility(t *testing.T) {
	res := smokeEligibility(t, "")
	if len(res.Plans) == 0 || !res.Plans[0].Active {
		t.Errorf("want an active plan, got %+v", res.Plans)
	}
}

func TestStediSmokeEligibilityForAPastDate(t *testing.T) {
	smokeEligibility(t, Date(time.Now().UTC().AddDate(0, -1, 0).Format(time.DateOnly)))
}

func smokeClaim(t *testing.T, change func(*ClaimSubmission)) SubmissionReceipt {
	t.Helper()
	s := smokeClient(t)
	now := time.Now().UTC()
	pcn := "SMK" + now.Format("0102150405")
	claim := ClaimSubmission{
		PatientControlNumber: pcn, IdempotencyKey: "smoke-" + pcn,
		PayerID: "STEDI", PayerName: "Stedi Test Payer",
		BillingProvider: Provider{Name: "Smoke Test Doula LLC", NPI: "1999999984", TaxID: "12-3456789", Contact: Contact{Phone: "5855550123"}},
		InsuranceType:   InsuranceMedicaid,
		Taxonomy:        "374J00000X",
		BillingAddress:  Address{Line1: "123 Main St", City: "Rochester", State: "NY", PostalCode: "146040001"},
		MemberID:        "STEDI_PAID_AETNA12345", Subscriber: mockMember,
		DateOfBirth: mockDOB, Gender: "F",
		SubscriberAddress: Address{Line1: "456 Oak Ave", City: "Rochester", State: "NY", PostalCode: "14607"},
		Diagnoses:         []string{"Z34.00"},
		Lines: []ClaimLine{{
			ControlNumber: "1", ProcedureCode: "99199", Units: 1, ChargeCents: 15000,
			ServiceDate: Date(now.AddDate(0, 0, -7).Format("2006-01-02")), PlaceOfService: "12",
			RenderingNPI: "1999999984", RenderingName: "Smoke Doula", Diagnoses: []string{"Z34.00"},
		}},
		TotalChargeCents: 15000,
	}
	change(&claim)
	rec, err := s.SubmitClaim(context.Background(), claim)
	t.Logf("err=%v receipt=%+v pcn=%s", err, rec, pcn)
	if err != nil {
		t.Fatal(err)
	}
	return rec
}

func TestStediSmokeSubmitClaim(t *testing.T) {
	smokeClaim(t, func(*ClaimSubmission) {})
}

func TestStediSmokeSubmitClaimWithADelayReason(t *testing.T) {
	if rec := smokeClaim(t, func(c *ClaimSubmission) {
		c.DelayReasonCode, c.PatientControlNumber = "8", c.PatientControlNumber+"D"
		c.IdempotencyKey = "smoke-" + c.PatientControlNumber
	}); !rec.Accepted {
		t.Errorf("receipt = %+v, want it accepted", rec)
	}
}

func TestStediSmokeADelayedClaimStediRefuses(t *testing.T) {
	if rec := smokeClaim(t, func(c *ClaimSubmission) {
		c.DelayReasonCode, c.PatientControlNumber = "8", c.PatientControlNumber+"R"
		c.IdempotencyKey, c.BillingProvider.NPI = "smoke-"+c.PatientControlNumber, "1999999985"
	}); rec.Accepted {
		t.Errorf("receipt = %+v, want it refused", rec)
	}
}

func TestStediSmokeClaimStatus(t *testing.T) {
	s := smokeClient(t)
	res, err := s.CheckClaimStatus(context.Background(), ClaimStatusRequest{
		PayerID: "60054", ProviderNPI: "1999999984", ProviderOrg: "Smoke Test Doula LLC",
		MemberID: "AETNA12345", Name: mockMember,
		DateOfBirth: mockDOB, Gender: "F", From: "2026-12-01", Through: "2026-12-14",
	})
	t.Logf("err=%v claims=%+v", err, res.Claims)
	if err != nil {
		t.Fatal(err)
	}
}
