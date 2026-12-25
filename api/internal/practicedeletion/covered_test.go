package practicedeletion_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/mail"
	"doula-cloud/api/internal/practicedeletion"
	"doula-cloud/api/internal/testdb"
)

// acceptBAA makes practiceID covered: an Owner accepts the business associate
// agreement (#4696).
func acceptBAA(t *testing.T, db *testdb.DB, practiceID, staffID string) {
	t.Helper()
	testdb.SeedActivity(t, db, practiceID, activity.SubjectPractice, practiceID, string(activity.ActionBAAAccepted), activity.StaffActor(staffID))
}

// careOf puts a finished birth, its Contract and a Visit at practiceID, and
// answers for what is left of them as one line.
func careOf(t *testing.T, db *testdb.DB, practiceID, staffID string) (left func() string) {
	t.Helper()
	_, engagementID := testdb.SeedEngagement(t, db, practiceID)
	for _, write := range []string{
		`UPDATE engagements SET status = 'completed', ending_reason = (enum_first(NULL::engagement_ending_reason)), birth_outcome = 'live_birth', pregnancy_ended_on = '2026-05-01',
		        due_date = '2026-05-03', babies = 2, babies_born_alive = 1, ending_note = 'Twins, early' WHERE id = $1`,
		`INSERT INTO contracts (engagement_id, prose, amount_cents, status, sent_at, signed_at, signer_full_name, signer_ip, signed_pdf_object_path)
		 VALUES ($1, 'Care for Ada', 150000, 'signed', now(), now(), 'Ada Lovelace', '192.0.2.1', 'contracts/x/signed.pdf')`,
		`INSERT INTO invoices (practice_id, contract_id, amount_cents, currency, reference, due_at, status, paid_at, billing_mode)
		 SELECT e.practice_id, c.id, 150000, 'usd', 'INV-0001', now(), 'paid', now(), 'by_hand' FROM contracts c JOIN engagements e ON e.id = c.engagement_id WHERE e.id = $1`,
	} {
		if _, err := db.Admin.ExecContext(t.Context(), write, engagementID); err != nil {
			t.Fatalf("%v\n%s", err, write)
		}
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO visits (engagement_id, staff_id, notes) VALUES ($1, $2, 'Slept badly')`, engagementID, staffID); err != nil {
		t.Fatal(err)
	}
	testdb.SeedActivityWithDiff(t, db, practiceID, activity.SubjectEngagement, engagementID, "birth_outcome_recorded",
		activity.StaffActor(staffID), []byte(`{"after":"live_birth"}`))
	return func() string {
		t.Helper()
		return testdb.Scalar[string](t, db.Admin,
			`SELECT concat_ws(' | ', e.status, e.birth_outcome, e.pregnancy_ended_on, e.due_date, e.first_due_date, e.babies, e.babies_born_alive, e.ending_note,
			        NULLIF(c.prose, ''), c.signer_full_name, c.signer_ip, c.signed_pdf_object_path, c.amount_cents, i.reference, i.amount_cents,
			        (SELECT string_agg(notes, ',') FROM visits WHERE engagement_id = e.id), a.action, a.diff)
			   FROM engagements e JOIN contracts c ON c.engagement_id = e.id JOIN invoices i ON i.contract_id = c.id
			   JOIN activity a ON a.subject_id = e.id AND a.action = 'birth_outcome_recorded'
			  WHERE e.id = $1`, engagementID)
	}
}

func recordsOfCareErased(t *testing.T, db *testdb.DB, practiceID string) bool {
	t.Helper()
	var scope struct {
		RecordsOfCareErased bool `json:"recordsOfCareErased"`
	}
	if err := json.Unmarshal([]byte(finalizedActivity(t, db, "diff::text", practiceID)), &scope); err != nil {
		t.Fatal(err)
	}
	return scope.RecordsOfCareErased
}

func TestWorker_FinalizeErasesACoveredPracticesRecordsOfCareAndNoOthers(t *testing.T) {
	db := testdb.New(t)
	covered, coveredOwner := newOwnedPractice(t, db, "owner-covered")
	plain, plainOwner := newOwnedPractice(t, db, "owner-plain")
	acceptBAA(t, db, covered, coveredOwner)
	coveredCare, plainCare := careOf(t, db, covered, coveredOwner), careOf(t, db, plain, plainOwner)
	kept := plainCare()

	markPendingDeletion(t, db, covered, time.Now())
	runAct(t, db, covered, "finalize", &mail.FakeSender{})
	if got := plainCare(); got != kept {
		t.Errorf("another Practice's records = %q, want %q", got, kept)
	}
	markPendingDeletion(t, db, plain, time.Now())
	runAct(t, db, plain, "finalize", &mail.FakeSender{})

	if got, want := coveredCare(), "completed | unknown | 1 | 150000 | INV-0001 | 150000 | birth_outcome_recorded | {}"; got != want {
		t.Errorf("the covered Practice's records = %q, want %q", got, want)
	}
	if got := plainCare(); got != kept {
		t.Errorf("the other deleted Practice's records = %q, want %q", got, kept)
	}
	if !recordsOfCareErased(t, db, covered) || recordsOfCareErased(t, db, plain) {
		t.Error("the finalized entry does not say which Practice's records of care were erased")
	}
}

func TestTheRecordsOfCareDoorRefusesAPracticeThatIsNotPendingDeletion(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := newOwnedPractice(t, db, "owner-care-door")
	tx := db.BeginAdmin(t)
	if _, err := tx.ExecContext(t.Context(), `SELECT set_config('app.current_practice_id', $1, true)`, practiceID); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.ExecContext(t.Context(), `SELECT erase_records_of_care()`); err == nil || !strings.Contains(err.Error(), "not inside a Practice pending deletion") {
		t.Fatalf("err = %v, want the refusal", err)
	}
}

func TestWorker_ReminderTellsACoveredPracticeItsRecordsOfCareGo(t *testing.T) {
	db := testdb.New(t)
	practiceID, staffID := newOwnedPractice(t, db, "owner-reminder-covered")
	seedOwnerEmail(t, db, staffID, "owner@example.test")
	acceptBAA(t, db, practiceID, staffID)
	markPendingDeletion(t, db, practiceID, time.Now().Add(7*24*time.Hour))

	sender := &mail.FakeSender{}
	runAct(t, db, practiceID, "reminder", sender)

	text := sender.Sent()[0].Text
	for _, want := range []string{
		"with your Practice's Visits and Visit notes, plans, Messages and files, the words and signed copies of its Contracts, and everything kept for Medicaid Claims",
		"The amounts and dates of your Practice's Contracts, Invoices and Payments will stay with DoulaCloud",
	} {
		if !strings.Contains(text, want) {
			t.Errorf("the reminder does not say %q:\n%s", want, text)
		}
	}
}

func TestStatusHandler_SaysWhetherTheRecordsOfCareGo(t *testing.T) {
	e := newEnv(t, fixture.Owner())
	if got := callJSON[practicedeletion.StatusResponse](e, http.MethodGet, false, http.StatusOK); got.ErasesRecordsOfCare {
		t.Error("erasesRecordsOfCare = true before the agreement is accepted")
	}
	acceptBAA(t, e.DB, e.Practice.ID, e.Staff.ID)
	if got := callJSON[practicedeletion.StatusResponse](e, http.MethodGet, false, http.StatusOK); !got.ErasesRecordsOfCare {
		t.Error("erasesRecordsOfCare = false for a covered Practice")
	}
}
