package main

import (
	"encoding/json/v2"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/opsapi"
	"doula-cloud/api/internal/testdb"
)

const disputesPath = "/api/disputes"

func (s *opsStack) dispute(practiceID, lotID, stripeID, state string, cents int64, openedAt time.Time) {
	s.exec(`INSERT INTO credit_disputes
	            (stripe_dispute_id, stripe_payment_intent_id, practice_id, lot_id, amount_cents, state, opened_at, closed_at)
	        VALUES ($1, 'pi_' || $1, $2, $3, $4, $5::credit_dispute_state, $6, CASE WHEN $5 = 'open' THEN NULL ELSE now() END)`,
		stripeID, practiceID, lotID, cents, state, openedAt)
}

func TestOpenDisputes_ListsTheOpenOnesOldestFirst(t *testing.T) {
	s := newOpsStack(t, false)
	practiceID := testdb.SeedPractice(t, s.db, "Rooted Birth Collective")
	lot := s.lot(practiceID, "purchase", 5, 2000, nyTime(time.August, 3))
	s.dispute(practiceID, lot, "dp_later", "open", 10000, nyTime(time.September, 9))
	s.dispute(practiceID, lot, "dp_first", "open", 4000, nyTime(time.September, 2))
	s.dispute(practiceID, lot, "dp_closed", "lost", 2000, nyTime(time.September, 1))

	w := s.list(disputesPath, s.signedInCookie())
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, body %s", w.Code, w.Body)
	}
	var read opsapi.OpenDisputeList
	if err := json.Unmarshal(w.Body.Bytes(), &read); err != nil {
		t.Fatalf("decode %s: %v", w.Body, err)
	}
	if len(read.Items) != 2 || read.Items[0].AmountCents != 4000 || read.Items[1].AmountCents != 10000 ||
		read.Items[0].PracticeName != "Rooted Birth Collective" || read.Items[0].PracticeID != practiceID ||
		!read.Items[0].OpenedAt.Equal(nyTime(time.September, 2)) {
		t.Errorf("items = %+v", read.Items)
	}
}

func TestOpenDisputes_NeedsASession(t *testing.T) {
	s := newOpsStack(t, false)

	if w := s.list(disputesPath, ""); w.Code != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401", w.Code)
	}
}

// A Credit spent from a purchase the bank has taken back brought in nothing.
func TestUnitCost_CountsNoRevenueFromADisputedPurchase(t *testing.T) {
	s := newCostsStack(t, &fakeSpend{})
	practiceID := testdb.SeedPractice(t, s.db, "Rooted Birth Collective")
	s.signedUp(practiceID, nyTime(time.July, 20))
	held := s.lot(practiceID, "purchase", 1, 2000, nyTime(time.August, 3))
	won := s.lot(practiceID, "purchase", 1, 2000, nyTime(time.August, 4))
	s.consumeFrom(practiceID, "Hannah Sorensen", held, nyTime(time.October, 4))
	s.consumeFrom(practiceID, "Camille Boyd", won, nyTime(time.October, 5))
	s.dispute(practiceID, held, "dp_held", "lost", 2000, nyTime(time.October, 6))
	s.dispute(practiceID, won, "dp_won", "won", 2000, nyTime(time.October, 6))

	read := s.readUnitCost("")

	if read.Engagements.CreditsSpent != 2 || read.RevenueCents != 2000 {
		t.Errorf("spent %d for %d, want 2 for 2000", read.Engagements.CreditsSpent, read.RevenueCents)
	}
}
