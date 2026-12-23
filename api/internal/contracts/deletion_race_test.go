package contracts_test

import (
	"database/sql"
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/practicedeletion"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// The outbox keeps a failure for a retry, so a deadlock here shows only as a
// Practice left standing.
func (e *raceEnv) finalDeletion() act {
	return func() raceAnswer {
		w := practicedeletion.Worker{Sender: &mail.FakeSender{}, Now: time.Now, AppBaseURL: "https://app.example.test", From: "a@b.test", ReplyTo: "support@b.test"}
		e.DB.RunAsWorker(e.T, w.ProcessPending)
		return raceAnswer{status: http.StatusOK}
	}
}

// A Practice waiting for its deletion refuses every Staff act, so an act meets
// the final deletion only when it was admitted before: here, while the
// deletion's own request has not committed.
func (e *raceEnv) asDeletionComesDue(held *sql.Tx) error {
	_, err := held.ExecContext(e.T.Context(),
		`UPDATE practices SET deletion_requested_at = now() - interval '31 days', deletion_requested_by = $2, deletion_finalize_at = now() - interval '1 day'
		  WHERE id = (SELECT id FROM practices WHERE id = $1 FOR UPDATE)`, e.Practice.ID, e.Staff.ID)
	return err //nolint:wrapcheck // raceBehind says what failed
}

// Erasure writes a Contract only where it holds merge field values.
func (e *raceEnv) seedSignedWithValues() {
	e.T.Helper()
	seedSignedContract(e.T, e.DB, e.Engagement.ID)
	e.Exec(`UPDATE contracts SET merge_field_values = '{"client_name":"Jamie"}' WHERE engagement_id = $1`, e.Engagement.ID)
}

func (e *raceEnv) drafts() act { return e.act(http.MethodPost, e.contractURL(""), e.as) }

func (e *raceEnv) requireNoDraft() {
	e.T.Helper()
	if n := testdb.Scalar[int](e.T, e.DB.Admin, `SELECT count(*) FROM contracts WHERE status = 'draft' OR merge_field_values <> '{}'`); n != 0 {
		e.T.Errorf("Contracts still a Draft or holding merge values = %d, want none", n)
	}
}

func TestCreate_AgainstAnErasure(t *testing.T) {
	const holdClient = `SELECT 1 FROM clients WHERE id = (SELECT client_id FROM engagements WHERE id = $1) FOR UPDATE`
	for _, erasedFirst := range []bool{false, true} {
		t.Run(fmt.Sprintf("erased first %t", erasedFirst), func(t *testing.T) {
			e := newRaceEnv(t)
			e.readyToDraft(mergeFieldProse)
			acts := []act{e.drafts(), e.erases()}
			want := http.StatusCreated
			if erasedFirst {
				slices.Reverse(acts)
				want = http.StatusConflict
			}

			got := e.race(holdClient, acts...)

			if erasedFirst {
				slices.Reverse(got)
			}
			if got[0].status != want || got[1].status != http.StatusOK {
				t.Errorf("create = %s, Erasure = %s, want %d and 200", got[0], got[1], want)
			}
			e.requireNoDraft()
		})
	}
}

func TestActs_AgainstThePracticesFinalDeletion(t *testing.T) {
	draft := func(e *raceEnv) { e.seedFilledDraft() }
	for _, tc := range []struct {
		name         string
		seed         func(e *raceEnv)
		act          func(e *raceEnv) act
		want         int
		afterDeleted int
	}{
		{"create", func(e *raceEnv) { e.readyToDraft(mergeFieldProse) }, (*raceEnv).drafts, http.StatusCreated, http.StatusConflict},
		{"send", draft, func(e *raceEnv) act { return e.sends(e.as) }, http.StatusOK, http.StatusConflict},
		{"edit", draft, func(e *raceEnv) act {
			return e.act(http.MethodPut, e.contractURL(""), e.as, reqtest.RawJSON([]byte(`{"values":{"client_name":"New Name"}}`)))
		}, http.StatusOK, http.StatusConflict},
		{"amount", draft, func(e *raceEnv) act {
			return e.act(http.MethodPut, e.amountURL(), e.as, amounting(changedPriceCents))
		}, http.StatusOK, http.StatusConflict},
		{"void", (*raceEnv).seedSignedWithValues, func(e *raceEnv) act { return e.voids(e.as) }, http.StatusOK, http.StatusOK},
		{"signature", func(e *raceEnv) { e.seedContract(statusSent) }, (*raceEnv).firstSigns, http.StatusOK, http.StatusConflict},
		{"void request", (*raceEnv).seedSignedWithValues, (*raceEnv).asksForAVoid, http.StatusCreated, http.StatusCreated},
		{"an Invoice", (*raceEnv).seedSignedWithValues, (*raceEnv).raisesOne, http.StatusCreated, http.StatusConflict},
		{"a payment schedule", (*raceEnv).seedSignedWithValues, (*raceEnv).raisesASchedule, http.StatusCreated, http.StatusConflict},
	} {
		for _, deletedFirst := range []bool{false, true} {
			t.Run(fmt.Sprintf("%s, deleted first %t", tc.name, deletedFirst), func(t *testing.T) {
				e := newRaceEnv(t)
				tc.seed(e)
				e.Exec(`INSERT INTO practice_deletion_outbox (practice_id, act, next_attempt_at) VALUES ($1, 'finalize', now() - interval '1 minute')`, e.Practice.ID)
				acts := []act{tc.act(e), e.finalDeletion()}
				want := tc.want
				if deletedFirst {
					slices.Reverse(acts)
					want = tc.afterDeleted
				}

				got := e.raceBehind(e.asDeletionComesDue, acts...)

				if deletedFirst {
					slices.Reverse(got)
				}
				if got[0].status != want {
					t.Errorf("act = %s, want %d", got[0], want)
				}
				if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM practices WHERE id = $1 AND deleted_at IS NOT NULL`, e.Practice.ID); n != 1 {
					t.Errorf("the final deletion did not finish: %s", testdb.Scalar[string](t, e.DB.Admin,
						`SELECT COALESCE(last_error, '') FROM practice_deletion_outbox WHERE practice_id = $1`, e.Practice.ID))
				}
				e.requireNoDraft()
			})
		}
	}
}
