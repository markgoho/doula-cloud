package activityopen_test

import (
	"encoding/json/v2"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activityopen"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/sealedread"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const (
	sealedMemberID = "ZZ99999Z"
	sealedReason   = "sentinel reason text"
	keyMemberID    = "memberId"
	keyKind        = "kind"
)

// sealed writes one entry as the product writes a sealed one and reads it back.
func (b book) sealed(t *testing.T, action activity.EngagementAction, diff map[string]any) activityopen.Entry {
	t.Helper()
	tx := b.db.BeginAs(t, testdb.Practice(b.practiceID))
	defer func() { _ = tx.Rollback() }()
	if err := engagement.RecordSealedFact(t.Context(), tx, b.practiceID, b.engagementID, activity.StaffActor(b.ownerID), action, diff); err != nil {
		t.Fatal(err)
	}
	var stored string
	if err := tx.QueryRowContext(t.Context(), `SELECT diff::text FROM activity WHERE subject_id = $1 AND action = $2 AND diff ? 'enc' LIMIT 1`, b.engagementID, action).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	return activityopen.Entry{SubjectKind: activity.SubjectEngagement, SubjectID: b.engagementID, Action: string(action), Diff: []byte(stored)}
}

func (b book) sealedClaim(t *testing.T, action activity.EngagementAction) activityopen.Entry {
	t.Helper()
	return b.sealed(t, action, map[string]any{activity.DiffKeyClaimID: b.claim, keyMemberID: sealedMemberID, "reason": sealedReason})
}

func (b book) sealedPayer(t *testing.T) activityopen.Entry {
	t.Helper()
	return b.sealed(t, activity.ActionPayerRecorded, map[string]any{keyAfter: map[string]any{keyKind: "tricare", keyMemberID: sealedMemberID, "effectiveFrom": "2027-01-01"}})
}

// merge absorbs the Engagement's current Client into a new record, as a merge does.
func (b book) merge(t *testing.T, name string) (survivorID string) {
	t.Helper()
	absorbedID := testdb.Scalar[string](t, b.db.Admin, `SELECT client_id FROM engagements WHERE id = $1`, b.engagementID)
	survivorID = testdb.SeedNamedClient(t, b.db, b.practiceID, name, "")
	for _, q := range []string{
		`UPDATE clients SET merged_into = $1, merged_at = now() WHERE id = $2`,
		`UPDATE engagements SET client_id = $1 WHERE client_id = $2`,
	} {
		if _, err := b.db.Admin.ExecContext(t.Context(), q, survivorID, absorbedID); err != nil {
			t.Fatal(err)
		}
	}
	return survivorID
}

func TestResolve_ASealedClaimEntryOpensItsClaimAndCarriesNothingElse(t *testing.T) {
	b := newBook(t)
	entries := make([]activityopen.Entry, len(testdb.SealedClaimActions))
	for i, action := range testdb.SealedClaimActions {
		entries[i] = b.sealedClaim(t, action)
	}
	want := activityopen.Opens{Kind: activity.TargetClaim, EngagementID: b.engagementID, ClaimID: b.claim}
	for i, s := range b.resolve(t, owner(b), entries...) {
		if s.Opens == nil || *s.Opens != want || s.Detail != nil {
			t.Errorf("%s: opens %+v, says %+v, want the Claim alone", entries[i].Action, s.Opens, s.Detail)
		}
	}
	for i, s := range b.resolve(t, staffauth.NewReader(b.memberID, nil, employee), entries...) {
		if s.Opens != nil || s.Detail != nil {
			t.Errorf("%s: whoever may not read the Claim gets %+v, %+v", entries[i].Action, s.Opens, s.Detail)
		}
	}
}

func TestResolve_SealedEntriesStillOpenAfterTwoMergesAndNotAfterErasure(t *testing.T) {
	b := newBook(t)
	first := []activityopen.Entry{b.sealedPayer(t), b.sealedClaim(t, activity.ActionClaimSubmitted)}
	b.merge(t, "Second Record")
	second := b.sealedClaim(t, activity.ActionClaimVoided)
	survivorID := b.merge(t, "Third Record")
	entries := []activityopen.Entry{first[0], first[1], second}

	said := b.resolve(t, owner(b), entries...)
	requireDetail(t, said[0], `{"kind":"payer","values":{"effectiveFrom":"2027-01-01","payer":"TRICARE"}}`)
	for _, i := range []int{1, 2} {
		if said[i].Opens == nil || said[i].Opens.ClaimID != b.claim {
			t.Errorf("%s: opens %+v, want the Claim", entries[i].Action, said[i].Opens)
		}
	}

	tx := b.db.BeginAs(t, testdb.Practice(b.practiceID), testdb.Staff(b.ownerID))
	if _, err := client.Erase(t.Context(), tx, b.practiceID, survivorID, activity.StaffActor(b.ownerID), time.Date(2027, 1, 2, 0, 0, 0, 0, time.UTC)); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if keys := testdb.Scalar[int](t, b.db.Admin, `SELECT count(*) FROM client_data_keys`); keys != 0 {
		t.Errorf("%d data keys outlive the erasure", keys)
	}
	after, err := json.Marshal(b.resolve(t, owner(b), entries...))
	if err != nil {
		t.Fatal(err)
	}
	for _, leak := range []string{b.claim, "TRICARE", sealedMemberID} {
		if strings.Contains(string(after), leak) {
			t.Errorf("after erasure the entries still say %q: %s", leak, after)
		}
	}
}

func TestResolve_APageOfSealedEntriesReadsTheKeysOnce(t *testing.T) {
	b := newBook(t)
	one := []activityopen.Entry{b.sealedPayer(t)}
	b.merge(t, "Second Record")
	many := append([]activityopen.Entry{}, one...)
	for _, action := range testdb.SealedClaimActions {
		many = append(many, b.sealedClaim(t, action), b.sealedPayer(t))
	}

	scans := func(entries []activityopen.Entry) int {
		tx := b.db.BeginAs(t, testdb.Practice(b.practiceID))
		defer func() { _ = tx.Rollback() }()
		scanned := func() (n int) {
			if err := tx.QueryRowContext(t.Context(), `SELECT seq_scan + COALESCE(idx_scan, 0) FROM pg_stat_xact_user_tables WHERE relname = 'client_data_keys'`).Scan(&n); err != nil {
				t.Fatal(err)
			}
			return n
		}
		before := scanned()
		if _, err := activityopen.Resolve(t.Context(), tx, owner(b), entries); err != nil {
			t.Fatal(err)
		}
		return scanned() - before
	}
	if few, lots := scans(one), scans(many); few == 0 || few != lots {
		t.Errorf("client_data_keys was scanned %d times for 1 sealed entry and %d for %d", few, lots, len(many))
	}
}

func TestResolve_OpeningSealedEntriesIsOneReadOfTheRecordTheyAreOnNow(t *testing.T) {
	b := newBook(t)
	entries := []activityopen.Entry{b.sealedPayer(t), b.sealedPayer(t), b.sealedClaim(t, activity.ActionClaimSubmitted)}
	survivorID := b.merge(t, "Second Record")
	for range 2 {
		tx := b.db.BeginAs(t, testdb.Practice(b.practiceID), testdb.Staff(b.ownerID))
		if _, err := activityopen.Resolve(t.Context(), tx, owner(b), entries); err != nil {
			t.Fatal(err)
		}
		if err := tx.Commit(); err != nil {
			t.Fatal(err)
		}
	}
	got := testdb.Column[string](t, b.db.Admin, `SELECT client_id || ' ' || staff_id || ' ' || source || ' ' || array_to_string(fields, ',') FROM sealed_reads`)
	if want := survivorID + " " + b.ownerID + " activity payer,payer_dates"; len(got) != 1 || got[0] != want {
		t.Errorf("reads = %v, want one: %s", got, want)
	}
}

func TestResolve_OpeningACoverageCheckIsAReadOfItsOutcome(t *testing.T) {
	b := newBook(t)
	check := b.sealed(t, activity.ActionEligibilityChecked, map[string]any{"outcome": "covered", keyAfter: map[string]any{keyKind: "medicaid", keyMemberID: sealedMemberID}})
	tx := b.db.BeginAs(t, testdb.Practice(b.practiceID), testdb.Staff(b.ownerID))
	if _, err := activityopen.Resolve(t.Context(), tx, owner(b), []activityopen.Entry{check}); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if got := testdb.Scalar[string](t, b.db.Admin, `SELECT array_to_string(fields, ',') FROM sealed_reads`); got != string(sealedread.CoverageOutcome)+","+string(sealedread.PayerName) {
		t.Errorf("fields read = %s, want the outcome and the payer", got)
	}
}
