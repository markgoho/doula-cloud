package client_test

import (
	"database/sql"
	"encoding/json/v2"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// returned keeps a remittance, as received, naming the given patient control
// numbers.
func (e *eraseEnv) returned(transactionID string, pcns ...string) (fileID string) {
	e.T.Helper()
	type named struct{ PatientControlNumber string }
	contents := struct{ Claims []named }{}
	for _, pcn := range pcns {
		contents.Claims = append(contents.Claims, named{pcn})
	}
	encoded, err := json.Marshal(contents)
	if err != nil {
		e.T.Fatal(err)
	}
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO claim_files (practice_id, kind, transaction_id, received_at, contents, raw)
		 VALUES ($1, 'remittance', $2, now(), $3::jsonb, '\x7b7d') RETURNING id`, e.Practice.ID, transactionID, string(encoded))
}

// refusedByClearinghouse keeps the clearinghouse's own refusal of the number, as
// received.
func (e *eraseEnv) refusedByClearinghouse(pcn string) (fileID string) {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO claim_files (practice_id, kind, transaction_id, received_at, contents, raw)
		 VALUES ($1, 'acknowledgment', '277-' || $2::text, now(), jsonb_build_object('patientControlNumber', $2::text, 'fromClearinghouse', true, 'rejected', true), '\x7b7d') RETURNING id`, e.Practice.ID, pcn)
}

func (e *eraseEnv) requireFile(fileID string, wantErasedAt *time.Time) {
	e.T.Helper()
	if got := testdb.Scalar[*time.Time](e.T, e.DB.Admin, `SELECT raw_erased_at FROM claim_files WHERE id = $1`, fileID); (got == nil) != (wantErasedAt == nil) ||
		got != nil && !got.Equal(*wantErasedAt) {
		e.T.Errorf("file %s erased at %v, want %v", fileID, got, wantErasedAt)
	}
	if kept := testdb.Scalar[bool](e.T, e.DB.Admin, `SELECT raw IS NOT NULL FROM claim_files WHERE id = $1`, fileID); kept != (wantErasedAt == nil) {
		e.T.Errorf("file %s as received is kept = %v, want %v", fileID, kept, wantErasedAt == nil)
	}
	if named := testdb.Scalar[int](e.T, e.DB.Admin, `SELECT cardinality(claim_file_control_numbers(contents)) FROM claim_files WHERE id = $1`, fileID); named == 0 {
		e.T.Errorf("file %s lost what DoulaCloud read from it", fileID)
	}
}

