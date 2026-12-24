package engagement

import (
	"context"
	"time"

	"doula-cloud/api/internal/medicaidbilling"
	"doula-cloud/api/internal/staffauth"
)

// afterPayerWrite is called inside the Payer write's transaction once a
// period is recorded or changed. A Medicaid, Managed Care or TRICARE Payer
// asks for an Eligibility check, whose outcome rides on the returned period;
// any other kind asks for nothing (#3467), and no kind does for a Practice
// Medicaid billing is not on for (#4608).
func afterPayerWrite(ctx context.Context, e *Eligibility, c staffauth.Call, clientID string, period PayerPeriod) (PayerPeriod, error) {
	if !isChecked(period.Kind) || !medicaidbilling.On(ctx, c.Tx, c.PracticeID) {
		return period, nil
	}
	return e.requestEligibilityCheck(ctx, c, clientID, period)
}

func isChecked(kind PayerKind) bool {
	return kind == PayerMedicaidFFS || kind == PayerMedicaidManaged || kind == PayerTricare
}

// CheckablePayer is the clearinghouse's id and the display name of the payer
// an Eligibility check of a Payer would ask, and whether there is one to ask.
func CheckablePayer(kind PayerKind, jurisdiction, plan string) (clearinghouseID, name string, ok bool) {
	if !isChecked(kind) {
		return "", "", false
	}
	clearinghouseID, ok = eligibilityPayerID(PayerPeriod{Kind: kind, Jurisdiction: jurisdiction, Plan: plan})
	return clearinghouseID, payerLabel(string(kind), plan), ok
}

func checkOpensOn(today time.Time, period PayerPeriod) string {
	from, err := time.Parse(time.DateOnly, period.EffectiveFrom)
	_, _, ok := CheckablePayer(period.Kind, period.Jurisdiction, period.Plan)
	opens, waits := checkOpens(today, from)
	if err != nil || !ok || !waits {
		return ""
	}
	return opens.Format(time.DateOnly)
}
