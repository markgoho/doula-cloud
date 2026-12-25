package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/authn"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/billing"
	"doula-cloud/api/internal/dbpool"
	"doula-cloud/api/internal/stackswitch"
	"doula-cloud/api/internal/stripemode"
)

const (
	testTenant  = "operators"
	testProject = "doula-cloud"
)

func fakeFactory(_ context.Context, _, _ string) (Verifier, error) { return fakeVerifier{}, nil }

func fakeAccounts(context.Context, string) (authn.AccountManager, error) {
	return authntest.NewFakeAccountManager(), nil
}

func TestNewServer_HandsTheStaffAccountsTheProject(t *testing.T) {
	var gotProject string
	refusal := errors.New("no admin credentials")
	accounts := func(_ context.Context, project string) (authn.AccountManager, error) {
		gotProject = project
		return nil, refusal
	}

	_, _, err := newServer(t.Context(), envOf(map[string]string{tenantVar: testTenant, "GCP_PROJECT_ID": testProject}), fakeFactory, accounts)

	if !errors.Is(err, refusal) {
		t.Fatalf("err = %v, want the factory's", err)
	}
	if gotProject != testProject {
		t.Errorf("factory got %q, want doula-cloud", gotProject)
	}
}

func envOf(env map[string]string) func(string) string {
	return func(k string) string { return env[k] }
}

