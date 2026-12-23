package claim

import (
	"strings"
	"testing"
)

func TestRecommendationRelied_NamesTheOrderInEffectOnEachDate(t *testing.T) {
	const newYork, manual, order = "medicaid-ny", "/Doula_Policy_Guidelines.pdf", "/doula_standing_order.htm"
	cases := []struct {
		name, payer string
		dates       []string
		want        []string
	}{
		{"one order", newYork, []string{"2026-12-01", "2026-12-08"}, []string{order}},
		{"two orders", newYork, []string{"2026-06-09", "2026-06-10"}, []string{manual, order}},
		{"before the first order", newYork, []string{"2024-06-09"}, nil},
		{"one date after the last order", newYork, []string{"2027-06-09", "2027-06-10"}, nil},
		{"a payer the file does not know", "nobody", []string{"2026-12-01"}, nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			basis, source := recommendationRelied(tc.payer, tc.dates)
			if tc.want == nil {
				if basis != nil || source != nil {
					t.Fatalf("rests on %v from %v, want nothing", *basis, *source)
				}
				return
			}
			if basis == nil || source == nil || *basis != "standing_order" {
				t.Fatalf("rests on %v from %v", basis, source)
			}
			pages := strings.Split(*source, ", ")
			if len(pages) != len(tc.want) {
				t.Fatalf("pages = %v, want %v", pages, tc.want)
			}
			for i, page := range pages {
				if !strings.HasSuffix(page, tc.want[i]) {
					t.Errorf("page %d = %s, want %s", i, page, tc.want[i])
				}
			}
		})
	}
}
