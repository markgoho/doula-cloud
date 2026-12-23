package carehours_test

import (
	"database/sql"
	"os"
	"testing"

	"doula-cloud/api/internal/carehours"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

func TestRead(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	tx := db.BeginAdmin(t)

	if card, err := carehours.Read(t.Context(), tx, p.ID); err != nil || card != (carehours.Card{}) {
		t.Errorf("Read before anything is set = %+v, %v, want an empty card", card, err)
	}
	if _, err := tx.ExecContext(t.Context(),
		`INSERT INTO practice_postpartum_hours (practice_id, included_minutes, hourly_cents) VALUES ($1, 720, 4500)`, p.ID,
	); err != nil {
		t.Fatalf("set the card: %v", err)
	}

	card, err := carehours.Read(t.Context(), tx, p.ID)
	if err != nil {
		t.Fatalf("Read: %v", err)
	}
	if !carehours.Same(card.IncludedMinutes, new(int64(720))) || !carehours.Same(card.HourlyCents, new(int64(4500))) || card.OvernightHourlyCents != nil {
		t.Errorf("Read = %+v, want 720 minutes at 4500 and no overnight rate", card)
	}
}

func TestHolds_AChangeWaitsForAContractBeingPriced(t *testing.T) {
	db := testdb.New(t)
	p := fixture.Practice(t, db)
	pricing, alsoPricing, changing := db.BeginAdmin(t), db.BeginAdmin(t), db.BeginAdmin(t)
	for _, tx := range []*sql.Tx{alsoPricing, changing} {
		if _, err := tx.ExecContext(t.Context(), `SET LOCAL lock_timeout = '200ms'`); err != nil {
			t.Fatalf("set lock_timeout: %v", err)
		}
	}

	if err := carehours.HoldToPrice(t.Context(), pricing, p.ID); err != nil {
		t.Fatalf("HoldToPrice: %v", err)
	}
	if err := carehours.HoldToPrice(t.Context(), alsoPricing, p.ID); err != nil {
		t.Errorf("a second HoldToPrice = %v, want two Contracts priced at once", err)
	}
	if err := carehours.HoldToChange(t.Context(), changing, p.ID); err == nil {
		t.Error("HoldToChange did not wait for a Contract being priced")
	}
}
