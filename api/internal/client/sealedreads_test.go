package client_test

import (
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/sealedread"
	"doula-cloud/api/internal/testdb"
)

const sealedNoteWords = "Afraid of needles since childhood"

func (e *eraseEnv) reads(as reqtest.Option, query string) client.SealedReadsPage {
	e.T.Helper()
	return reqtest.Expect[client.SealedReadsPage](e.T, http.MethodGet, e.clientURL(e.ClientID, "/sealed-reads"+query), http.StatusOK, as)
}

func TestSealedReads_AnOwnerSeesWhoReadWhichFieldsAndWhenEvenAfterTheErasure(t *testing.T) {
	first := time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)
	e := newEraseEnv(t, fixture.At(first))
	periodID := e.submitClaim("2026-12-10", "accepted")
	doula := e.Colleague(fixture.Doula())
	reqtest.ExpectStatus(t, http.MethodPost, e.clientURL(e.ClientID, "/notes"), http.StatusCreated, e.As(doula),
		reqtest.JSON(client.NoteRequest{Body: sealedNoteWords}), reqtest.Header("Idempotency-Key", "sealed-reads-note"))
	claimID := testdb.Scalar[string](t, e.DB.Admin, `SELECT id::text FROM claims`)
	tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID))
	if _, err := client.ReadClaimIdentity(t.Context(), tx, claimID, periodID); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	mustExec(t, e.DB.Admin, `UPDATE sealed_reads SET read_at = $1 WHERE source = 'claim_to_payer'`, first.Add(time.Hour))

	e.erase()
	opened := first.AddDate(0, 0, 1)
	e.MoveClockTo(opened)
	owner := e.As(e.Staff)
	reqtest.ExpectStatus(t, http.MethodGet, e.holdURL(), http.StatusOK, owner)

	got := e.reads(owner, "")
	if len(got.Items) != 3 || got.HasMore || got.NextCursor != nil {
		t.Fatalf("reads = %+v, want the held records, the Claim and the note", got)
	}
	held, claimed, noted := got.Items[0], got.Items[1], got.Items[2]
	if held.Source != sealedread.HeldRecords || held.ReaderStaffID != e.Staff.ID || held.ReaderName != e.Staff.Name || !held.At.Equal(opened) ||
		!slices.Contains(held.Fields, sealedread.MemberID) || !slices.Contains(held.Fields, sealedread.Address) {
		t.Errorf("held records read = %+v", held)
	}
	if claimed.Source != sealedread.ClaimToPayer || claimed.ReaderStaffID != "" || claimed.ReaderName != activity.SystemActorName || claimed.ClaimID == nil || *claimed.ClaimID != claimID {
		t.Errorf("Claim read = %+v, want DoulaCloud's own, naming the Claim", claimed)
	}
	if noted.Source != sealedread.Notes || noted.ReaderStaffID != doula.ID || !slices.Equal(noted.Fields, []sealedread.Field{sealedread.Note}) {
		t.Errorf("note read = %+v", noted)
	}

	byMemberID := e.reads(owner, "?field=member_id")
	if len(byMemberID.Items) != 2 || byMemberID.Items[0].ID != held.ID || byMemberID.Items[1].ID != claimed.ID {
		t.Errorf("reads of the member ID = %+v, want the held records and the Claim", byMemberID.Items)
	}

	rows := strings.Join(testdb.Column[string](t, e.DB.Admin, `SELECT s::text FROM sealed_reads s`), "\n")
	for _, value := range []string{memberID, sealedNoteWords, givenAda} {
		if strings.Contains(rows, value) {
			t.Errorf("the record of reads holds the value %q", value)
		}
	}
}

func TestSealedReads_ActingOnAHoldIsNotAReadUntilItsValuesAreShown(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)))
	e.submitClaim("2026-12-10", "accepted")
	e.erase()

	reqtest.ExpectStatus(t, http.MethodPost, e.holdURL()+"/told", http.StatusOK, e.SignedIn)
	if n := len(e.reads(e.SignedIn, "").Items); n != 1 {
		t.Errorf("reads after one act that shows the held records = %d, want 1", n)
	}
	e.refuseFinish(time.Date(2026, 12, 16, 12, 0, 0, 0, time.UTC), "2032")
	if n := len(e.reads(e.As(e.Staff), "").Items); n != 1 {
		t.Errorf("reads after a refusal = %d, want 1 still", n)
	}
}

func TestSealedReads_ThirtyAPageNewestFirstWithTheJoinedRecords(t *testing.T) {
	e := newEraseEnv(t)
	absorbed := fixture.Client(t, e.DB, e.Practice)
	mustExec(t, e.DB.Admin,
		`INSERT INTO sealed_reads (practice_id, client_id, staff_id, read_at, source, fields)
		 SELECT $1, CASE WHEN n = 31 THEN $2::uuid ELSE $3::uuid END, $4, '2027-01-01T00:00:00Z'::timestamptz - n * interval '1 minute', 'payer', ARRAY['member_id'] FROM generate_series(1, 31) n`,
		e.Practice.ID, absorbed.ID, e.ClientID, e.Staff.ID)
	fixture.MergeClient(t, e.DB, absorbed.ID, e.ClientID)

	first := e.reads(e.SignedIn, "")
	if len(first.Items) != 30 || !first.HasMore || first.NextCursor == nil || !first.Items[0].At.After(first.Items[29].At) {
		t.Fatalf("first page = %d items, more %t", len(first.Items), first.HasMore)
	}
	if last := first.Items[29]; *first.NextCursor != pagecursor.Encode(last.At, last.ID) {
		t.Errorf("cursor = %q, want the read's instant and id alone", *first.NextCursor)
	}
	second := e.reads(e.SignedIn, "?cursor="+url.QueryEscape(*first.NextCursor))
	if len(second.Items) != 1 || second.HasMore || !second.Items[0].At.Before(first.Items[29].At) {
		t.Fatalf("second page = %+v, want the joined record's one", second)
	}
}

func TestSealedReads_RefusesEveryoneButAnOwnerAndAFieldThatIsNotOne(t *testing.T) {
	e := newEraseEnv(t)
	address := e.clientURL(e.ClientID, "/sealed-reads")
	for _, role := range []fixture.StaffOption{fixture.Admin(), fixture.Doula()} {
		reqtest.ExpectStatus(t, http.MethodGet, address, http.StatusForbidden, e.As(e.Colleague(role)))
	}
	if refused := reqtest.Expect[apierr.APIError](t, http.MethodGet, address+"?field=diagnosis", http.StatusBadRequest, e.SignedIn); refused.Details["field"] == "" {
		t.Errorf("refusal = %+v, want it to name the field", refused)
	}
	reqtest.ExpectStatus(t, http.MethodGet, address+"?cursor=nonsense", http.StatusBadRequest, e.SignedIn)
}
