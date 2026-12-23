package portalaccount_test

import (
	"os"
	"testing"

	"doula-cloud/api/internal/portalaccount"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

func TestCreate_SaysAnAddressIsTakenAndLeavesTheTransactionUsable(t *testing.T) {
	db := testdb.New(t)
	tx := db.BeginAs(t)
	defer func() { _ = tx.Rollback() }()
	first, second := portalaccount.NewIdentifier(), portalaccount.NewIdentifier()

	if taken, err := portalaccount.Create(t.Context(), tx, first, "alex@example.com"); err != nil || taken {
		t.Fatalf("Create = %v, %v; want a new account", taken, err)
	}
	if taken, err := portalaccount.Create(t.Context(), tx, second, "alex@example.com"); err != nil || !taken {
		t.Fatalf("Create = %v, %v; want taken", taken, err)
	}
	if got := testdb.Scalar[string](t, tx, `SELECT string_agg(identifier, ',') FROM portal_accounts WHERE sign_in_address = 'alex@example.com'`); got != first {
		t.Errorf("accounts = %q, want only the first", got)
	}
}
