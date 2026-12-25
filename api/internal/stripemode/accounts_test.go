package stripemode_test

import (
	"maps"
	"strings"
	"testing"

	"doula-cloud/api/internal/stripemode"
)

const (
	sandboxPub     = "STRIPE_SANDBOX_PUBLISHABLE_KEY"
	sandboxConnect = "STRIPE_SANDBOX_CONNECT_WEBHOOK_SECRET"
)

func liveEnv() map[string]string {
	return map[string]string{ //nolint:gosec // test fixture values, not real credentials
		key: liveRestrct, pub: livePub, modeVar: live, cloudRun: service, "STRIPE_CREDIT_PRICE_ID": "price_live",
		"STRIPE_WEBHOOK_SECRET": "whsec_live_1", "STRIPE_CONNECT_WEBHOOK_SECRET": "whsec_live_2", "STRIPE_ACCOUNT_WEBHOOK_SECRET": "whsec_live_3",
	}
}

func sandboxEnv() map[string]string {
	return map[string]string{ //nolint:gosec // test fixture values, not real credentials
		"STRIPE_SANDBOX_API_KEY": testRestrct + "\n", sandboxPub: testPub, "STRIPE_SANDBOX_CREDIT_PRICE_ID": "price_test",
		"STRIPE_SANDBOX_WEBHOOK_SECRET": "whsec_test_1", sandboxConnect: "whsec_test_2", "STRIPE_SANDBOX_ACCOUNT_WEBHOOK_SECRET": "whsec_test_3",
	}
}

func with(base map[string]string, more ...map[string]string) map[string]string {
	out := maps.Clone(base)
	for _, m := range more {
		maps.Copy(out, m)
	}
	return out
}

func TestLoadAccounts_LiveKeepsTheSandboxBesideIt(t *testing.T) {
	got, err := stripemode.LoadAccounts(env(with(liveEnv(), sandboxEnv())))
	if err != nil {
		t.Fatalf("LoadAccounts: %v", err)
	}
	want := stripemode.Accounts{
		Modes:           stripemode.Pair[stripemode.Mode]{Main: stripemode.Live, Testing: stripemode.Test},
		APIKeys:         stripemode.Pair[string]{Main: liveRestrct, Testing: testRestrct},
		PublishableKeys: stripemode.Pair[string]{Main: livePub, Testing: testPub},
		CreditPriceIDs:  stripemode.Pair[string]{Main: "price_live", Testing: "price_test"},
		PurchaseSecrets: stripemode.Pair[string]{Main: "whsec_live_1", Testing: "whsec_test_1"},
		ConnectSecrets:  stripemode.Pair[string]{Main: "whsec_live_2", Testing: "whsec_test_2"},
		AccountSecrets:  stripemode.Pair[string]{Main: "whsec_live_3", Testing: "whsec_test_3"},
	}
	if got != want {
		t.Fatalf("LoadAccounts = %+v\nwant %+v", got, want)
	}
	if got.APIKeys.For(true) != testRestrct || got.APIKeys.For(false) != liveRestrct {
		t.Fatal("For does not pick by the for_testing mark")
	}
}

func TestLoadAccounts_InTestModeOneAccountServesEveryPractice(t *testing.T) {
	for _, base := range []map[string]string{{}, {key: testSecret, pub: testPub}} {
		got, err := stripemode.LoadAccounts(env(base))
		if err != nil {
			t.Fatalf("LoadAccounts: %v", err)
		}
		if got.APIKeys != stripemode.Same(base[key]) || got.Modes.Main != got.Modes.Testing {
			t.Fatalf("LoadAccounts = %+v, want one account for both", got)
		}
	}
}

func TestLoadAccounts_Refuses(t *testing.T) {
	cases := []struct {
		name  string
		env   map[string]string
		names string
	}{
		{"what Load refuses", map[string]string{modeVar: "prod"}, modeVar},
		{"live with no Sandbox set", liveEnv(), stripemode.SandboxAPIKeyVar},
		{"part of a Sandbox set", with(liveEnv(), sandboxEnv(), map[string]string{sandboxConnect: " "}), sandboxConnect},
		{"a live key as the Sandbox's", with(liveEnv(), sandboxEnv(), map[string]string{stripemode.SandboxAPIKeyVar: liveSecret}), stripemode.SandboxAPIKeyVar},
		{"a live publishable key as the Sandbox's", with(liveEnv(), sandboxEnv(), map[string]string{sandboxPub: livePub}), sandboxPub},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := stripemode.LoadAccounts(env(tc.env))
			if err == nil || !strings.Contains(err.Error(), tc.names) {
				t.Fatalf("err = %v, want one naming %s", err, tc.names)
			}
			if strings.Contains(err.Error(), "SECRETVALUE") || strings.Contains(err.Error(), "PUBVALUE") {
				t.Fatalf("err prints a key: %v", err)
			}
		})
	}
}
