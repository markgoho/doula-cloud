package claim_test

import (
	"fmt"
	"net/http"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	zipRochester  = "14604"
	zipBrooklyn   = "11201"
	regionCity    = "nyc"
	rateCity      = 9375
	rateElsewhere = 8437
)

func (e *env) setZIP(zip string) {
	e.T.Helper()
	e.Exec(`UPDATE clients SET address_postal_code = NULLIF($1, '') WHERE id = $2`, zip, e.Engagement.Client.ID)
}

func (e *env) listed() claim.Summary {
	e.T.Helper()
	return reqtest.Expect[claim.ListResponse](e.T, http.MethodGet, e.base(), http.StatusOK, e.SignedIn).Items[0]
}

func (e *env) wantPriced(l claim.Line, region, zip string, rate int) {
	e.T.Helper()
	if l.Region != region || l.RegionPlace == nil || *l.RegionPlace != zip || l.RateCents == nil || *l.RateCents != rate ||
		l.ExpectedCents == nil || *l.ExpectedCents != rate*l.Units || l.RateEffectiveFrom == nil {
		e.T.Fatalf("line = %+v, want %s for %s at %d for each of %d units", l, region, zip, rate, l.Units)
	}
	if l.ChargeCents == nil || *l.ChargeCents != visitCharge*l.Units {
		e.T.Fatalf("charge = %v, want the Practice's own whatever the region", l.ChargeCents)
	}
}

func (e *env) wantStored(versionID, region, zip string, expected int) {
	e.T.Helper()
	got := testdb.Scalar[string](e.T, e.DB.Admin,
		`SELECT concat_ws(' ', region, region_place, rate_cents, expected_cents, rate_effective_from) FROM claim_lines WHERE version_id = $1`, versionID)
	if want := fmt.Sprintf("%s %s %d %d 2024-03-01", region, zip, expected, expected); got != want {
		e.T.Fatalf("stored = %q, want %q", got, want)
	}
}

func TestDraft_ABlankInTheBillingDetailsOrTheClientsAddressHoldsTheClaim(t *testing.T) {
	for name, tc := range map[string]struct{ blank, code, text string }{
		"the billing details": {`UPDATE practices SET billing_name = NULL, billing_address_line1 = NULL, billing_ein = NULL, billing_phone = NULL WHERE id = $1`,
			claim.CodeBillingDetailsMissing, "Billing details needed: billing name, EIN, billing address, phone number. An Owner or Admin adds them in Settings, Billing details"},
		"a five-digit billing ZIP": {`UPDATE practices SET billing_address_postal_code = '11201' WHERE id = $1`,
			claim.CodeBillingDetailsMissing, "Billing details needed: nine-digit ZIP code. An Owner or Admin adds them in Settings, Billing details"},
		"the Client's address": {`UPDATE clients SET address_line1 = NULL, address_locality = ' ', address_region = NULL WHERE practice_id = $1`,
			claim.CodeClientAddressMissing, "Client address needed: street, city, state"},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t)
			e.Exec(tc.blank, e.Practice.ID)
			v := e.readyDraft()
			e.wantCodes(v, tc.code)
			if v.Problems[0].Text != tc.text {
				t.Errorf("text = %q", v.Problems[0].Text)
			}
			e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})
		})
	}
}

func TestDraft_AZIPAddedAfterItPricesTheLineAndIsWhatTheSendFreezes(t *testing.T) {
	e := newEnv(t)
	e.setZIP("")
	v := e.readyDraft()
	e.wantCodes(v, claim.CodeClientZIPMissing)
	if e.listed().ExpectedCents != nil {
		t.Fatal("the list shows an amount for a line with no region")
	}

	e.setZIP(zipBrooklyn)

	got := e.read(v.ClaimID)
	e.wantCodes(got)
	e.wantPriced(got.Lines[0], regionCity, zipBrooklyn, rateCity)
	if s := e.listed(); s.ExpectedCents == nil || *s.ExpectedCents != rateCity || got.ClaimStatus.ExpectedCents != rateCity {
		t.Fatalf("list = %v, status = %d, want both at the new rate", s.ExpectedCents, got.ClaimStatus.ExpectedCents)
	}

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.wantStored(v.VersionID, regionCity, zipBrooklyn, rateCity)
}

