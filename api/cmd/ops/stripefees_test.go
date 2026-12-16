package main

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"
)

const readKey = "rk_test_example"

func feesFrom(server *httptest.Server) stripeFees {
	return stripeFees{key: readKey, base: server.URL, client: server.Client()}
}

func TestStripeFeeReader_IsNotConnectedWithoutAKey(t *testing.T) {
	if source := stripeFeeReader(envOf(map[string]string{})); source != nil {
		t.Errorf("source = %v, want none without %s", source, stripeReadKeyVar)
	}
	if source := stripeFeeReader(envOf(map[string]string{stripeReadKeyVar: "  "})); source != nil {
		t.Errorf("source = %v, want none for a blank key", source)
	}
	if source := stripeFeeReader(envOf(map[string]string{stripeReadKeyVar: readKey})); source == nil {
		t.Error("no source with a key")
	}
}

func TestStripeFees_SumsTheFeeTransactionsOfTheWindowAcrossPagesAsACost(t *testing.T) {
	var queries []url.Values
	var auth string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		queries = append(queries, r.URL.Query())
		auth = r.Header.Get("Authorization")
		if r.URL.Path != "/v1/balance_transactions" {
			t.Errorf("path = %s", r.URL.Path)
		}
		if r.URL.Query().Get("starting_after") == "" {
			_, _ = fmt.Fprint(w, `{"data":[{"id":"txn_1","amount":-250,"currency":"usd"},{"id":"txn_2","amount":-75,"currency":"usd"}],"has_more":true}`)
			return
		}
		_, _ = fmt.Fprint(w, `{"data":[{"id":"txn_3","amount":-100,"currency":"usd"},{"id":"txn_4","amount":20,"currency":"usd"}],"has_more":false}`)
	}))
	t.Cleanup(server.Close)
	start := time.Date(2026, 10, 1, 0, 0, 0, 0, newYork)

	cents, err := feesFrom(server).FeeCents(t.Context(), start, start.AddDate(0, 1, 0))

	if err != nil || cents != 405 {
		t.Fatalf("FeeCents = %d, %v, want 405 of cost (250 + 75 + 100 - 20)", cents, err)
	}
	if auth != "Bearer "+readKey {
		t.Errorf("Authorization = %q, want the read key as a bearer token", auth)
	}
	if len(queries) != 2 || queries[1].Get("starting_after") != "txn_2" {
		t.Fatalf("queries = %v, want a second page after the last id", queries)
	}
	first := queries[0]
	if first.Get("type") != "stripe_fee" || first.Get("created[gte]") != fmt.Sprint(start.Unix()) || first.Get("created[lt]") != fmt.Sprint(start.AddDate(0, 1, 0).Unix()) {
		t.Errorf("query = %v, want stripe_fee over the New York month", first)
	}
}

func TestStripeFees_RefusesWhatItCannotCountAsDollars(t *testing.T) {
	cases := map[string]struct {
		status int
		body   string
	}{
		"a refused key":      {http.StatusForbidden, `{"error":{"message":"no"}}`},
		"a body that is not": {http.StatusOK, `not json`},
		"another currency":   {http.StatusOK, `{"data":[{"id":"txn_1","amount":-5,"currency":"eur"}],"has_more":false}`},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(c.status)
				_, _ = fmt.Fprint(w, c.body)
			}))
			t.Cleanup(server.Close)

			if _, err := feesFrom(server).FeeCents(t.Context(), window, window.AddDate(0, 1, 0)); err == nil {
				t.Error("FeeCents succeeded, want an error")
			}
		})
	}
}

func TestStripeFees_FailsWhenStripeCannotBeReached(t *testing.T) {
	server := httptest.NewServer(http.NotFoundHandler())
	fees := feesFrom(server)
	server.Close()

	if _, err := fees.FeeCents(t.Context(), window, window.AddDate(0, 1, 0)); err == nil {
		t.Error("FeeCents succeeded against a closed server")
	}
}

func TestStripeFees_StopsAtAPageWithNothingInItAndAtMoreThanAMonthHolds(t *testing.T) {
	empty := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(w, `{"data":[],"has_more":true}`)
	}))
	t.Cleanup(empty.Close)
	if cents, err := feesFrom(empty).FeeCents(t.Context(), window, window.AddDate(0, 1, 0)); err != nil || cents != 0 {
		t.Errorf("empty page: FeeCents = %d, %v, want 0", cents, err)
	}

	endless := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(w, `{"data":[{"id":"txn_1","amount":-1,"currency":"usd"}],"has_more":true}`)
	}))
	t.Cleanup(endless.Close)
	if _, err := feesFrom(endless).FeeCents(t.Context(), window, window.AddDate(0, 1, 0)); !errors.Is(err, errStripeFeesPages) {
		t.Errorf("endless pages: err = %v, want %v", err, errStripeFeesPages)
	}
}
