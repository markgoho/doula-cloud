package engagement

import (
	"context"

	"doula-cloud/api/internal/staffauth"
)

// afterPayerWrite is called inside the Payer write's transaction once a
// period is recorded or changed. A Medicaid, Managed Care or TRICARE Payer
// asks for an Eligibility check; any other kind asks for nothing. #3467
// fills requestEligibilityCheck.
func afterPayerWrite(ctx context.Context, c staffauth.Call, period PayerPeriod) error {
	switch period.Kind {
	case PayerMedicaidFFS, PayerMedicaidManaged, PayerTricare:
		return requestEligibilityCheck(ctx, c, period)
	}
	return nil
}

// requestEligibilityCheck is the seam #3467 fills: it runs the Eligibility
// check for period, fills the plan, and may set confirmed_by_check_id.
func requestEligibilityCheck(context.Context, staffauth.Call, PayerPeriod) error {
	return nil
}
