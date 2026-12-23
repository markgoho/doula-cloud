package sealedread_test

import (
	"context"
	"database/sql"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/outbox"
	"doula-cloud/api/internal/sealedread"
	"doula-cloud/api/internal/testdb"
)

var noon = time.Date(2027, 3, 1, 12, 0, 0, 0, time.UTC)

type office struct {
	*testdb.DB
	practiceID, ownerID, doulaID, clientID string
}

func newOffice(t *testing.T) office {
	t.Helper()
	db := testdb.New(t)
	o := office{DB: db, practiceID: testdb.SeedPractice(t, db, "Reads Practice")}
	o.ownerID = testdb.SeedStaffAtPractice(t, db, o.practiceID, "reads-owner", []string{"owner"}, "employee")
	o.doulaID = testdb.SeedStaffAtPractice(t, db, o.practiceID, "reads-doula", []string{"doula"}, "employee")
	o.clientID = testdb.SeedNamedClient(t, db, o.practiceID, "Amara", "")
	return o
}

func at(t *testing.T, when time.Time) context.Context {
	t.Helper()
	return clock.Into(t.Context(), func() time.Time { return when })
}

func (o office) commit(t *testing.T, act func(tx *sql.Tx) error, session ...testdb.SessionVar) {
	t.Helper()
	tx := o.BeginAs(t, session...)
	defer func() { _ = tx.Rollback() }()
	if err := act(tx); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
}

func (o office) read(t *testing.T, staffID string, when time.Time, source sealedread.Source, fields ...sealedread.Field) {
	t.Helper()
	o.commit(t, func(tx *sql.Tx) error {
		return sealedread.Record(at(t, when), tx, sealedread.Read{ClientID: o.clientID, Source: source, Fields: fields})
	}, testdb.Practice(o.practiceID), testdb.Staff(staffID))
}

func (o office) count(t *testing.T) int {
	t.Helper()
	return testdb.Scalar[int](t, o.Admin, `SELECT count(*) FROM sealed_reads`)
}

func TestRecord_EveryFieldAndSourceIsOneTheTableTakes(t *testing.T) {
	o := newOffice(t)
	for _, source := range []sealedread.Source{sealedread.Notes, sealedread.Payer, sealedread.EligibilityCheck, sealedread.ClaimToPayer,
		sealedread.HeldRecords, sealedread.Activity, sealedread.Archive} {
		o.read(t, o.doulaID, noon, source, sealedread.Fields()...)
	}
	if n := o.count(t); n != 7 {
		t.Errorf("rows = %d, want one for each source", n)
	}
}

func TestRecord_NothingReadWritesNothingAndAFailureIsReturned(t *testing.T) {
	o := newOffice(t)
	o.commit(t, func(tx *sql.Tx) error { return sealedread.Record(t.Context(), tx) }, testdb.Practice(o.practiceID))
	if n := o.count(t); n != 0 {
		t.Errorf("rows = %d, want none", n)
	}
	tx := o.BeginAs(t, testdb.Practice(o.practiceID))
	defer func() { _ = tx.Rollback() }()
	if err := sealedread.Record(t.Context(), tx, sealedread.Read{ClientID: o.clientID, Source: sealedread.Payer}); err == nil {
		t.Error("a read that names no field was recorded")
	}
}

func TestRecord_AnActivityListIsOneRowADayForAReaderAClientAndAFieldSet(t *testing.T) {
	o := newOffice(t)
	for range 3 {
		o.read(t, o.doulaID, noon, sealedread.Activity, sealedread.PayerName, sealedread.PayerDates, sealedread.PayerName)
	}
	o.read(t, o.doulaID, noon.Add(time.Hour), sealedread.Activity, sealedread.PayerDates, sealedread.PayerName)
	if n := o.count(t); n != 1 {
		t.Fatalf("rows after one day of scrolling = %d, want 1", n)
	}
	o.read(t, o.ownerID, noon, sealedread.Activity, sealedread.PayerName, sealedread.PayerDates)
	o.read(t, o.doulaID, noon, sealedread.Activity, sealedread.PaperClaim)
	o.read(t, o.doulaID, noon.AddDate(0, 0, 1), sealedread.Activity, sealedread.PayerName, sealedread.PayerDates)
	o.read(t, o.doulaID, noon, sealedread.Payer, sealedread.MemberID)
	o.read(t, o.doulaID, noon, sealedread.Payer, sealedread.MemberID)
	if n := o.count(t); n != 6 {
		t.Errorf("rows = %d, want another reader, field set and day, and each time the Payer was opened", n)
	}
}