func startedServer(t *testing.T, env map[string]string) (*http.Server, *sql.DB) {
	t.Helper()
	server, db, err := newServer(t.Context(), envOf(env), fakeFactory, fakeAccounts)
	if err != nil {
		t.Fatalf("newServer: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return server, db
}

func TestNewServer_ListensOnPORTWithThePoolCappedAtTheOpsShare(t *testing.T) {
	env := map[string]string{"PORT": "20080", tenantVar: testTenant, databaseURLVar: "postgres://nobody@127.0.0.1:1/none?connect_timeout=1"}
	server, db := startedServer(t, env)

	if server.Addr != ":20080" {
		t.Errorf("Addr = %q, want :20080", server.Addr)
	}
	if got := db.Stats().MaxOpenConnections; got != dbpool.OpsPerInstance {
		t.Errorf("MaxOpenConnections = %d, want %d", got, dbpool.OpsPerInstance)
	}

	w := httptest.NewRecorder()
	server.Handler.ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/api/health", nil))
	if w.Code != http.StatusServiceUnavailable {
		t.Errorf("health against an unreachable database = %d, want %d", w.Code, http.StatusServiceUnavailable)
	}
}

func TestNewServer_SendsNoReferrerOnThePagesItServes(t *testing.T) {
	env := map[string]string{tenantVar: testTenant, "WEB_ROOT": t.TempDir()}
	server, _ := startedServer(t, env)

	for _, path := range []string{"/", "/api/session"} {
		w := httptest.NewRecorder()
		server.Handler.ServeHTTP(w, httptest.NewRequestWithContext(t.Context(), http.MethodGet, path, nil))
		if got := w.Header().Get("Referrer-Policy"); got != "no-referrer" {
			t.Errorf("%s Referrer-Policy = %q, want no-referrer", path, got)
		}
	}
}

func TestNewServer_DefaultsToCloudRunsPort(t *testing.T) {
	server, _ := startedServer(t, map[string]string{tenantVar: testTenant})

	if server.Addr != ":8080" {
		t.Errorf("Addr = %q, want :8080", server.Addr)
	}
}

func TestNewServer_RefusesTheEmulatorHostOnCloudRun(t *testing.T) {
	env := map[string]string{tenantVar: testTenant, "K_SERVICE": "doula-ops", "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099"}

	_, _, err := newServer(t.Context(), envOf(env), fakeFactory, fakeAccounts)

	if !errors.Is(err, errEmulatorOnCloudRun) {
		t.Fatalf("err = %v, want %v", err, errEmulatorOnCloudRun)
	}
}

func TestNewServer_RefusesNoTenant(t *testing.T) {
	_, _, err := newServer(t.Context(), envOf(map[string]string{}), fakeFactory, fakeAccounts)

	if err == nil || !strings.Contains(err.Error(), tenantVar) {
		t.Fatalf("err = %v, want one naming OPS_TENANT_ID", err)
	}
}

func TestNewServer_HandsTheVerifierTheProjectAndTenant(t *testing.T) {
	var gotProject, gotTenant string
	refusal := errors.New("no credentials")
	factory := func(_ context.Context, project, tenant string) (Verifier, error) {
		gotProject, gotTenant = project, tenant
		return nil, refusal
	}

	_, _, err := newServer(t.Context(), envOf(map[string]string{tenantVar: " " + testTenant + " ", "GCP_PROJECT_ID": testProject}), factory, fakeAccounts)

	if !errors.Is(err, refusal) {
		t.Fatalf("err = %v, want the factory's", err)
	}
	if gotProject != testProject || gotTenant != "operators" {
		t.Errorf("factory got %q %q, want doula-cloud operators", gotProject, gotTenant)
	}
}

func TestNewServer_RefusesTheSimClockOutsideTheStack(t *testing.T) {
	env := map[string]string{tenantVar: testTenant, stackswitch.ClockVar: "1"}

	_, _, err := newServer(t.Context(), envOf(env), fakeFactory, fakeAccounts)

	if !errors.Is(err, stackswitch.ErrNotTheStack) {
		t.Fatalf("err = %v, want %v", err, stackswitch.ErrNotTheStack)
	}
}

func TestNewServer_RefusesAnAppendedLegalVersionOutsideTheStack(t *testing.T) {
	env := map[string]string{tenantVar: testTenant, stackswitch.LegalVar: `[{"document":"privacy","effective":"2030-06-01","material":true,"change":"A test."}]`}

	_, _, err := newServer(t.Context(), envOf(env), fakeFactory, fakeAccounts)

	if !errors.Is(err, stackswitch.ErrNotTheStack) {
		t.Fatalf("err = %v, want %v", err, stackswitch.ErrNotTheStack)
	}
}

func TestNewServer_AcceptsTheEmulatorFactorOnlyWithTheEmulatorHost(t *testing.T) {
	const unreachable = "postgres://nobody@127.0.0.1:1/none?connect_timeout=1"
	for _, tc := range []struct {
		env  map[string]string
		want int
	}{
		{map[string]string{tenantVar: testTenant, databaseURLVar: unreachable, "FIREBASE_AUTH_EMULATOR_HOST": "127.0.0.1:9099"}, http.StatusInternalServerError},
		{map[string]string{tenantVar: testTenant, databaseURLVar: unreachable}, http.StatusForbidden},
	} {
		factory := func(context.Context, string, string) (Verifier, error) { return tokens, nil }
		server, db, err := newServer(t.Context(), envOf(tc.env), factory, fakeAccounts)
		if err != nil {
			t.Fatalf("newServer: %v", err)
		}
		t.Cleanup(func() { _ = db.Close() })

		r := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/api/session", nil)
		r.Header.Set("Authorization", "Bearer phone-token")
		w := httptest.NewRecorder()
		server.Handler.ServeHTTP(w, r)

		// With the emulator the factor passes and the unreachable
		// database is what answers; without it the factor is refused
		// before the database is asked.
		if w.Code != tc.want {
			t.Errorf("env %v: status = %d, want %d", tc.env, w.Code, tc.want)
		}
	}
}

func TestStripeClient_IsTheFakeOnlyOnTheStackWithNoKey(t *testing.T) {
	if _, ok := stripeClient("", "", true).(*billing.FakeStripeClient); !ok {
		t.Error("the emulator with no key: want the fake")
	}
	for _, c := range []struct {
		key      string
		emulator bool
	}{{"sk_test_x", true}, {"sk_test_x", false}, {"", false}} {
		if _, ok := stripeClient(c.key, "price_x", c.emulator).(*billing.StripeAPIClient); !ok {
			t.Errorf("key %q, emulator %v: want the Stripe API client", c.key, c.emulator)
		}
	}
}

func TestOrigins_ReadsACommaSeparatedList(t *testing.T) {
	if got := origins(" http://a , ,http://b"); !slices.Equal(got, []string{"http://a", "http://b"}) {
		t.Errorf("origins = %v", got)
	}
	if got := origins(""); got != nil {
		t.Errorf("origins of unset = %v, want none", got)
	}
}

func TestIdentityOf_ReadsTheSecondFactorProvider(t *testing.T) {
	got := identityOf("uid", map[string]any{
		"email":    opEmail,
		nameField:  opName,
		"firebase": map[string]any{"tenant": "operators", "sign_in_second_factor": factorTOTP},
	})
	want := Identity{UID: "uid", Email: opEmail, Name: opName, SecondFactor: "totp"}
	if got != want {
		t.Errorf("identityOf = %+v, want %+v", got, want)
	}
	if got := identityOf("uid", map[string]any{}); got != (Identity{UID: "uid"}) {
		t.Errorf("identityOf with no claims = %+v", got)
	}
}

func TestNewServer_ALiveKeyNeedsTheSandboxKeyBesideIt(t *testing.T) {
	const live, test = "rk_live_1", "rk_test_1"
	for _, tc := range []struct {
		name, main, sandbox string
		refused             bool
	}{
		{"live alone", live, "", true},
		{"live with a live key as the Sandbox's", live, live, true},
		{"live with the Sandbox's", live, test, false},
		{"test alone", test, "", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, db, err := newServer(t.Context(), envOf(map[string]string{tenantVar: testTenant, stripeKeyVar: tc.main, stripemode.SandboxAPIKeyVar: tc.sandbox}), fakeFactory, fakeAccounts)
			if db != nil {
				_ = db.Close()
			}
			if (err != nil) != tc.refused || (tc.refused && !strings.Contains(err.Error(), stripemode.SandboxAPIKeyVar)) {
				t.Fatalf("err = %v, want refused %v, naming the Sandbox's key", err, tc.refused)
			}
		})
	}
}