func (e *eraseEnv) countedFiles(action string) int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT COALESCE((diff ->> 'claimFiles')::int, 0) FROM activity WHERE subject_id = $1 AND action = $2`, e.ClientID, action)
}

func TestErase_AReturnedFileIsKeptUnderTheHoldAndErasedWhenAnOwnerFinishes(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)))
	e.submitClaim("2026-12-10", "accepted")
	hers := e.returned("835-hers", " pcn3479 ")
	shared := e.returned("835-shared", "PCN3479", "SOMEONEELSE")
	unrelated := e.returned("835-unrelated", "SOMEONEELSE")

	e.erase()

	for _, id := range []string{hers, shared, unrelated} {
		e.requireFile(id, nil)
	}
	if n := e.countedFiles("erased"); n != 0 {
		t.Errorf("the Erasure says it emptied %d files its hold covers", n)
	}

	end := time.Date(2032, 12, 10, 12, 0, 0, 0, time.UTC)
	e.MoveClockTo(end)
	e.requireFile(hers, nil)
	reqtest.ExpectStatus(t, http.MethodPost, e.holdURL()+"/finish", http.StatusOK, e.As(e.Staff))

	e.requireFile(hers, &end)
	e.requireFile(shared, &end)
	e.requireFile(unrelated, nil)
	if n := e.countedFiles("erasure_finished"); n != 2 {
		t.Errorf("erasure_finished counts %d files, want 2", n)
	}
}

func TestErase_AReturnedFileNoHoldCoversIsErasedWithTheClient(t *testing.T) {
	now := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	e := newEraseEnv(t, fixture.At(now))
	e.submitClaim("", "not_sent")
	unheld := e.refusedByClearinghouse("PCN3479")

	e.erase()

	e.requireFile(unheld, &now)
	if n := e.countedFiles("erased"); n != 1 {
		t.Errorf("the Erasure counts %d files, want 1", n)
	}
}

func TestErase_AnotherClaimOfTheClientsKeepsTheFileItSharesUnderItsHold(t *testing.T) {
	now := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	e := newEraseEnv(t, fixture.At(now))
	e.submitClaim("2026-12-10", "accepted")
	mustExec(t, e.DB.Admin,
		`WITH c AS (INSERT INTO claims (practice_id, engagement_id) SELECT practice_id, engagement_id FROM claims RETURNING id, practice_id)
		 INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number) SELECT practice_id, id, 1, '1', 'UNHELD' FROM c`)
	unheld := e.refusedByClearinghouse("UNHELD")
	shared := e.returned("835-both", "UNHELD", "PCN3479")

	e.erase()

	e.requireFile(unheld, &now)
	e.requireFile(shared, nil)
}

func (e *eraseEnv) inTx(act func(tx *sql.Tx)) {
	e.T.Helper()
	tx, err := e.DB.Admin.BeginTx(e.T.Context(), nil)
	if err != nil {
		e.T.Fatal(err)
	}
	defer func() { _ = tx.Rollback() }()
	act(tx)
	if err := tx.Commit(); err != nil {
		e.T.Fatal(err)
	}
}

func TestEraseArrivedClaimFile_EmptiesOnlyAFileOfAnErasedClientWithNoOpenHold(t *testing.T) {
	now := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	e := newEraseEnv(t, fixture.At(now))
	e.submitClaim("", "not_sent")
	arrive := func(fileID string) (erased bool) {
		e.inTx(func(tx *sql.Tx) {
			var err error
			if erased, err = client.EraseArrivedClaimFile(t.Context(), tx, fileID, now); err != nil {
				t.Fatal(err)
			}
		})
		return erased
	}

	live := e.refusedByClearinghouse("PCN3479")
	if arrive(live) {
		t.Error("a file of a Client who was not erased was emptied")
	}
	e.requireFile(live, nil)

	e.erase()

	late := e.returned("835-late", "PCN3479")
	if !arrive(late) {
		t.Error("a file that arrived for an erased Client is still kept as received")
	}
	e.requireFile(late, &now)
}

func TestEraseClaimFilesOfPractice_EmptiesEveryFileOfThatPracticeOnce(t *testing.T) {
	now := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	e := newEraseEnv(t, fixture.At(now))
	first, second := e.returned("835-1", "A"), e.returned("835-2", "B")
	for _, want := range []int{2, 0} {
		e.inTx(func(tx *sql.Tx) {
			if n, err := client.EraseClaimFilesOfPractice(t.Context(), tx, e.Practice.ID, now); err != nil || n != want {
				t.Errorf("emptied %d files, err %v, want %d", n, err, want)
			}
		})
	}
	e.requireFile(first, &now)
	e.requireFile(second, &now)
}

func TestErase_TheWordsAboutAnotherClientsClaimStayInARemittanceTheyShare(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)))
	e.submitClaim("2026-12-10", "accepted")
	mustExec(t, e.DB.Admin, `INSERT INTO claim_files (practice_id, kind, transaction_id, received_at, contents) VALUES ($1, 'remittance', '835-words', now(),
	        '{"Claims": [{"PatientControlNumber": " pcn3479", "PaidCents": 5, "Adjustments": [{"ReasonCode": "45", "Description": "hers"}]},
	                     {"PatientControlNumber": "SOMEONEELSE", "Adjustments": [{"ReasonCode": "45", "Description": "theirs"}]}]}')`, e.Practice.ID)

	e.erase()
	e.finish(time.Date(2033, 1, 2, 17, 0, 0, 0, time.UTC))

	want := `{"Claims": [{"PaidCents": 5, "Adjustments": [{"ReasonCode": "45"}], "PatientControlNumber": " pcn3479"}, ` +
		`{"Adjustments": [{"ReasonCode": "45", "Description": "theirs"}], "PatientControlNumber": "SOMEONEELSE"}]}`
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT contents::text FROM claim_files WHERE transaction_id = '835-words'`); got != want {
		t.Errorf("contents = %s, want %s", got, want)
	}
}

func TestEraseArrivedPayerWords_EmptiesOnlyAClaimOfAnErasedClientThatNothingHolds(t *testing.T) {
	const held, refused = "accepted", "not_sent"
	for _, tc := range []struct {
		name, outcome string
		erased        bool
		want          string
	}{
		{"a Client who was not erased", refused, false, `["Lovelace"]`},
		{"a Claim under a hold", held, true, `["Lovelace"]`},
		{"a Claim nothing holds", refused, true, `[]`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e := newEraseEnv(t, fixture.At(time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)))
			e.submitClaim("", tc.outcome)
			if tc.erased {
				e.erase()
			}
			mustExec(t, e.DB.Admin, `UPDATE claim_submissions SET problems = '["Lovelace"]'`)
			claimID := testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM claims`)

			e.inTx(func(tx *sql.Tx) {
				if err := client.EraseArrivedPayerWords(t.Context(), tx, claimID); err != nil {
					t.Fatal(err)
				}
			})

			if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT problems::text FROM claim_submissions`); got != tc.want {
				t.Errorf("problems = %s, want %s", got, tc.want)
			}
		})
	}
}
