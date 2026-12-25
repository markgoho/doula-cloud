package engagement_test

import (
	"testing"

	"doula-cloud/api/internal/engagement"
)

// TestHasLivingOrExpectedBaby proves ADR-0015's standing question over
// its only input today. 'unknown' answering no is the deliberate part:
// presuming nothing is the safe direction for a Client whose Engagement
// ended without the Practice ever learning what happened.
func TestHasLivingOrExpectedBaby(t *testing.T) {
	tests := []struct {
		name         string
		birthOutcome *string
		want         bool
	}{
		{"no outcome recorded yet -- the pregnancy is still expected", nil, true},
		{"a live birth", new(engagement.OutcomeLiveBirth), true},
		{"a loss", new(engagement.OutcomeLoss), false},
		{"an unknown outcome presumes nothing", new(engagement.OutcomeUnknown), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := engagement.HasLivingOrExpectedBaby(tt.birthOutcome); got != tt.want {
				t.Fatalf("HasLivingOrExpectedBaby(%v) = %v, want %v", tt.birthOutcome, got, tt.want)
			}
		})
	}
}

// TestIsBabyStillExpected proves the due date's own question (#2211):
// a baby is still expected only while no birth outcome is recorded, so
// a live birth answers no as surely as a loss does.
func TestIsBabyStillExpected(t *testing.T) {
	tests := []struct {
		name         string
		birthOutcome *string
		want         bool
	}{
		{"no outcome recorded yet", nil, true},
		{"a live birth", new(engagement.OutcomeLiveBirth), false},
		{"a loss", new(engagement.OutcomeLoss), false},
		{"an unknown outcome", new(engagement.OutcomeUnknown), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := engagement.IsBabyStillExpected(tt.birthOutcome); got != tt.want {
				t.Fatalf("IsBabyStillExpected(%v) = %v, want %v", tt.birthOutcome, got, tt.want)
			}
		})
	}
}

// TestOffersBirthPlan proves ADR-0015's suppression rule over both of
// its inputs: the kind half (#311) and the outcome half (#294). A
// postpartum Engagement is refused whatever became of the pregnancy, so
// neither half can be dropped without a row here failing.
func TestOffersBirthPlan(t *testing.T) {
	tests := []struct {
		name         string
		kind         engagement.Kind
		birthOutcome *string
		want         bool
	}{
		{"birth, no outcome recorded yet", engagement.KindBirth, nil, true},
		{"birth, live birth", engagement.KindBirth, new(engagement.OutcomeLiveBirth), true},
		{"birth, loss", engagement.KindBirth, new(engagement.OutcomeLoss), false},
		{"birth, unknown", engagement.KindBirth, new(engagement.OutcomeUnknown), false},
		{"postpartum, no outcome recorded yet", engagement.KindPostpartum, nil, false},
		{"postpartum, live birth", engagement.KindPostpartum, new(engagement.OutcomeLiveBirth), false},
		{"postpartum, loss", engagement.KindPostpartum, new(engagement.OutcomeLoss), false},
		{"postpartum, unknown", engagement.KindPostpartum, new(engagement.OutcomeUnknown), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := engagement.OffersBirthPlan(engagement.BirthPlanInputs{
				Kind: tt.kind, BirthOutcome: tt.birthOutcome,
			})
			if got != tt.want {
				t.Fatalf("OffersBirthPlan(%q, %v) = %v, want %v", tt.kind, tt.birthOutcome, got, tt.want)
			}
		})
	}
	t.Run("birth, one of two born alive", func(t *testing.T) {
		if engagement.OffersBirthPlan(engagement.BirthPlanInputs{
			Kind: engagement.KindBirth, BirthOutcome: new(engagement.OutcomeLiveBirth), BabiesBornAlive: new(1),
		}) {
			t.Fatal("OffersBirthPlan = true, want it closed as after a loss")
		}
	})
}

// TestOffersBirthPlanToStart is ADR-0015's create side (#2277, #2317):
// only a birth Engagement with no outcome recorded starts a Birth Plan.
func TestOffersBirthPlanToStart(t *testing.T) {
	tests := []struct {
		name         string
		kind         engagement.Kind
		birthOutcome *string
		want         bool
	}{
		{"birth, no outcome recorded yet", engagement.KindBirth, nil, true},
		{"birth, live birth", engagement.KindBirth, new(engagement.OutcomeLiveBirth), false},
		{"birth, loss", engagement.KindBirth, new(engagement.OutcomeLoss), false},
		{"birth, unknown", engagement.KindBirth, new(engagement.OutcomeUnknown), false},
		{"postpartum, no outcome recorded yet", engagement.KindPostpartum, nil, false},
		{"postpartum, live birth", engagement.KindPostpartum, new(engagement.OutcomeLiveBirth), false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := engagement.OffersBirthPlanToStart(engagement.BirthPlanInputs{
				Kind: tt.kind, BirthOutcome: tt.birthOutcome,
			})
			if got != tt.want {
				t.Fatalf("OffersBirthPlanToStart(%q, %v) = %v, want %v", tt.kind, tt.birthOutcome, got, tt.want)
			}
		})
	}
}
