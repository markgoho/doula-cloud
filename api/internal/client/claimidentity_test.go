package client_test

import (
	"net/http"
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
