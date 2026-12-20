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

func TestPayerDetail(t *testing.T) {
	cases := []struct{ name, action, diff, want string }{
		{"recorded", string(activity.ActionPayerRecorded), `{"after":{"kind":"tricare","effectiveFrom":"2027-01-05"}}`, "Payer recorded: TRICARE, from Jan 5, 2027"},
		{"changed", string(activity.ActionPayerChanged), `{"after":{"kind":"tricare","effectiveFrom":"2027-01-05"}}`, "Payer changed to TRICARE, from Jan 5, 2027"},
		{"ended", string(activity.ActionPayerEnded), `{"after":{"kind":"tricare","effectiveTo":"2027-02-01"}}`, "Payer ended: TRICARE, last day Feb 1, 2027"},
		{"a day that is not one reads as it was written", string(activity.ActionPayerEnded), `{"after":{"kind":"tricare","effectiveTo":"soon"}}`, "Payer ended: TRICARE, last day soon"},
		{"another action", "due_date_changed", `{"after":{}}`, ""},
		{"not JSON", string(activity.ActionPayerEnded), `[`, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := payerDetail(tc.action, []byte(tc.diff)); got != tc.want {
				t.Fatalf("payerDetail = %q, want %q", got, tc.want)
			}
		})
	}
}
