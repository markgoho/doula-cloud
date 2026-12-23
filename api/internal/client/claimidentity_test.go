package client_test

import (
	"net/http"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestReadClaimIdentity_IsTheRecordThenTheHeldValuesThenNothing(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)))
	periodID := e.submitClaim("2026-12-10", "accepted")
	claimID := testdb.Scalar[string](t, e.DB.Admin, `SELECT id::text FROM claims`)
	read := func(wantErased, wantHeld bool) client.ClaimIdentity {
		t.Helper()
		tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID))
		defer func() { _ = tx.Rollback() }()
		id, err := client.ReadClaimIdentity(t.Context(), tx, claimID, periodID)
		if err != nil {
			t.Fatal(err)
		}
		erased, held, err := client.ClaimHeld(t.Context(), tx, claimID)
		if err != nil {
			t.Fatal(err)
		}
		if erased != wantErased || held != wantHeld || id.Erased != wantErased || id.Held != wantHeld {
			t.Fatalf("erased, held = %t, %t and %+v, want %t, %t", erased, held, id, wantErased, wantHeld)
		}
		id.Erased, id.Held = false, false
		return id
	}

	live := read(false, false)
	if live.GivenName == "" {
		t.Fatalf("live = %+v, want the Client's record", live)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.erasureURL(), http.StatusOK, e.SignedIn)
	if held := read(true, true); held != live {
		t.Fatalf("held = %+v, want %+v", held, live)
	}
	e.finish(time.Date(2033, 1, 2, 17, 0, 0, 0, time.UTC))
	if gone := read(true, false); gone != (client.ClaimIdentity{}) {
		t.Fatalf("after the hold = %+v, want no value and no redacted name", gone)
	}
}

func TestClaimAddressGaps_NamesTheBlankPartsOfALiveAddressAndReadsNothingSealed(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)))
	e.submitClaim("2026-12-10", "accepted")
	claimID := testdb.Scalar[string](t, e.DB.Admin, `SELECT id::text FROM claims`)
	gaps := func() []string {
		t.Helper()
		tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID))
		defer func() { _ = tx.Rollback() }()
		got, err := client.ClaimAddressGaps(t.Context(), tx, claimID)
		if err != nil {
			t.Fatal(err)
		}
		return got
	}
	mustExec(t, e.DB.Admin, `UPDATE clients SET address_line1 = '1 Elm St', address_locality = ' ', address_region = NULL WHERE id = $1`, e.ClientID)
	if got := gaps(); !slices.Equal(got, []string{"city", "state"}) {
		t.Errorf("gaps = %v, want the city and the state", got)
	}
	e.erase()
	if got := gaps(); len(got) != 0 {
		t.Errorf("gaps after the Erasure = %v, want none", got)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM sealed_reads`); n != 0 {
		t.Errorf("%d reads recorded, want none", n)
	}
}

func TestHold_ListsTheSpellingTheClaimWasFiledWithAndNoLaterOne(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)))
	periodID := e.submitClaim("2026-12-10", "accepted")
	for family, at := range map[string]time.Time{"BYRON-KING": serviceDayNoon.Add(-time.Hour), "LATER": serviceDayNoon.Add(time.Hour)} {
		mustExec(t, e.DB.Admin,
			`INSERT INTO eligibility_checks (practice_id, engagement_id, payer_period_id, checked_at, date_of_service, clearinghouse_payer_id, outcome, plan_name,
			        reported_first_name, reported_last_name, reported_date_of_birth)
			 SELECT practice_id, engagement_id, id, $2, '2026-12-01', 'MCDNY', 'covered', 'Plan of Ada', 'ADA', $3, '1990-05-04' FROM payer_periods WHERE id = $1`, periodID, at, family)
	}

	e.erase()

	hold := reqtest.Expect[client.Hold](t, http.MethodGet, e.holdURL(), http.StatusOK, e.SignedIn)
	if len(hold.PayerSpellings) != 1 || *hold.PayerSpellings[0].GivenName != "ADA" || *hold.PayerSpellings[0].FamilyName != "BYRON-KING" ||
		*hold.PayerSpellings[0].DateOfBirth != "1990-05-04" {
		t.Errorf("payer spellings = %+v, want the one the Claim was filed with", hold.PayerSpellings)
	}
	spelled := func() int {
		return testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM eligibility_checks WHERE reported_last_name IS NOT NULL OR reported_date_of_birth IS NOT NULL`)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(plan_name) FROM eligibility_checks`); n != 0 {
		t.Errorf("%d checks keep the payer's words for the plan, want none", n)
	}
	if n := spelled(); n != 1 {
		t.Errorf("%d checks keep a spelling under the hold, want 1", n)
	}
	e.finish(time.Date(2033, 1, 2, 17, 0, 0, 0, time.UTC))
	if n := spelled(); n != 0 {
		t.Errorf("%d checks keep a spelling after the hold, want none", n)
	}
}
