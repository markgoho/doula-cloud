package stripemode

import (
	"fmt"
	"strings"
)

// Pair is one thing held twice, once for each Stripe account the BFF talks
// to: Main for every Practice, and Testing for a Practice the Platform
// operator marked for testing, which never reaches the live account (#4710).
type Pair[T any] struct{ Main, Testing T }

// Same is a Pair with one Stripe account behind both kinds of Practice.
func Same[T any](v T) Pair[T] { return Pair[T]{Main: v, Testing: v} }

// For is the one a Practice uses, by its for_testing mark.
func (p Pair[T]) For(forTesting bool) T {
	if forTesting {
		return p.Testing
	}
	return p.Main
}

// Webhook is what one webhook route checks an event against: each account's
// signing secret for that route, and the mode each account is in.
type Webhook struct {
	Secrets Pair[string]
	Modes   Pair[Mode]
}

// Origin is which account a verified event came from. The zero value is the
// main account, with the testing one apart from it.
type Origin struct {
	Testing bool
	// Shared is true while both kinds of Practice are on one account, when
	// an event may be about either.
	Shared bool
}

// Accounts is the configuration of both Stripe accounts, as LoadAccounts read
// it.
type Accounts struct {
	Modes           Pair[Mode]
	APIKeys         Pair[string]
	PublishableKeys Pair[string]
	CreditPriceIDs  Pair[string]

	PurchaseSecrets Pair[string]
	ConnectSecrets  Pair[string]
	AccountSecrets  Pair[string]
}

// SandboxAPIKeyVar is the Sandbox's own API key, which a Practice for testing
// is served with.
const SandboxAPIKeyVar = "STRIPE_SANDBOX_API_KEY" //nolint:gosec // a variable name, not a credential

const sandboxPublishableKeyVar = "STRIPE_SANDBOX_PUBLISHABLE_KEY"

// LoadAccounts reads the main account's variables, checked by Load, and the
// Sandbox's beside them. The Sandbox set is all or nothing. On the live
// account it is required, so a Practice for testing can never be served with
// the live key; in test mode it may be absent, and then every Practice is on
// the main account.
func LoadAccounts(getenv func(string) string) (Accounts, error) {
	mode, err := Load(getenv)
	if err != nil {
		return Accounts{}, err
	}
	var a Accounts
	a.Modes = Same(mode)
	sandbox := map[string]string{}
	var missing []string
	for _, v := range []struct {
		main, sandbox string
		into          *Pair[string]
	}{
		{APIKeyVar, SandboxAPIKeyVar, &a.APIKeys},
		{PublishableKeyVar, sandboxPublishableKeyVar, &a.PublishableKeys},
		{"STRIPE_CREDIT_PRICE_ID", "STRIPE_SANDBOX_CREDIT_PRICE_ID", &a.CreditPriceIDs},
		{"STRIPE_WEBHOOK_SECRET", "STRIPE_SANDBOX_WEBHOOK_SECRET", &a.PurchaseSecrets},
		{"STRIPE_CONNECT_WEBHOOK_SECRET", "STRIPE_SANDBOX_CONNECT_WEBHOOK_SECRET", &a.ConnectSecrets},
		{"STRIPE_ACCOUNT_WEBHOOK_SECRET", "STRIPE_SANDBOX_ACCOUNT_WEBHOOK_SECRET", &a.AccountSecrets},
	} {
		*v.into = Same(getenv(v.main))
		if value := strings.TrimSpace(getenv(v.sandbox)); value == "" {
			missing = append(missing, v.sandbox)
		} else {
			sandbox[v.sandbox] = value
			v.into.Testing = value
		}
	}
	if len(sandbox) == 0 {
		if mode == Live {
			return Accounts{}, fmt.Errorf("%s is a live key, so a Practice for testing needs the Sandbox's own: set %s", APIKeyVar, strings.Join(missing, ", "))
		}
		return a, nil
	}
	if len(missing) > 0 {
		return Accounts{}, fmt.Errorf("the Sandbox's variables are set together or not at all: set %s", strings.Join(missing, ", "))
	}
	if err := CheckSandboxKey(sandbox[SandboxAPIKeyVar]); err != nil {
		return Accounts{}, err
	}
	if m, ok := keyMode(sandbox[sandboxPublishableKeyVar], []string{"pk_test_"}, nil); !ok || m != Test {
		return Accounts{}, fmt.Errorf("%s must be a pk_test_ key", sandboxPublishableKeyVar)
	}
	a.Modes.Testing = Test
	return a, nil
}

// CheckSandboxKey refuses an API key that is not a test-mode one.
func CheckSandboxKey(apiKey string) error {
	if m, ok := OfKey(apiKey); !ok || m != Test {
		return fmt.Errorf("%s must be an sk_test_ or rk_test_ key", SandboxAPIKeyVar)
	}
	return nil
}
