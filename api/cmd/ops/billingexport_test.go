package main

import (
	"encoding/json/v2"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"google.golang.org/api/option"
)

const exportTable = "doula-cloud.billing_export.gcp_billing_export_v1_*"

var window = time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC)

func sourceFor(t *testing.T, server *httptest.Server) spendSource {
	t.Helper()
	source, err := billingSpend(envOf(map[string]string{billingExportTableVar: exportTable, projectVar: testProject}),
		option.WithEndpoint(server.URL), option.WithoutAuthentication())
	if err != nil || source == nil {
		t.Fatalf("billingSpend = %v, %v, want a source", source, err)
	}
	return source
}

func answering(status int, body string, seen *map[string]any) *httptest.Server {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if seen != nil {
			raw, _ := io.ReadAll(r.Body)
			*seen = map[string]any{}
			_ = json.Unmarshal(raw, seen)
			(*seen)["path"] = r.URL.Path
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	return server
}

func TestBillingSpend_IsUnsetWhenNoTableIsConfigured(t *testing.T) {
	source, err := billingSpend(envOf(map[string]string{projectVar: testProject}))

	if source != nil || !errors.Is(err, errBillingExportUnset) {
		t.Errorf("billingSpend = %v, %v, want no source and %v", source, err, errBillingExportUnset)
	}
}

func TestBillingSpend_RefusesATableThatIsNotAProjectDatasetTable(t *testing.T) {
	for _, table := range []string{"just_a_table", "p.d.t` OR 1=1 --", "p.d.t; DROP", "p.d"} {
		source, err := billingSpend(envOf(map[string]string{billingExportTableVar: table, projectVar: testProject}))
		if source != nil || err == nil {
			t.Errorf("table %q: billingSpend = %v, %v, want an error and no source", table, source, err)
		}
	}
}

func TestBillingSpend_NeedsTheProjectItRunsJobsIn(t *testing.T) {
	source, err := billingSpend(envOf(map[string]string{billingExportTableVar: exportTable}))

	if source != nil || err == nil {
		t.Errorf("billingSpend = %v, %v, want an error and no source", source, err)
	}
}

func TestBillingSpend_QueriesTheMonthInTheExportsLocationAndReturnsCents(t *testing.T) {
	var seen map[string]any
	server := answering(http.StatusOK, `{"jobComplete":true,"rows":[{"f":[{"v":"-1234"}]}]}`, &seen)
	t.Cleanup(server.Close)
	start := time.Date(2026, 10, 1, 0, 0, 0, 0, newYork)

	cents, err := sourceFor(t, server).SpendCents(t.Context(), start, start.AddDate(0, 1, 0))

	if err != nil || cents != -1234 {
		t.Fatalf("SpendCents = %d, %v, want -1234", cents, err)
	}
	if seen["location"] != defaultBillingExportLocation || !strings.HasSuffix(seen["path"].(string), "/projects/"+testProject+"/queries") {
		t.Errorf("request = %v, want a query in %s for %s", seen, defaultBillingExportLocation, testProject)
	}
	query, _ := seen["query"].(string)
	for _, part := range []string{"`" + exportTable + "`", "UNNEST(credits)", "project.id = 'doula-cloud'", "usage_start_time >= @start"} {
		if !strings.Contains(query, part) {
			t.Errorf("query = %s\nwant it to hold %s", query, part)
		}
	}
	params, _ := json.Marshal(seen["queryParameters"])
	for _, part := range []string{`"2026-10-01T04:00:00Z"`, `"2026-11-01T04:00:00Z"`} {
		if !strings.Contains(string(params), part) {
			t.Errorf("parameters = %s, want %s: New York's month in UTC", params, part)
		}
	}
}

func TestBillingSpend_TakesTheLocationFromTheEnvironment(t *testing.T) {
	var seen map[string]any
	server := answering(http.StatusOK, `{"jobComplete":true,"rows":[{"f":[{"v":"5"}]}]}`, &seen)
	t.Cleanup(server.Close)
	source, err := billingSpend(envOf(map[string]string{billingExportTableVar: exportTable, projectVar: testProject, billingExportLocationVar: "EU"}),
		option.WithEndpoint(server.URL), option.WithoutAuthentication())
	if err != nil {
		t.Fatalf("billingSpend: %v", err)
	}

	if _, err := source.SpendCents(t.Context(), window, window); err != nil {
		t.Fatalf("SpendCents: %v", err)
	}

	if seen["location"] != "EU" {
		t.Errorf("location = %v, want EU", seen["location"])
	}
}

func TestBillingSpend_FailsWhenTheExportAnswersWrongly(t *testing.T) {
	cases := map[string]struct {
		status int
		body   string
		want   error
	}{
		"no rows":           {http.StatusOK, `{"jobComplete":true}`, errNoBillingRows},
		"a null sum":        {http.StatusOK, `{"jobComplete":true,"rows":[{"f":[{"v":null}]}]}`, errNoBillingRows},
		"an unfinished job": {http.StatusOK, `{"jobComplete":false}`, nil},
		"not a number":      {http.StatusOK, `{"jobComplete":true,"rows":[{"f":[{"v":"abc"}]}]}`, nil},
		"a refusal":         {http.StatusForbidden, `{"error":{"code":403,"message":"denied"}}`, nil},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			server := answering(c.status, c.body, nil)
			t.Cleanup(server.Close)

			_, err := sourceFor(t, server).SpendCents(t.Context(), window, window)

			if err == nil || (c.want != nil && !errors.Is(err, c.want)) {
				t.Errorf("err = %v, want one", err)
			}
		})
	}
}

func TestBillingSpend_FailsWithoutCredentials(t *testing.T) {
	t.Setenv("GOOGLE_APPLICATION_CREDENTIALS", "/nonexistent/credentials.json")
	source, err := billingSpend(envOf(map[string]string{billingExportTableVar: exportTable, projectVar: testProject}))
	if err != nil {
		t.Fatalf("billingSpend: %v", err)
	}

	if _, err := source.SpendCents(t.Context(), window, window); err == nil {
		t.Error("SpendCents with no credentials = nil error, want one")
	}
}

func TestNewServer_WiresTheBillingExportOnlyWhenItsTableIsSet(t *testing.T) {
	for name, env := range map[string]map[string]string{
		"set":     {tenantVar: testTenant, projectVar: testProject, billingExportTableVar: exportTable},
		"unset":   {tenantVar: testTenant, projectVar: testProject},
		"invalid": {tenantVar: testTenant, projectVar: testProject, billingExportTableVar: "nonsense"},
	} {
		t.Run(name, func(t *testing.T) {
			_, db, err := newServer(t.Context(), envOf(env), fakeFactory, fakeAccounts)
			if err != nil {
				t.Fatalf("newServer: %v", err)
			}
			_ = db.Close()
		})
	}
}
