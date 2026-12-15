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
	f := payerrates.File{Payers: []payerrates.Payer{ohio}}
	active := &Enrollment{PayerID: ohio.ID, Status: StatusActive, EffectiveFrom: "2027-01-02", RevalidationDue: "2027-12-31"}

	if got := evaluate(f, ohio, facts{enrollment: active}, "2027-03-10"); !got.Ready || got.Reasons == nil {
		t.Fatalf("got %+v, want ready with an empty list of reasons", got)
	}
	if got := evaluate(f, ohio, facts{}, "2027-03-10"); got.Ready || len(got.Reasons) != 1 || got.Reasons[0].Code != ReasonNotEnrolled {
		t.Fatalf("got %+v, want only not enrolled", got)
	}
}

func TestNormalize_AProgramThatAsksForNoGroupRefusesOne(t *testing.T) {
	req := PutRequest{Status: StatusApplied, GroupNPI: "1234567893"}

	if details := req.normalize(false); details[fieldGroupNPI] == "" {
		t.Fatalf("details = %v, want a refusal under the group", details)
	}
}

func TestNormalize_AcceptsADigitGroupedNPI(t *testing.T) {
	req := PutRequest{Status: StatusApplied, GroupNPI: "1234-567 893"}

	if details := req.normalize(true); details != nil || req.GroupNPI != "1234567893" {
		t.Fatalf("details = %v, group = %q, want accepted and stripped", details, req.GroupNPI)
	}
}

func TestDueOn_IsOneYearOnAndEmptyForNoDate(t *testing.T) {
	if got := DueOn("2027-01-15"); got != "2028-01-15" {
		t.Fatalf("DueOn = %q", got)
	}
	if got := DueOn("nonsense"); got != "" {
		t.Fatalf("DueOn of nonsense = %q, want empty", got)
	}
	if got := friendly("nonsense"); got != "nonsense" {
		t.Fatalf("friendly of nonsense = %q", got)
	}
}