func TestDraft_AZIPCorrectedToAnotherRegionChangesTheRateUntilItIsSent(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.setZIP(zipBrooklyn)
	e.wantPriced(e.read(v.ClaimID).Lines[0], regionCity, zipBrooklyn, rateCity)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})

	e.setZIP(zipRochester)

	got := e.read(v.ClaimID)
	e.wantPriced(got.Lines[0], regionCity, zipBrooklyn, rateCity)
	if s := e.listed(); got.ClaimStatus.ExpectedCents != rateCity || s.ExpectedCents == nil || *s.ExpectedCents != rateCity {
		t.Fatal("a sent Claim's expected amount moved with the Client's ZIP")
	}
	e.wantStored(v.VersionID, regionCity, zipBrooklyn, rateCity)
}

func TestDraft_AZIPTakenAwayAsksForItAgain(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()

	e.setZIP("")

	got := e.read(v.ClaimID)
	e.wantCodes(got, claim.CodeClientZIPMissing)
	if l := got.Lines[0]; l.Region != "" || l.RegionPlace != nil || l.RateCents != nil || l.ExpectedCents != nil || l.RateEffectiveFrom != nil {
		t.Fatalf("line = %+v, want no price", l)
	}
}

func TestDraft_AReturnedClaimAndACorrectionFollowTheZIPAndTheSentVersionDoesNot(t *testing.T) {
	t.Run("a Claim returned to fix", func(t *testing.T) {
		e := newEnv(t)
		sent := e.sent()
		e.acknowledge(sent.PatientControlNumber, rejected("Invalid address"))
		e.act(sent.ClaimID, "refile", http.StatusOK)

		e.setZIP(zipBrooklyn)

		again := e.read(sent.ClaimID)
		e.wantPriced(again.Lines[0], regionCity, zipBrooklyn, rateCity)
		e.send(sent.ClaimID, http.StatusOK, claim.SendRequest{})
		e.wantStored(again.VersionID, regionCity, zipBrooklyn, rateCity)
		e.wantStored(sent.VersionID, restOfState, zipRochester, rateElsewhere)
	})
	t.Run("a correction of two units", func(t *testing.T) {
		e := newEnv(t)
		paid := e.partlyPaid()
		draft := e.correct(paid.ClaimID)
		two := 2
		e.editLine(paid.ClaimID, draft.Lines[0].LineID, http.StatusOK, claim.LineEdit{Units: &two})

		e.setZIP(zipBrooklyn)

		e.wantPriced(e.read(paid.ClaimID).Lines[0], regionCity, zipBrooklyn, rateCity)
		e.wantStored(paid.VersionID, restOfState, zipRochester, rateElsewhere)
	})
}

func TestDraft_AWithdrawalKeepsTheRateItWasFiledAt(t *testing.T) {
	e := newEnv(t)
	v := e.refusedWithdrawal()
	e.act(v.ClaimID, "refile", http.StatusOK)

	e.setZIP(zipBrooklyn)

	e.wantPriced(e.read(v.ClaimID).Lines[0], restOfState, zipRochester, rateElsewhere)
}

func TestDraft_AnErasedClientsDraftKeepsTheRegionItHad(t *testing.T) {
	e := newEnv(t, fixture.AlsoMounting(fixture.Routes(client.Mount)))
	v := e.readyDraft()

	e.eraseClient()

	got := e.read(v.ClaimID)
	e.wantPriced(got.Lines[0], restOfState, zipRochester, rateElsewhere)
	for _, code := range codes(got) {
		if code == claim.CodeClientZIPMissing {
			t.Fatal("asks for the ZIP of a Client whose record can no longer be changed")
		}
	}
}

func TestDraft_AMemberIDRecordedAgainAfterItIsTheOneSent(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.Exec(`UPDATE payer_periods SET effective_to = '2027-03-04' WHERE engagement_id = $1`, e.Engagement.ID)
	e.payer("medicaid_ffs", "medicaid-ny", "2027-03-05", true)
	e.Exec(`UPDATE payer_periods SET member_id = 'ZZ99999Z' WHERE engagement_id = $1 AND effective_from = '2027-03-05'`, e.Engagement.ID)
	e.wantCodes(e.read(v.ClaimID))

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()

	if got := e.lastSubmission().MemberID; got != "ZZ99999Z" {
		t.Fatalf("member ID = %s, want the one that covers the date of service", got)
	}
}
