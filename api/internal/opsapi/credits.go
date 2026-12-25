package opsapi

import "time"

type PracticeMonth struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	CreditsBought int    `json:"creditsBought"`
	CreditsSpent  int    `json:"creditsSpent"`
	BoughtBefore  bool   `json:"boughtBefore"`
	ForTesting    bool   `json:"forTesting"`
	// The signup source (#1393), null when the signup carried no tag: a count by it is a floor, never a total.
	UTMSource   *string `json:"utmSource,omitzero"`
	UTMMedium   *string `json:"utmMedium,omitzero"`
	UTMCampaign *string `json:"utmCampaign,omitzero"`
	UTMContent  *string `json:"utmContent,omitzero"`
}

// OpenDispute is a bank's dispute of a Credit purchase that has not closed.
type OpenDispute struct {
	PracticeID   string    `json:"practiceId"`
	PracticeName string    `json:"practiceName"`
	AmountCents  int64     `json:"amountCents"`
	OpenedAt     time.Time `json:"openedAt"`
	ForTesting   bool      `json:"forTesting"`
}

type OpenDisputeList struct {
	Items []OpenDispute `json:"items"`
}

// StateSales is the Credit purchases billed to one state, in the current year and the one before it.
type StateSales struct {
	// Null for a purchase billed outside the United States, or made before the state was kept.
	State               *string `json:"state,omitzero"`
	Sales               int     `json:"sales"`
	AmountCents         int64   `json:"amountCents"`
	LastYearSales       int     `json:"lastYearSales"`
	LastYearAmountCents int64   `json:"lastYearAmountCents"`
	// Whether DoulaCloud already collects this state's sales tax.
	Registered bool `json:"registered"`
	// Whether either year is close to where a state commonly starts asking for sales tax.
	NearTaxLine bool `json:"nearTaxLine"`
}

type SalesByStateRead struct {
	Year   int          `json:"year"`
	States []StateSales `json:"states"`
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

type CostKind string

const (
	CostKindPlatform CostKind = "platform"
	CostKindOverhead CostKind = "overhead"
)

type CostSource string

const (
	CostSourceMeasured  CostSource = "measured"
	CostSourceEstimated CostSource = "estimated"
	CostSourceEntered   CostSource = "entered"
)

// AmountCents is null for a line whose source could not be read.
// EnteredBy, EnteredAt and Note are empty for a measured line.
type CostLine struct {
	Vendor      string     `json:"vendor"`
	Kind        CostKind   `json:"kind"`
	Source      CostSource `json:"source"`
	AmountCents *int64     `json:"amountCents,omitzero"`
	Note        string     `json:"note"`
	EnteredBy   *string    `json:"enteredBy,omitzero"`
	EnteredAt   *time.Time `json:"enteredAt,omitzero"`
	// On an entered line that replaced an estimated one, what the estimate was, so the gap shows.
	EstimateCents *int64 `json:"estimateCents,omitempty"`
}

type EnteredCostLine struct {
	Month       string     `json:"month"`
	Vendor      string     `json:"vendor"`
	Kind        CostKind   `json:"kind"`
	Source      CostSource `json:"source"`
	AmountCents int64      `json:"amountCents"`
	Note        string     `json:"note"`
	EnteredBy   string     `json:"enteredBy"`
	EnteredAt   time.Time  `json:"enteredAt"`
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
	RevenueCents  *int64 `json:"revenueCents,omitzero"`
	PlatformCents *int64 `json:"platformCents,omitzero"`
	OverheadCents *int64 `json:"overheadCents,omitzero"`
	MarginalCents *int64 `json:"marginalCents,omitzero"`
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
	MarginalPerEngagementCents *int64 `json:"marginalPerEngagementCents,omitzero"`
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
