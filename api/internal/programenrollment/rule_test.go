package programenrollment

import (
	"testing"

	"doula-cloud/api/internal/payerrates"
)

// No state but New York has claims facts in the rates file yet, so the
// branches for a program with no group or statement rule are exercised on a
// payer built here.
var ohio = payerrates.Payer{ID: "medicaid-oh", Kind: payerrates.KindMedicaid, Jurisdiction: "OH"}

func TestEvaluate_AProgramWithNoNewYorkRulesNeedsOnlyTheEnrollment(t *testing.T) {
	group := Biller{BillsAs: BillsAsGroup, NPI: "1234567893"}
	active := &Enrollment{PayerID: ohio.ID, Status: StatusActive, EffectiveFrom: "2027-01-02", RevalidationDue: "2027-12-31"}

	if got := evaluate(ohio, facts{enrollment: active, biller: group, doulaNPI: "1245319599"}, "2027-03-10", "2027-03-10"); !got.Ready || got.Reasons == nil {
		t.Fatalf("got %+v, want ready with an empty list of reasons", got)
	}
	if got := evaluate(ohio, facts{biller: group, doulaNPI: "1245319599"}, "2027-03-10", "2027-03-10"); got.Ready || len(got.Reasons) != 1 || got.Reasons[0].Code != ReasonNotEnrolled {
		t.Fatalf("got %+v, want only not enrolled", got)
	}
	individual := Biller{BillsAs: BillsAsIndividual, NPI: "1234567893", Name: "Maya Chen"}
	if got := evaluate(ohio, facts{enrollment: active, biller: individual, doulaNPI: "1245319599"}, "2027-03-10", "2027-03-10"); !got.Ready {
		t.Fatalf("got %+v, want ready: only a payer with the rule holds an individual to that doula's own Visits", got)
	}
}

func TestNormalize_AProgramThatAsksForNoGroupRefusesOne(t *testing.T) {
	req := PutRequest{Status: StatusApplied, GroupNPI: "1234567893"}

	if details := req.normalize(false, BillsAsGroup); details[fieldGroupNPI] == "" {
		t.Fatalf("details = %v, want a refusal under the group", details)
	}
}

func TestNormalize_AcceptsADigitGroupedNPI(t *testing.T) {
	req := PutRequest{Status: StatusApplied, GroupNPI: "1234-567 893"}

	if details := req.normalize(true, BillsAsGroup); details != nil || req.GroupNPI != "1234567893" {
		t.Fatalf("details = %v, group = %q, want accepted and stripped", details, req.GroupNPI)
	}
}

func TestDueOn_IsTheDayBeforeTheAnniversaryAndEmptyForNoDate(t *testing.T) {
	if got := DueOn("2027-01-15"); got != "2028-01-14" {
		t.Fatalf("DueOn = %q", got)
	}
	if got := DueOn("2028-02-29"); got != "2029-02-27" {
		t.Fatalf("DueOn of a leap day = %q, want February 27", got)
	}
	if got := expiresOn("2028-02-29"); got != "2029-02-28" {
		t.Fatalf("expiresOn of a leap day = %q, want February 28", got)
	}
	if got := DueOn("nonsense"); got != "" {
		t.Fatalf("DueOn of nonsense = %q, want empty", got)
	}
	if got := friendly("nonsense"); got != "nonsense" {
		t.Fatalf("friendly of nonsense = %q", got)
	}
}

func TestStatementAsked_IsThePayersOwnWordsAndNothingWhereNoneAsks(t *testing.T) {
	if got := statementAsked(payerrates.Must()); got == nil || got.Name != "New York Certification Statement" || got.Asks == "" {
		t.Errorf("asked = %+v, want New York's statement", got)
	}
	if got := statementAsked(payerrates.File{Payers: []payerrates.Payer{{Clearinghouse: &payerrates.Clearinghouse{}}}}); got != nil {
		t.Errorf("asked = %+v, want none", got)
	}
}