func TestSealedReads_OnlyAnOwnerReadsThemAndNobodyWritesForSomeoneElseOrChangesOne(t *testing.T) {
	o := newOffice(t)
	o.read(t, o.doulaID, noon, sealedread.Payer, sealedread.MemberID)
	other := testdb.SeedPractice(t, o.DB, "Another Practice")
	otherOwner := testdb.SeedStaffAtPractice(t, o.DB, other, "reads-other-owner", []string{"owner"}, "employee")

	for who, tc := range map[string]struct {
		practiceID, staffID string
		want                int
	}{
		"the Owner":                  {o.practiceID, o.ownerID, 1},
		"the Doula who read":         {o.practiceID, o.doulaID, 0},
		"another Practice's Owner":   {other, otherOwner, 0},
		"DoulaCloud's own worker":    {o.practiceID, "", 0},
		"that Owner in this one too": {o.practiceID, otherOwner, 0},
	} {
		tx := o.BeginAs(t, testdb.Practice(tc.practiceID), testdb.Staff(tc.staffID))
		if n := testdb.Scalar[int](t, tx, `SELECT count(*) FROM sealed_reads`); n != tc.want {
			t.Errorf("%s sees %d rows, want %d", who, n, tc.want)
		}
		_ = tx.Rollback()
	}

	for what, query := range map[string]string{
		"a read put on another person": `INSERT INTO sealed_reads (practice_id, client_id, staff_id, read_at, source, fields)
		                                 SELECT practice_id, client_id, '` + o.ownerID + `', read_at, source, fields FROM (VALUES ('` + o.practiceID + `'::uuid, '` + o.clientID + `'::uuid, now(), 'payer', ARRAY['sex'])) v(practice_id, client_id, read_at, source, fields)`,
		"a changed row": `UPDATE sealed_reads SET read_at = now()`,
		"a deleted row": `DELETE FROM sealed_reads`,
	} {
		tx := o.BeginAs(t, testdb.Practice(o.practiceID), testdb.Staff(o.doulaID))
		if _, err := tx.ExecContext(t.Context(), query); err == nil {
			t.Errorf("%s was allowed", what)
		}
		_ = tx.Rollback()
	}
}

func TestSweeper_DeletesWhatIsPastSixYearsAndOnlyOnTheDrain(t *testing.T) {
	o := newOffice(t)
	o.read(t, o.doulaID, noon, sealedread.Payer, sealedread.MemberID)
	o.read(t, o.doulaID, noon.AddDate(0, 0, 2), sealedread.Payer, sealedread.Sex)
	sixYearsAndADay := at(t, noon.AddDate(sealedread.RetentionYears, 0, 1))

	tx := o.BeginAs(t, testdb.Practice(o.practiceID), testdb.Staff(o.ownerID))
	if err := (sealedread.Sweeper{}).ProcessPending(sixYearsAndADay, tx); err == nil {
		t.Error("an Owner's request swept the record of reads")
	}
	_ = tx.Rollback()

	o.commit(t, func(tx *sql.Tx) error { return sealedread.Sweeper{}.ProcessPending(sixYearsAndADay, tx) },
		testdb.SessionVar{Name: outbox.NotificationDoor, Value: "true"})
	if left := testdb.Column[string](t, o.Admin, `SELECT array_to_string(fields, ',') FROM sealed_reads`); !slices.Equal(left, []string{"sex"}) {
		t.Errorf("rows left = %v, want the one inside six years", left)
	}
}
