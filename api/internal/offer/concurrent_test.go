package offer_test

import (
	"net/http"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// raceOffers sends body from two Staff members at once. It holds the
// Engagement's row, which an Offer needs only after its own row is written,
// so the first is stopped with its Offer made and not committed, and the
// second meets that Offer.
func (f fixture) raceOffers(t *testing.T, body offer.CreateRequest) []response {
	t.Helper()
	testdb.SeedStaffAtPractice(t, f.db, f.practiceID, "uid-admin", []string{adminRole}, employeeType)
	sessions := []string{f.ownerSession, seedSessionFor(t, f.db, "uid-admin")}
	f.db.OptOutOfOneConnectionPool("the two Offers overlap on purpose, each on its own connection")
	// jscpd:ignore-start -- the holding transaction each concurrency test opens over the row its own acts meet on
	held, err := f.db.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatalf("begin the holding transaction: %v", err)
	}
	defer func() { _ = held.Rollback() }()
	// jscpd:ignore-end
	if _, err := held.ExecContext(t.Context(), `SELECT 1 FROM engagements WHERE id = $1 FOR UPDATE`, f.engagementID); err != nil {
		t.Fatalf("hold the Engagement: %v", err)
	}
	answers := make([]chan response, len(sessions))
	for i, session := range sessions {
		answers[i] = make(chan response, 1)
		go func() {
			defer close(answers[i])
			resp := reqtest.Do(t, http.MethodPost, f.offersURL(), reqtest.Session(session), reqtest.JSON(body), reqtest.Header("Idempotency-Key", "key-"+session))
			defer func() { _ = resp.Body.Close() }()
			answers[i] <- response{status: resp.StatusCode, body: reqtest.ReadBody(t, resp)}
		}()
		awaitLockWaiters(t, f.db, i+1)
	}
	if err := held.Rollback(); err != nil {
		t.Fatalf("let the Engagement go: %v", err)
	}
	return []response{<-answers[0], <-answers[1]}
}

func awaitLockWaiters(t *testing.T, db *testdb.DB, want int) {
	t.Helper()
	waiting := 0
	for deadline := time.Now().Add(time.Minute); time.Now().Before(deadline); time.Sleep(5 * time.Millisecond) {
		if waiting = testdb.Scalar[int](t, db.Admin,
			`SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`); waiting == want {
			return
		}
	}
	t.Fatalf("requests waiting on a lock = %d, want %d", waiting, want)
}

// TestCreateHandler_TwoAtOnceToOneTarget is #4216: two Staff members make
// the same Offer at one moment. One is made, and the other is refused in the
// words a second open Offer always gets.
func TestCreateHandler_TwoAtOnceToOneTarget(t *testing.T) {
	fee := int64(45000)
	for name, target := range map[string]struct {
		body   func(f fixture) offer.CreateRequest
		lapsed bool
	}{
		"a Doula": {body: func(f fixture) offer.CreateRequest { return offerBody(f.doulaID, fee) }},
		"a Doula whose last Offer lapsed": {body: func(f fixture) offer.CreateRequest { return offerBody(f.doulaID, fee) },
			lapsed: true},
		"an email address": {body: func(fixture) offer.CreateRequest { return emailOfferBody(testAddress, &fee) }},
	} {
		t.Run(name, func(t *testing.T) {
			f := newFixture(t)
			body := target.body(f)
			if target.lapsed {
				expireOffer(t, f.db, f.makeOffer(t, body))
			}

			got := f.raceOffers(t, body)

			slices.SortFunc(got, func(a, b response) int { return a.status - b.status })
			expectStatus(t, got[0], http.StatusCreated)
			expectStatus(t, got[1], http.StatusConflict)
			later := do(t, http.MethodPost, f.offersURL(), f.ownerSession, body)
			expectStatus(t, later, http.StatusConflict)
			if string(got[1].body) != string(later.body) {
				t.Fatalf("refusal = %s, want the one a later Offer gets, %s", got[1].body, later.body)
			}
			if n := testdb.Scalar[int](t, f.db.Admin,
				`SELECT count(*) FROM engagement_offers WHERE engagement_id = $1 AND state = 'offered'`, f.engagementID); n != 1 {
				t.Fatalf("open Offers = %d, want 1", n)
			}
		})
	}
}
