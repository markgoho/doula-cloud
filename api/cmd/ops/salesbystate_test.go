package main

import (
	"net/http"
	"reflect"
	"testing"
	"time"

	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/testdb"
)

const salesByStatePath = "/api/credits/by-state"

func (s *opsStack) soldIn(practiceID, state string, sales, credits int, at time.Time) {
	s.t.Helper()
	s.exec(`INSERT INTO credit_ledger (practice_id, origin, quantity, unit_price_cents, tax_cents, stripe_payment_intent_id, created_at, billing_state)
	        SELECT $1, 'purchase', $2, 2000, 0, 'pi_' || gen_random_uuid(), $3, NULLIF($4, '') FROM generate_series(1, $5)`,
		practiceID, credits, at, state, sales)
}

func TestSalesByState_CountsPurchasesAndDollarsAndNamesAStateNearTheTaxLine(t *testing.T) {
	s := newOpsStack(t, false)
	s.now = nyTime(time.November, 5)
	practiceID := testdb.SeedPractice(t, s.db, "Rooted Birth Collective")
	proof := testdb.SeedPractice(t, s.db, "Proof")
	s.exec(`UPDATE practices SET for_testing = true WHERE id = $1`, proof)
	lastYear := time.Date(2025, time.December, 31, 23, 30, 0, 0, newYork)

	s.soldIn(practiceID, "OH", 150, 1, nyTime(time.March, 2))
	s.soldIn(practiceID, "NY", 160, 1, nyTime(time.March, 3))
	s.soldIn(practiceID, "PA", 1, 3750, nyTime(time.March, 4))
	s.soldIn(practiceID, "NJ", 1, 5, nyTime(time.March, 5))
	s.soldIn(practiceID, "CT", 151, 1, lastYear)
	s.soldIn(practiceID, "NJ", 1, 2, time.Date(2024, time.December, 31, 9, 0, 0, 0, newYork))
	s.soldIn(practiceID, "", 200, 1, nyTime(time.March, 6))
	s.soldIn(proof, "TX", 1, 1, nyTime(time.March, 7))

	w := s.list(salesByStatePath, s.signedInCookie())
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, body %s", w.Code, w.Body)
	}
	read := bodyOf[opsapi.SalesByStateRead](t, w)

	want := []opsapi.StateSales{
		{Sales: 200, AmountCents: 400_000},
		{State: new("NY"), Sales: 160, AmountCents: 320_000, Registered: true},
		{State: new("OH"), Sales: 150, AmountCents: 300_000, NearTaxLine: true},
		{State: new("PA"), Sales: 1, AmountCents: 7_500_000, NearTaxLine: true},
		{State: new("NJ"), Sales: 1, AmountCents: 10_000},
		{State: new("CT"), LastYearSales: 151, LastYearAmountCents: 302_000, NearTaxLine: true},
	}
	if read.Year != 2026 || !reflect.DeepEqual(read.States, want) {
		t.Errorf("read = %s", w.Body)
	}
}

func TestSalesByState_NeedsASession(t *testing.T) {
	s := newOpsStack(t, false)

	if w := s.list(salesByStatePath, ""); w.Code != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401", w.Code)
	}
}
