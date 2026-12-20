package opsapi

import "time"

type PracticeMonth struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	CreditsBought int    `json:"creditsBought"`
	CreditsSpent  int    `json:"creditsSpent"`
	BoughtBefore  bool   `json:"boughtBefore"`
	ForTesting    bool   `json:"forTesting"`
}

type MonthTotals struct {
	CreditsBought        int `json:"creditsBought"`
	CreditsSpent         int `json:"creditsSpent"`
	PracticesBoughtAgain int `json:"practicesBoughtAgain"`
}

type MonthlyCreditsRead struct {
	Month     string          `json:"month"`
	Months    []string        `json:"months"`
	Practices []PracticeMonth `json:"practices"`
	Totals    MonthTotals     `json:"totals"`
}

// AmountCents is null for a line whose source could not be read.
// EnteredBy, EnteredAt and Note are empty for a measured line, and Month
// is set only on the answer to an entering.
type CostLine struct {
	Month       string     `json:"month,omitempty"`
	Vendor      string     `json:"vendor"`
	Kind        string     `json:"kind"`
	Source      string     `json:"source"`
	AmountCents *int64     `json:"amountCents"`
	Note        string     `json:"note"`
	EnteredBy   *string    `json:"enteredBy"`
	EnteredAt   *time.Time `json:"enteredAt"`
	// On an entered line that replaced an estimated one, what the estimate was, so the gap shows.
	EstimateCents *int64 `json:"estimateCents,omitempty"`
}

type EngagementsView struct {
	CreditsSpent int `json:"creditsSpent"`
	Granted      int `json:"granted"`
}

type CostTotals struct {
	PlatformCents int64 `json:"platformCents"`
	OverheadCents int64 `json:"overheadCents"`
	// False while a Platform line could not be read, so the total leaves it out.
	PlatformComplete bool `json:"platformComplete"`
	// The estimated lines that carry a cost per use, over Practices not for testing.
	MarginalCents int64 `json:"marginalCents"`
}

// Each is null when no Credit was spent.
type PerEngagement struct {
	RevenueCents  *int64 `json:"revenueCents"`
	PlatformCents *int64 `json:"platformCents"`
	OverheadCents *int64 `json:"overheadCents"`
	MarginalCents *int64 `json:"marginalCents"`
}

type PracticeCost struct {
	ID                string `json:"id"`
	Name              string `json:"name"`
	ForTesting        bool   `json:"forTesting"`
	CreditsSpent      int    `json:"creditsSpent"`
	EligibilityChecks int    `json:"eligibilityChecks"`
	ClaimSubmissions  int    `json:"claimSubmissions"`
	ERAs              int    `json:"eras"`
	EmailsSent        int    `json:"emailsSent"`
	StripeFeeCents    int64  `json:"stripeFeeCents"`
	// Credits spent from a purchase whose fee was not stored, so their share of StripeFeeCents is an estimate.
	StripeFeeEstimatedCredits int   `json:"stripeFeeEstimatedCredits"`
	StediCents                int64 `json:"stediCents"`
	EmailCents                int64 `json:"emailCents"`
	MarginalCents             int64 `json:"marginalCents"`
	// Null when the Practice spent no Credit.
	MarginalPerEngagementCents *int64 `json:"marginalPerEngagementCents"`
}

type UnitCostRead struct {
	Month         string          `json:"month"`
	Months        []string        `json:"months"`
	Engagements   EngagementsView `json:"engagements"`
	RevenueCents  int64           `json:"revenueCents"`
	Lines         []CostLine      `json:"lines"`
	Totals        CostTotals      `json:"totals"`
	PerEngagement PerEngagement   `json:"perEngagement"`
	Practices     []PracticeCost  `json:"practices"`
}
