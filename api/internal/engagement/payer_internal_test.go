package engagement

import (
	"testing"

	"doula-cloud/api/internal/activity"
)

func TestPayerLabel(t *testing.T) {
	cases := []struct {
		kind       PayerKind
		plan, want string
	}{
		{PayerMedicaidFFS, "medicaid-ny", "New York Medicaid"},
		{PayerMedicaidFFS, "", "Medicaid"},
		{PayerMedicaidManaged, "", "Medicaid Managed Care"},
		{PayerMedicaidManaged, "no-such-plan", "Medicaid Managed Care"},
		{PayerTricare, "", "TRICARE"},
		{PayerCommercial, "", "Commercial insurance"},
		{PayerPrivatePay, "", "Private pay"},
	}
	for _, tc := range cases {
		if got := payerLabel(string(tc.kind), tc.plan); got != tc.want {
			t.Errorf("payerLabel(%q, %q) = %q, want %q", tc.kind, tc.plan, got, tc.want)
		}
	}
}

func TestPayerFacts_NothingFromADiffThatNamesNoPayer(t *testing.T) {
	for _, diff := range []string{`[`, `{}`, `{"after":{"memberId":"AB12345C"}}`} {
		if got := PayerFacts(string(activity.ActionPayerRecorded), []byte(diff)); got != nil {
			t.Errorf("PayerFacts(%s) = %v, want nothing", diff, got)
		}
	}
}

func TestPayerDay(t *testing.T) {
	for day, want := range map[string]string{"2027-02-01": "Feb 1, 2027", "soon": "soon"} {
		if got := payerDay(day); got != want {
			t.Errorf("payerDay(%q) = %q, want %q", day, got, want)
		}
	}
}
