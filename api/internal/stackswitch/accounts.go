package stackswitch

import (
	"context"
	"database/sql"
	"fmt"
	"strings"

	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/stripemode"
)

// ConnectedAccountPrefix starts the id of an account the stack made up. No
// id Stripe gives has an underscore after "acct_".
const ConnectedAccountPrefix = "acct_e2e_"

// ConnectedAccounts returns clients, or with ConnectedAccountsVar set on the
// stack, clients with every made-up account read as connected: card payments
// and payouts active, nothing outstanding, and no call to Stripe. An account
// Stripe holds is still read from Stripe.
func ConnectedAccounts(ctx context.Context, getenv func(string) string, db *sql.DB, clients stripemode.Pair[payments.Client]) (stripemode.Pair[payments.Client], error) {
	switch getenv(ConnectedAccountsVar) {
	case "":
		return clients, nil
	case "1":
	default:
		return stripemode.Pair[payments.Client]{}, fmt.Errorf("stackswitch: %s must be 1 or unset, not %q", ConnectedAccountsVar, getenv(ConnectedAccountsVar))
	}
	if err := requireStack(ctx, getenv, db); err != nil {
		return stripemode.Pair[payments.Client]{}, err
	}
	return stripemode.Pair[payments.Client]{Main: connectedAccounts{clients.Main}, Testing: connectedAccounts{clients.Testing}}, nil
}

type connectedAccounts struct {
	payments.Client
}

func (c connectedAccounts) RetrieveAccount(ctx context.Context, accountID string) (payments.AccountStatus, error) {
	if strings.HasPrefix(accountID, ConnectedAccountPrefix) {
		return payments.AccountStatus{
			CardPayments:    payments.CapabilityActive,
			Payouts:         payments.CapabilityActive,
			RequirementsDue: []string{},
		}, nil
	}
	return c.Client.RetrieveAccount(ctx, accountID) //nolint:wrapcheck // hands on the client's own error as it is
}
