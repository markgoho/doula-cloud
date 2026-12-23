package main

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"

	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/lifecycletest"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// TestCreditGate_OnlyApprovalCreatesAnEngagement holds the product to one
// place that creates an Engagement, the one that spends a Credit in the same
// transaction. A second one would be a way to use DoulaCloud unpaid.
func TestCreditGate_OnlyApprovalCreatesAnEngagement(t *testing.T) {
	const paid = "internal/engagementrequest/approve.go"
	// Test support, which no deployed binary links.
	testSupport := []string{"internal/fixture/fixture.go", "internal/testdb/seed.go"}

	var writers []string
	for file, src := range lifecycletest.Sources(t, ".", "internal", "cmd") {
		if strings.Contains(strings.ToUpper(src), "INSERT INTO ENGAGEMENTS ") && !slices.Contains(testSupport, file) {
			writers = append(writers, file)
		}
	}
	if !slices.Equal(writers, []string{paid}) {
		t.Fatalf("files that insert an Engagement = %v, want only %s", writers, paid)
	}
	if !strings.Contains(lifecycletest.Read(t, ".", paid), "billing.ConsumeCredit(") {
		t.Fatalf("%s inserts an Engagement and spends no Credit", paid)
	}
}

// TestCreditGate_NoCreditsMeansNoCare signs in as the Owner of a Practice
// with no Credits, through the real route table. A Client can be added; an
// Engagement cannot be started, and with no Engagement every write that
// belongs to one is refused.
func TestCreditGate_NoCreditsMeansNoCare(t *testing.T) {
	db := testdb.New(t)
	accounts := authntest.NewFakeAccountManager()
	mux := routedServer(t, db, func(d *Deps) { d.AccountManager = accounts })
	practice := fixture.Practice(t, db)
	owner := fixture.Staff(t, db, practice, fixture.Founder())
	accounts.Seed(testdb.Scalar[string](t, db.Admin, `SELECT identity_uid FROM staff WHERE id = $1`, owner.ID), "owner@example.com", true)
	as := reqtest.Session(fixture.Session(t, db, owner))
	base := mux.URL + "/api/practices/" + practice.ID
	send := func(method, url, body string, want func(int) bool) {
		t.Helper()
		resp := reqtest.Do(t, method, url, as, reqtest.RawJSON([]byte(body)),
			reqtest.Header("Idempotency-Key", uuid.NewString()), reqtest.Header("X-Confirmed", "true"))
		defer resp.Body.Close()
		if !want(resp.StatusCode) {
			t.Errorf("%s %s = %d with no Credits: %s", method, url, resp.StatusCode, reqtest.ReadBody(t, resp))
		}
	}

	send(http.MethodPost, base+"/clients", `{"givenName":"Hannah","familyName":"Sorensen"}`,
		func(got int) bool { return got == http.StatusCreated })
	clientID := testdb.Scalar[string](t, db.Admin, `SELECT id FROM clients WHERE practice_id = $1`, practice.ID)
	for _, kind := range []string{"birth", "postpartum"} {
		send(http.MethodPost, base+"/clients/"+clientID+"/engagement-requests", `{"kind":"`+kind+`","dueDate":"2027-06-01"}`,
			func(got int) bool { return got == http.StatusPaymentRequired })
	}

	_, gated, _ := routes(testDeps())
	swept := 0
	for _, route := range gated {
		if !route.Write || !strings.HasPrefix(route.Pattern, "/api/practices/{practiceId}/engagements/{engagementId}") {
			continue
		}
		swept++
		path := strings.ReplaceAll(route.Pattern, "{practiceId}", practice.ID)
		for strings.Contains(path, "{") {
			open, end := strings.Index(path, "{"), strings.Index(path, "}")
			path = path[:open] + uuid.NewString() + path[end+1:]
		}
		send(route.Method, mux.URL+path, `{}`, func(got int) bool { return got >= 400 && got < 500 })
	}
	if swept == 0 {
		t.Fatal("swept no Engagement writes -- did their path change?")
	}
	if got := testdb.Scalar[int](t, db.Admin, `SELECT count(*) FROM engagements WHERE practice_id = $1`, practice.ID); got != 0 {
		t.Fatalf("Engagements = %d with no Credits, want 0", got)
	}
}
