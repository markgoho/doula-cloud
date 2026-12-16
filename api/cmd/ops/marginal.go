package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"strings"
	"time"
)

const (
	costSourceEstimated = "estimated"

	stripeVendor         = "Stripe"
	stripePurchaseVendor = "Stripe, Credit purchases"
	stediVendor          = "Stedi"
	emailVendor          = "Email"
	platformEmailVendor  = "Email, no Practice"
)

// Each rate is the highest public price, so an estimate is never low.
const (
	// Mailgun overage at the highest published rate, $1.80 per 1,000 emails: https://www.mailgun.com/pricing
	emailThousandthsOfACentPerEmail = 180
)

// A fee on a Credit purchase the webhook could not read is 2.9% + 30 cents of the charge (https://stripe.com/pricing), worked out in ops_unit_cost_practices.

var reservedVendors = []string{gcpVendor, stripeVendor, stripePurchaseVendor, emailVendor, platformEmailVendor}

func reservedVendor(vendor string) bool {
	for _, reserved := range reservedVendors {
		if strings.EqualFold(vendor, reserved) {
			return true
		}
	}
	return false
}

type practiceCost struct {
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

func (p *practiceCost) estimate(rates stediRates) {
	p.StediCents = int64(p.EligibilityChecks)*rates.check + int64(p.ClaimSubmissions)*rates.claim + int64(p.ERAs)*rates.era
	p.EmailCents = emailCents(p.EmailsSent)
	p.MarginalCents = p.StripeFeeCents + p.StediCents + p.EmailCents
	p.MarginalPerEngagementCents = perCredit(p.MarginalCents, p.CreditsSpent)
}

func emailCents(emails int) int64 {
	return (int64(emails)*emailThousandthsOfACentPerEmail + 500) / 1000
}

func readPlatformEmails(ctx context.Context, tx *sql.Tx, month time.Time) (int, error) {
	var emails int
	if err := tx.QueryRowContext(ctx, `SELECT ops_unit_cost_platform_mail($1, $2)`, month, month.AddDate(0, 1, 0)).Scan(&emails); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return 0, fmt.Errorf("read platform emails: %w", err)
	}
	return emails, nil
}

func readPracticeCosts(ctx context.Context, tx *sql.Tx, month time.Time) ([]practiceCost, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT practice_id, name, for_testing, credits_spent, eligibility_checks, claim_submissions, emails_sent, stripe_fee_cents, stripe_fee_estimated_credits, era_count
		   FROM ops_unit_cost_practices($1, $2)`, month, month.AddDate(0, 1, 0))
	if err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, fmt.Errorf("read practice costs: %w", err)
	}
	defer func() { _ = rows.Close() }()
	practices := []practiceCost{}
	for rows.Next() {
		var p practiceCost
		if err := rows.Scan(&p.ID, &p.Name, &p.ForTesting, &p.CreditsSpent, &p.EligibilityChecks, &p.ClaimSubmissions, &p.EmailsSent, &p.StripeFeeCents, &p.StripeFeeEstimatedCredits, &p.ERAs); err != nil {
			// coverage:ignore reason: scan failure on a well-typed query, not exercised by unit tests
			return nil, fmt.Errorf("scan practice cost: %w", err)
		}
		practices = append(practices, p)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: DB failure, not exercised by unit tests
		return nil, fmt.Errorf("read practice costs: %w", err)
	}
	rates := stediRatesFor(practices)
	for i := range practices {
		practices[i].estimate(rates)
	}
	return practices, nil
}

// The estimated lines of the month, over Practices not for testing, and what they add up to.
func estimatedLines(practices []practiceCost, platformEmails int) ([]costLine, int64) {
	var sum practiceCost
	for _, p := range practices {
		if p.ForTesting {
			continue
		}
		sum.EligibilityChecks += p.EligibilityChecks
		sum.ClaimSubmissions += p.ClaimSubmissions
		sum.ERAs += p.ERAs
		sum.EmailsSent += p.EmailsSent
		sum.StripeFeeCents += p.StripeFeeCents
		sum.StripeFeeEstimatedCredits += p.StripeFeeEstimatedCredits
		sum.StediCents += p.StediCents
		sum.EmailCents += p.EmailCents
	}
	line := func(vendor, source, note string, cents int64) costLine {
		return costLine{Vendor: vendor, Kind: costKindPlatform, Source: source, AmountCents: &cents, Note: note}
	}
	feeSource := costSourceMeasured
	if sum.StripeFeeEstimatedCredits > 0 {
		feeSource = costSourceEstimated
	}
	lines := []costLine{
		line(stripePurchaseVendor, feeSource, "", sum.StripeFeeCents),
		line(stediVendor, costSourceEstimated, fmt.Sprintf("%d checks, %d claims, %d ERAs", sum.EligibilityChecks, sum.ClaimSubmissions, sum.ERAs), sum.StediCents),
		line(emailVendor, costSourceEstimated, fmt.Sprintf("%d emails", sum.EmailsSent), sum.EmailCents),
		line(platformEmailVendor, costSourceEstimated, fmt.Sprintf("%d emails", platformEmails), emailCents(platformEmails)),
	}
	return lines, sum.StripeFeeCents + sum.StediCents + sum.EmailCents
}

func readStripeFeeLine(ctx context.Context, source stripeFeeSource, month time.Time) costLine {
	line := costLine{Vendor: stripeVendor, Kind: costKindPlatform, Source: costSourceMeasured}
	if source == nil {
		return line
	}
	cents, err := source.FeeCents(ctx, month, month.AddDate(0, 1, 0))
	if err != nil {
		log.Printf("doula-ops: unit cost: stripe fees: %v", err)
		return line
	}
	line.AmountCents = &cents
	return line
}
