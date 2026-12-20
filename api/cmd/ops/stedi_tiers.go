package main

import "doula-cloud/api/internal/opsapi"

// Stedi pay-as-you-go prices, read 2026-12-16 from https://www.stedi.com/pricing.
// A tier holds the calls up to and including upTo in a month; the last has no limit.
// The tiers count the whole account's month, test Practices included.
type stediTier struct {
	upTo  int
	cents int64
}

var (
	stediEligibilityTiers = []stediTier{{250, 30}, {3500, 15}, {10000, 10}, {0, 8}}
	stediClaimTiers       = []stediTier{{500, 30}, {2500, 20}, {10000, 12}, {0, 10}}
	stediERATiers         = []stediTier{{500, 20}, {2500, 15}, {10000, 10}, {0, 8}}
)

// The price of one call at a month's total.
func stediRate(tiers []stediTier, total int) int64 {
	last := len(tiers) - 1
	for _, tier := range tiers[:last] {
		if total <= tier.upTo {
			return tier.cents
		}
	}
	return tiers[last].cents
}

type stediRates struct {
	check, claim, era int64
}

// The rate of each product at the month's account-wide totals.
func stediRatesFor(practices []opsapi.PracticeCost) stediRates {
	var checks, claims, eras int
	for _, p := range practices {
		checks += p.EligibilityChecks
		claims += p.ClaimSubmissions
		eras += p.ERAs
	}
	return stediRates{
		check: stediRate(stediEligibilityTiers, checks),
		claim: stediRate(stediClaimTiers, claims),
		era:   stediRate(stediERATiers, eras),
	}
}
