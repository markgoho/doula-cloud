package engagement

import (
	"context"

	"doula-cloud/api/internal/staffauth"
)

// afterPayerWrite is called inside the Payer write's transaction once a
// period is recorded or changed. A Medicaid, Managed Care or TRICARE Payer
// asks for an Eligibility check, whose outcome rides on the returned period;
// any other kind asks for nothing (#3467).
func afterPayerWrite(ctx context.Context, e *Eligibility, c staffauth.Call, clientID string, period PayerPeriod) (PayerPeriod, error) {
	switch period.Kind {
	case PayerMedicaidFFS, PayerMedicaidManaged, PayerTricare:
		return e.requestEligibilityCheck(ctx, c, clientID, period)
	case PayerPrivatePay, PayerCommercial:
	}
	return period, nil
}
