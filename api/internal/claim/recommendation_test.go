package claim

import "testing"

func TestRecommendationRelied(t *testing.T) {
	cases := []struct {
		name, payer, date string
		want              bool
	}{
		{"the standing order covers the date", "medicaid-ny", "2026-12-01", true},
		{"the date is before the order", "medicaid-ny", "2024-06-09", false},
		{"a payer the file does not know", "nobody", "2026-12-01", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			basis, source := recommendationRelied(tc.payer, tc.date)
			if got := basis != nil && source != nil && *basis == "standing_order" && *source != ""; got != tc.want {
				t.Errorf("recommendationRelied(%q, %q) = %v, %v; want recorded = %v", tc.payer, tc.date, basis, source, tc.want)
			}
		})
	}
}
