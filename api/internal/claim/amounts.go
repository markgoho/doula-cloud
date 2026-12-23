package claim

import (
	"context"
	"slices"

	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
)

// amountsClosed is true for a reader who reads a Claim's dates and status and
// none of its money (ADR-0008, #4401). A worker has no reader.
func amountsClosed(ctx context.Context) bool {
	reader, ok := staffauth.ReaderFrom(ctx)
	return ok && reader.IsAmbientContractor()
}

// forReader is the View as its reader may see it. It goes on a response only:
// a send and a line edit write from the whole View. The words that quote an
// amount are left out where they are composed, since refusals quote them.
func (v View) forReader(ctx context.Context) View {
	if !amountsClosed(ctx) {
		return v
	}
	var rateRules []string
	for i := range v.Lines {
		l := &v.Lines[i]
		for _, rule := range payerrates.RateRules(l.PayerID, string(l.ServiceID), l.Region) {
			rateRules = append(rateRules, rule.ID)
		}
		l.RateCents, l.ExpectedCents, l.ChargeCents, l.RateEffectiveFrom = nil, nil, nil, nil
		if l.Paid != nil {
			l.Paid = &LinePaid{Reasons: l.Paid.Reasons}
		}
	}
	for i := range v.Lines {
		v.Lines[i].RuleIDs = slices.DeleteFunc(v.Lines[i].RuleIDs, func(id string) bool { return slices.Contains(rateRules, id) })
	}
	v.Rules = slices.DeleteFunc(v.Rules, func(r payerrates.ShownRule) bool { return slices.Contains(rateRules, r.ID) })
	v.ClaimStatus.PaidCents, v.ClaimStatus.ExpectedCents = nil, 0
	for i := range v.SpokenAnswers {
		a := &v.SpokenAnswers[i]
		a.PaidCents = nil
		if a.SentSince != nil && a.SentSince.PaidCents != nil {
			a.SentSince.PaidCents, a.SentSince.IsRemittance = nil, true
		}
	}
	return v
}
