package claim

import (
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/payerrates"
)

func TestOrderPages_NamesTheOrderInEffectOnEachDate(t *testing.T) {
	const newYork, manual, order = "medicaid-ny", "/Doula_Policy_Guidelines.pdf", "/doula_standing_order.htm"
	cases := []struct {
		name, payer   string
		dates         []string
		want, without []string
	}{
		{"one order", newYork, []string{"2026-12-01", "2026-12-08"}, []string{order}, nil},
		{"two orders", newYork, []string{"2026-06-09", "2026-06-10"}, []string{manual, order}, nil},
		{"before the first order", newYork, []string{"2024-06-09"}, nil, []string{"2024-06-09"}},
		{"one date after the last order", newYork, []string{"2027-06-09", "2027-06-10"}, []string{order}, []string{"2027-06-10"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			payer, _ := payerrates.Must().Payer(tc.payer)
			pages, uncovered := orderPages(payer, tc.dates)
			if !slices.Equal(uncovered, tc.without) {
				t.Errorf("dates with no order = %v, want %v", uncovered, tc.without)
			}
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

func TestRecommendationRelied_IsNothingAtAPayerThatAsksForNone(t *testing.T) {
	rec, err := recommendationRelied(t.Context(), nil, View{Lines: []Line{{PayerID: "nobody"}}})
	if err != nil || rec != (relied{}) {
		t.Errorf("rests on %+v, %v", rec, err)
	}
}
