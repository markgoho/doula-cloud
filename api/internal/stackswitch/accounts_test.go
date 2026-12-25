package stackswitch_test

import (
	"errors"
	"testing"

	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/stackswitch"
	"doula-cloud/api/internal/stripemode"
	"doula-cloud/api/internal/testdb"
)

const madeUpAccount = stackswitch.ConnectedAccountPrefix + "1"

func accountsEnv(value string) func(string) string {
	return env(map[string]string{stackswitch.MarkerVar: marker, stackswitch.ConnectedAccountsVar: value})
}

func TestConnectedAccounts_UnsetIsTheClientAlone(t *testing.T) {
	stripe := payments.NewFakeClient()
	got, err := stackswitch.ConnectedAccounts(t.Context(), env(nil), nil, stripemode.Same[payments.Client](stripe))
	if err != nil || got != stripemode.Same[payments.Client](stripe) {
		t.Fatalf("ConnectedAccounts = %v, %v, want the clients it was given", got, err)
	}
}

func TestConnectedAccounts_ReadsAMadeUpAccountAsConnectedWithoutStripe(t *testing.T) {
	stripe := payments.NewFakeClient()
	clients, err := stackswitch.ConnectedAccounts(t.Context(), accountsEnv("1"), stackDB(t, "0").App, stripemode.Same[payments.Client](stripe))
	if err != nil {
		t.Fatalf("ConnectedAccounts: %v", err)
	}
	for _, client := range []payments.Client{clients.Main, clients.Testing} {
		status, err := client.RetrieveAccount(t.Context(), madeUpAccount)
		if err != nil || status.ConnectStatus() != payments.StatusActive {
			t.Fatalf("a made-up account = %+v, %v, want active", status, err)
		}
	}
	if calls := stripe.CallLog(); len(calls) != 0 {
		t.Fatalf("Stripe was asked %+v", calls)
	}
}

func TestConnectedAccounts_ReadsAnyOtherAccountFromStripe(t *testing.T) {
	stripe := payments.NewFakeClient()
	stripe.Statuses["acct_1Real"] = payments.AccountStatus{CardPayments: payments.CapabilityPending}
	clients, err := stackswitch.ConnectedAccounts(t.Context(), accountsEnv("1"), stackDB(t, "0").App, stripemode.Same[payments.Client](stripe))
	if err != nil {
		t.Fatalf("ConnectedAccounts: %v", err)
	}
	status, err := clients.Main.RetrieveAccount(t.Context(), "acct_1Real")
	if err != nil || status.CardPayments != payments.CapabilityPending || len(stripe.CallLog()) != 1 {
		t.Fatalf("a real account = %+v, %v after %d calls, want Stripe's own answer", status, err, len(stripe.CallLog()))
	}
}

func TestConnectedAccounts_RefusesAnythingButTheStack(t *testing.T) {
	stripe := payments.NewFakeClient()
	if _, err := stackswitch.ConnectedAccounts(t.Context(), accountsEnv("yes"), nil, stripemode.Same[payments.Client](stripe)); err == nil {
		t.Error("accepted a value other than 1")
	}
	if _, err := stackswitch.ConnectedAccounts(t.Context(), env(map[string]string{stackswitch.ConnectedAccountsVar: "1"}), stackDB(t, "0").App, stripemode.Same[payments.Client](stripe)); !errors.Is(err, stackswitch.ErrNotTheStack) {
		t.Errorf("without the marker = %v, want ErrNotTheStack", err)
	}
	if _, err := stackswitch.ConnectedAccounts(t.Context(), accountsEnv("1"), testdb.New(t).App, stripemode.Same[payments.Client](stripe)); !errors.Is(err, stackswitch.ErrNotTheStack) {
		t.Errorf("without the sim schema = %v, want ErrNotTheStack", err)
	}
}
