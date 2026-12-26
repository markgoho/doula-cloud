package client_test

import (
	"database/sql"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	memberID        = "AB12345C"
	erasedGivenName = "Erased Client"
)

// submitClaim seeds a Claim of the Client's, billed to New York Medicaid for
// a Visit on 2026-12-01, frozen and sent with the given submission outcome.
// paidOn is the payment date on the Claim, empty while it is unpaid.
func (e *eraseEnv) submitClaim(paidOn, outcome string) (periodID string) {
	e.T.Helper()
	db := e.DB.Admin
	engagementID := e.activeEngagement()
	visitID := testdb.Scalar[string](e.T, db, `INSERT INTO visits (engagement_id, staff_id) VALUES ($1, $2) RETURNING id`, engagementID, e.Staff.ID)
	periodID = testdb.Scalar[string](e.T, db,
		`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, plan, member_id, sex, effective_from)
		 VALUES ($1, $2, 'medicaid_ffs', 'NY', 'medicaid-ny', $3, 'F', '2026-01-01') RETURNING id`, e.Practice.ID, engagementID, memberID)
	claimID := testdb.Scalar[string](e.T, db,
		`INSERT INTO claims (practice_id, engagement_id, created_by, paid_on) VALUES ($1, $2, $3, NULLIF($4, '')::date) RETURNING id`,
		e.Practice.ID, engagementID, e.Staff.ID, paidOn)
	versionID := testdb.Scalar[string](e.T, db,
		`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, created_by)
		 VALUES ($1, $2, 1, '1', 'PCN3479', $3) RETURNING id`, e.Practice.ID, claimID, e.Staff.ID)
	mustExec(e.T, db,
		`INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id,
		        service_id, procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region)
		 VALUES ($1, $2, 1, $3, $4, 'medicaid-ny', 'medicaid-ny', $5, 'perinatal', 'T1032', 1, '12', 'Z32.2', $6, 'rest-of-state')`,
		e.Practice.ID, versionID, visitID, "2026-12-01", periodID, e.Staff.ID)
	mustExec(e.T, db,
		`UPDATE claim_versions SET status = 'frozen', frozen_at = now(), frozen_by = $2, recommendation_basis = 'standing_order',
		        recommendation_source = 'https://example.org/standing-order' WHERE id = $1`, versionID, e.Staff.ID)
	mustExec(e.T, db,
		`INSERT INTO claim_submissions (practice_id, claim_id, version_id, requested_by, status, created_at, sent_at, outcome, answered_at)
		 VALUES ($1, $2, $3, $4, 'sent', $6, $6, $5, $6)`, e.Practice.ID, claimID, versionID, e.Staff.ID, outcome, serviceDayNoon)
	return periodID
}

// serviceDayNoon is when the seeded Claim was sent: the day of its Visit.
var serviceDayNoon = time.Date(2026, 12, 1, 17, 0, 0, 0, time.UTC)

func (e *eraseEnv) sentAt(at time.Time) {
	e.T.Helper()
	mustExec(e.T, e.DB.Admin, `UPDATE claim_submissions SET created_at = $1, sent_at = $1`, at)
}

// sendAgain adds a later version of the seeded Claim, sent at the instant with
// the outcome.
func (e *eraseEnv) sendAgain(at time.Time, outcome string) {
	e.T.Helper()
	db := e.DB.Admin
	mustExec(e.T, db,
		`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, corrects_version_id, payer_claim_number)
		 SELECT practice_id, claim_id, 2, '7', 'AGAIN3919', id, 'ICN-1' FROM claim_versions WHERE patient_control_number = 'PCN3479'`)
	mustExec(e.T, db,
		`INSERT INTO claim_submissions (practice_id, claim_id, version_id, status, created_at, sent_at, outcome, answered_at)
		 SELECT practice_id, claim_id, id, 'sent', $1, $1, $2, $1 FROM claim_versions WHERE patient_control_number = 'AGAIN3919'`, at, outcome)
	mustExec(e.T, db, `UPDATE claim_versions SET status = 'frozen', frozen_at = $1 WHERE patient_control_number = 'AGAIN3919'`, at)
}

func (e *eraseEnv) requireHeldUntil(got *client.HeldSummary, want string) {
	e.T.Helper()
	if got == nil || got.Until == nil || *got.Until != want || got.AwaitingPayment {
		e.T.Fatalf("Held = %+v, want it to end on %s", got, want)
	}
}

func (e *eraseEnv) refuseFinish(at time.Time, until string) {
	e.T.Helper()
	e.MoveClockTo(at)
	if refused := reqtest.Expect[apierr.APIError](e.T, http.MethodPost, e.holdURL()+"/finish", http.StatusConflict, e.As(e.Staff)); !strings.Contains(refused.Message, until) {
		e.T.Errorf("refusal at %s = %q, want it to name %s", at, refused.Message, until)
	}
}

func (e *eraseEnv) finish(at time.Time) {
	e.T.Helper()
	e.MoveClockTo(at)
	reqtest.ExpectStatus(e.T, http.MethodPost, e.holdURL()+"/finish", http.StatusOK, e.As(e.Staff))
}

func mustExec(t *testing.T, db *sql.DB, query string, args ...any) {
	t.Helper()
	if _, err := db.ExecContext(t.Context(), query, args...); err != nil {
		t.Fatalf("exec: %v", err)
	}
}

func (e *eraseEnv) holdURL() string { return e.clientURL(e.ClientID, "/erasure-hold") }

func (e *eraseEnv) erasureResponse() client.ErasureResponse {
	e.T.Helper()
	return reqtest.Expect[client.ErasureResponse](e.T, http.MethodPost, e.erasureURL(), http.StatusOK, e.SignedIn)
}

func TestErase_HoldsNothingWithoutASubmittedClaim(t *testing.T) {
	e := newEraseEnv(t)
	e.activeEngagement()

	if holds := reqtest.Expect[client.EraseEligibility](t, http.MethodGet, e.erasureURL(), http.StatusOK, e.SignedIn).HoldsClaim; holds {
		t.Error("eligibility says an Erasure would hold fields, but no Claim was submitted")
	}
	if got := e.erasureResponse(); got.Held != nil {
		t.Errorf("Held = %+v, want nothing held without a submitted Claim", got.Held)
	}
	if hold := reqtest.Expect[client.Hold](t, http.MethodGet, e.holdURL(), http.StatusOK, e.SignedIn); hold.Held {
		t.Errorf("hold = %+v, want none", hold)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.holdURL()+"/finish", http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPost, e.holdURL()+"/told", http.StatusNotFound, e.SignedIn)
}

func TestClientTold_RecordsWhoGaveTheClientWhichWordsAndWhenOnce(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)))
	e.submitClaim("2026-12-10", "accepted")
	notice := e.erasureResponse().Held.Notice

	mustExec(t, e.DB.Admin, `UPDATE claims SET paid_on = '2027-02-20'`)
	told := time.Date(2027, 2, 21, 15, 0, 0, 0, time.UTC)
	e.MoveClockTo(told)
	owner := e.As(e.Staff)
	hold := reqtest.Expect[client.Hold](t, http.MethodGet, e.holdURL(), http.StatusOK, owner)
	if hold.Notice != notice || hold.ToldAt != nil || hold.ToldBy != "" {
		t.Fatalf("hold = %+v, want the words of the Erasure, not yet given", hold)
	}
	if hold.Until == nil || *hold.Until != "2033-02-20" {
		t.Fatalf("until = %v, want the end the later payment moved", hold.Until)
	}

	hold = reqtest.Expect[client.Hold](t, http.MethodPost, e.holdURL()+"/told", http.StatusOK, owner)
	if !hold.Held || hold.Notice != notice || hold.ToldAt == nil || !hold.ToldAt.Equal(told) || hold.ToldBy != e.Staff.Name {
		t.Errorf("hold = %+v, want it told by %s at %s", hold, e.Staff.Name, told)
	}
	recorded := testdb.Scalar[string](t, e.DB.Admin,
		`SELECT diff ->> 'notice' FROM activity WHERE subject_kind = 'client' AND subject_id = $1 AND action = 'erasure_notice_given' AND actor_staff_id = $2 AND created_at = $3`,
		e.ClientID, e.Staff.ID, told)
	if recorded != notice {
		t.Errorf("recorded words = %q, want %q", recorded, notice)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.holdURL()+"/told", http.StatusConflict, owner)

	e.finish(time.Date(2033, 2, 21, 12, 0, 0, 0, time.UTC))
	reqtest.ExpectStatus(t, http.MethodPost, e.holdURL()+"/told", http.StatusConflict, e.As(e.Staff))
}

func TestErase_ANotSentClaimHoldsNothing(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "not_sent")

	if got := e.erasureResponse(); got.Held != nil {
		t.Errorf("Held = %+v, want nothing held for a Claim no payer saw", got.Held)
	}
	if member := testdb.Scalar[*string](t, e.DB.Admin, `SELECT member_id FROM payer_periods WHERE engagement_id IN (SELECT id FROM engagements WHERE client_id = $1)`, e.ClientID); member != nil {
		t.Errorf("member ID = %q, want redacted", *member)
	}
}

// withdraw adds the withdrawal (frequency code 8) of the seeded Claim, taken
// by the clearinghouse.
func (e *eraseEnv) withdraw() {
	e.T.Helper()
	mustExec(e.T, e.DB.Admin,
		`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, corrects_version_id, payer_claim_number)
		 SELECT practice_id, claim_id, 2, '8', 'VOID3476', id, 'ICN-1' FROM claim_versions WHERE patient_control_number = 'PCN3479'`)
	mustExec(e.T, e.DB.Admin,
		`INSERT INTO claim_submissions (practice_id, claim_id, version_id, status, created_at, sent_at, outcome, answered_at)
		 SELECT practice_id, claim_id, id, 'sent', $1, $1, 'accepted', $1 FROM claim_versions WHERE patient_control_number = 'VOID3476'`, serviceDayNoon.AddDate(0, 0, 9))
	mustExec(e.T, e.DB.Admin, `UPDATE claim_versions SET status = 'frozen', frozen_at = now() WHERE patient_control_number = 'VOID3476'`)
}

// answer is the payer's 277CA for the version with the number.
func (e *eraseEnv) answer(pcn string, accepted bool) {
	e.T.Helper()
	fileID := testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO claim_files (practice_id, kind, transaction_id, received_at, contents)
		 VALUES ($1, 'acknowledgment', $2, now(), '{}') RETURNING id`, e.Practice.ID, "277-"+pcn)
	mustExec(e.T, e.DB.Admin,
		`INSERT INTO claim_acknowledgments (practice_id, claim_id, version_id, file_id, accepted, received_at)
		 SELECT practice_id, claim_id, id, $2, $3, now() FROM claim_versions WHERE patient_control_number = $1`, pcn, fileID, accepted)
}

// remitted is an 835 for the seeded Claim.
func (e *eraseEnv) remitted(status, paidOn string, paidCents int) {
	e.T.Helper()
	fileID := testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO claim_files (practice_id, kind, transaction_id, received_at, contents)
		 VALUES ($1, 'remittance', $2, now(), '{}') RETURNING id`, e.Practice.ID, "835-"+status)
	mustExec(e.T, e.DB.Admin,
		`INSERT INTO claim_payments (practice_id, claim_id, version_id, file_id, trace_number, paid_on, status_code, paid_cents, received_at)
		 SELECT practice_id, claim_id, id, $1, $2, NULLIF($3, '')::date, $4, $5, now() FROM claim_versions WHERE patient_control_number = 'PCN3479'`,
		fileID, "TRN"+status, paidOn, status, paidCents)
}

// answeredOnPaper is what a person typed from a paper remittance for the
// seeded Claim.
func (e *eraseEnv) answeredOnPaper(answer, day string, recorded time.Time) {
	e.T.Helper()
	mustExec(e.T, e.DB.Admin,
		`INSERT INTO claim_payer_answers (practice_id, claim_id, version_id, given_by, answer, denial_reason, paid_cents, answered_on, recorded_by, recorded_at)
		 SELECT practice_id, claim_id, id, 'paper', $1::text, CASE WHEN $1 = 'denied' THEN 'Edit 00131' END, CASE WHEN $1 = 'paid' THEN 5000 END, $2, $3, $4
		   FROM claim_versions WHERE patient_control_number = 'PCN3479'`,
		answer, day, e.Staff.ID, recorded)
}

func TestErase_AClaimWithdrawnButNotYetAcceptedByThePayerStillHolds(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "accepted")
	e.withdraw()

	if got := e.erasureResponse(); got.Held == nil {
		t.Error("a withdrawal only the clearinghouse took freed the hold")
	}
}

func TestErase_AClaimWhosePayerRejectedTheWithdrawalStillHolds(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "accepted")
	e.withdraw()
	e.answer("VOID3476", false)

	if got := e.erasureResponse(); got.Held == nil {
		t.Error("a withdrawal the payer rejected freed the hold")
	}
}

func TestErase_AWithdrawnClaimCountsFromTheDayItWasLastSent(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "accepted")
	e.withdraw()
	e.answer("VOID3476", true)

	e.requireHeldUntil(e.erasureResponse().Held, "2032-12-10")
}

func TestErase_AClaimThePayerReversedCountsFromTheReversal(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "accepted")
	e.remitted("22", "2026-12-20", 0)

	e.requireHeldUntil(e.erasureResponse().Held, "2032-12-20")
}

func TestErase_AClaimWhosePaymentWasReplacedStillHolds(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("2026-12-10", "accepted")
	e.remitted("1", "2026-12-10", 5000)
	e.remitted("22", "2026-12-20", -5000)
	e.remitted("2", "2026-12-20", 6000)

	if got := e.erasureResponse(); got.Held == nil {
		t.Error("a payment the payer reversed and paid again freed the hold")
	}
}

func TestErase_AClaimSentAgainAfterAReversalStillHolds(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "accepted")
	e.remitted("22", "2026-12-20", 0)
	mustExec(t, e.DB.Admin,
		`INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number, corrects_version_id, status, frozen_at)
		 SELECT practice_id, claim_id, 2, '1', 'AGAIN3863', id, 'frozen', now() FROM claim_versions WHERE patient_control_number = 'PCN3479'`)

	if got := e.erasureResponse(); got.Held == nil {
		t.Error("a Claim back with the payer after a reversal holds nothing")
	}
}

func TestErase_AClaimNeverPaidCountsFromItsFinalRemittance(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "accepted")
	e.remitted("4", "2026-12-20", 0)

	got := e.erasureResponse()
	if got.Held == nil || got.Held.Until == nil || *got.Held.Until != "2032-12-20" || got.Held.AwaitingPayment {
		t.Fatalf("Held = %+v, want it to end on 2032-12-20, six years from the final remittance", got.Held)
	}
}

func TestErase_AnAnswerFromPaperCountsFromTheDateItWasPutRightTo(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "accepted")
	e.answeredOnPaper("denied", "2027-05-20", serviceDayNoon)
	e.answeredOnPaper("denied", "2027-03-20", serviceDayNoon.Add(time.Hour))

	e.requireHeldUntil(e.erasureResponse().Held, "2033-03-20")
}

func TestErase_APaperAnswerThePayerContradictsHoldsOpenEnded(t *testing.T) {
	const paid = "paid"
	for name, tc := range map[string]struct {
		answer, status string
		isOpen         bool
	}{
		"paid, and the payer says denied": {paid, "F2", true},
		"denied, and the payer says paid": {"denied", "F1", true},
		"paid, and the payer says paid":   {paid, "F1", false},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEraseEnv(t)
			e.submitClaim("", "accepted")
			e.answeredOnPaper(tc.answer, "2027-03-20", serviceDayNoon)
			mustExec(t, e.DB.Admin,
				`WITH file AS (INSERT INTO claim_files (practice_id, kind, received_by, received_at, contents)
				               SELECT practice_id, 'status', $3, $2, '{}' FROM claims LIMIT 1 RETURNING id)
				 INSERT INTO claim_status_checks (practice_id, claim_id, version_id, file_id, checked_by, checked_at, found, category_code)
				 SELECT v.practice_id, v.claim_id, v.id, file.id, $3, $2, true, $1 FROM file, claim_versions v WHERE v.patient_control_number = 'PCN3479'`,
				tc.status, serviceDayNoon.Add(time.Hour), e.Staff.ID)

			held := e.erasureResponse().Held

			if !tc.isOpen {
				e.requireHeldUntil(held, "2033-03-20")
				return
			}
			if held == nil || held.Until != nil || !held.AwaitingPayment || held.OpenReason != client.OpenPayerUndecided {
				t.Fatalf("Held = %+v, want open-ended while the Claim waits again", held)
			}
		})
	}
}

func TestErase_ARemittanceSetsTheDayInPlaceOfThePaperOne(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("2027-03-20", "accepted")
	e.answeredOnPaper("paid", "2027-05-20", serviceDayNoon)
	e.remitted("1", "2027-03-20", 5000)

	e.requireHeldUntil(e.erasureResponse().Held, "2033-03-20")
}

func TestErase_AClaimSentLateAndNeverAcceptedIsHeldSixYearsFromTheDayItWasSent(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2027, 6, 1, 12, 0, 0, 0, time.UTC)))
	e.submitClaim("", "accepted")
	lateOnMay15InNewYork := time.Date(2027, 5, 16, 2, 30, 0, 0, time.UTC)
	e.sentAt(lateOnMay15InNewYork)
	e.answer("PCN3479", false)
	file := e.returned("277-late", "PCN3479")

	e.requireHeldUntil(e.erasureResponse().Held, "2033-05-15")

	sixYearsFromService := time.Date(2032, 12, 1, 12, 0, 0, 0, time.UTC)
	e.refuseFinish(sixYearsFromService, "May 15, 2033")
	stillMay14InNewYork := time.Date(2033, 5, 15, 3, 0, 0, 0, time.UTC)
	e.refuseFinish(stillMay14InNewYork, "May 15, 2033")
	e.requireFile(file, nil)

	end := time.Date(2033, 5, 15, 5, 0, 0, 0, time.UTC)
	e.finish(end)
	e.requireFile(file, &end)
}

func TestErase_AClaimMailedOnPaperHoldsFromTheDayItWasMailed(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "not_sent")
	mustExec(t, e.DB.Admin,
		`INSERT INTO claim_paper_filings (practice_id, claim_id, version_id, delay_reason, delay_ended_on, mailed_on, recorded_by, recorded_at)
		 SELECT practice_id, claim_id, id, '2', '2027-03-01', '2027-03-20', $1, $2 FROM claim_versions WHERE patient_control_number = 'PCN3479'`,
		e.Staff.ID, serviceDayNoon)

	if !reqtest.Expect[client.EraseEligibility](t, http.MethodGet, e.erasureURL(), http.StatusOK, e.SignedIn).HoldsClaim {
		t.Error("eligibility does not say a mailed Claim would hold fields")
	}
	e.answer("PCN3479", false)
	e.requireHeldUntil(e.erasureResponse().Held, "2033-03-20")
}

func TestErase_AMailingCountsFromTheDayItWasMailedAndNotTheDayItWasRecordedOrWronglyDated(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "not_sent")
	recordedLate := time.Date(2027, 9, 1, 12, 0, 0, 0, time.UTC)
	mustExec(t, e.DB.Admin,
		`WITH wrong AS (
		   INSERT INTO claim_paper_filings (practice_id, claim_id, version_id, delay_reason, delay_ended_on, mailed_on, recorded_by, recorded_at)
		   SELECT practice_id, claim_id, id, '2', '2027-03-01', '2027-05-20', $1, $2 FROM claim_versions WHERE patient_control_number = 'PCN3479' RETURNING *)
		 INSERT INTO claim_paper_filings (practice_id, claim_id, version_id, delay_reason, delay_ended_on, mailed_on, recorded_by, recorded_at, corrects_id)
		 SELECT practice_id, claim_id, version_id, '2', '2027-03-01', '2027-03-20', recorded_by, recorded_at, id FROM wrong`,
		e.Staff.ID, recordedLate)
	e.answer("PCN3479", false)

	e.requireHeldUntil(e.erasureResponse().Held, "2033-03-20")
}

func TestErase_ARejectedClaimWhoseNextSendTheClearinghouseRefusedKeepsItsDate(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "accepted")
	e.answer("PCN3479", false)
	e.sendAgain(time.Date(2027, 2, 1, 17, 0, 0, 0, time.UTC), "not_sent")

	e.requireHeldUntil(e.erasureResponse().Held, "2032-12-01")
}

func TestErase_AQueuedClaimHoldsOpenEnded(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "accepted")
	mustExec(t, e.DB.Admin, `UPDATE claim_submissions SET status = 'pending', sent_at = NULL, outcome = NULL, answered_at = NULL`)

	if got := e.erasureResponse(); got.Held == nil || !got.Held.AwaitingPayment {
		t.Errorf("Held = %+v, want open-ended while the send is queued", got.Held)
	}
}

func TestFinishErasure_ASendOrAPaymentAfterTheErasureMovesTheEnd(t *testing.T) {
	cases := map[string]func(e *eraseEnv){
		"a correction sent": func(e *eraseEnv) { e.sendAgain(time.Date(2028, 1, 10, 17, 0, 0, 0, time.UTC), "accepted") },
		"a payment":         func(e *eraseEnv) { e.remitted("1", "2028-01-10", 9375) },
	}
	for name, later := range cases {
		t.Run(name, func(t *testing.T) {
			e := newEraseEnv(t, fixture.At(time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)))
			e.submitClaim("2026-12-10", "accepted")
			e.requireHeldUntil(e.erasureResponse().Held, "2032-12-10")

			later(e)

			e.refuseFinish(time.Date(2032, 12, 10, 12, 0, 0, 0, time.UTC), "January 10, 2034")
			e.finish(time.Date(2034, 1, 10, 12, 0, 0, 0, time.UTC))
		})
	}
}

func TestFinishErasure_APaymentAfterTheFinishReopensNothing(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)))
	e.submitClaim("2026-12-10", "accepted")
	e.erase()
	finishedAt := time.Date(2032, 12, 10, 12, 0, 0, 0, time.UTC)
	e.finish(finishedAt)

	e.remitted("1", "2032-12-11", 100)

	hold := reqtest.Expect[client.Hold](t, http.MethodGet, e.holdURL(), http.StatusOK, e.As(e.Staff))
	if hold.Held || hold.FinishedAt == nil || !hold.FinishedAt.Equal(finishedAt) || hold.Until != nil {
		t.Errorf("hold = %+v, want it to stay finished", hold)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.holdURL()+"/finish", http.StatusConflict, e.As(e.Staff))
}

func TestErase_AClaimStillWithThePayerHoldsOpenEnded(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("", "accepted")
	e.answer("PCN3479", true)

	if got := e.erasureResponse(); got.Held == nil || got.Held.Until != nil || got.Held.OpenReason != client.OpenPayerUndecided {
		t.Fatalf("Held = %+v, want open-ended while the payer has the Claim", got.Held)
	}
}

func TestErase_HoldsTheFieldsASubmittedClaimCarried(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)))
	e.editOnce()
	mustExec(t, e.DB.Admin, `UPDATE clients SET date_of_birth = '1990-12-10', address_line1 = '1 Analytical Way' WHERE id = $1`, e.ClientID)
	periodID := e.submitClaim("2026-12-10", "accepted")

	if holds := reqtest.Expect[client.EraseEligibility](t, http.MethodGet, e.erasureURL(), http.StatusOK, e.SignedIn).HoldsClaim; !holds {
		t.Error("eligibility does not say the Erasure would hold fields")
	}
	got := e.erasureResponse()

	if got.Held == nil || got.Held.Until == nil || *got.Held.Until != "2032-12-10" {
		t.Fatalf("Held = %+v, want it to end on 2032-12-10, six years from the payment", got.Held)
	}
	const wantNotice = "Most of your information has been deleted today. Because your care was billed to Medicaid, the law requires us to keep your name, date of birth, address, and Medicaid claim records on file until at least December 10, 2032. That date gets later if a claim is sent again or paid after today. Once it has passed, your doula can finish deleting them too."
	if got.Held.Notice != wantNotice {
		t.Errorf("notice = %q, want the fixed wording", got.Held.Notice)
	}

	name := testdb.Scalar[string](t, e.DB.Admin, `SELECT given_name FROM clients WHERE id = $1`, e.ClientID)
	if name != erasedGivenName {
		t.Errorf("clients.given_name = %q, want the row redacted for every ordinary reader", name)
	}
	if kept := testdb.Scalar[*string](t, e.DB.Admin, `SELECT member_id FROM payer_periods WHERE id = $1`, periodID); kept == nil || *kept != memberID {
		t.Errorf("payer period member ID = %v, want %q kept for the Claim", kept, memberID)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM claim_versions WHERE status = 'frozen' AND recommendation_basis = 'standing_order'`); n != 1 {
		t.Errorf("frozen versions with their recommendation = %d, want 1 kept", n)
	}
	if keys := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM client_data_keys WHERE client_id = $1`, e.ClientID); keys != 0 {
		t.Errorf("client keys = %d, want the sealed Activity shredded as ever", keys)
	}

	hold := reqtest.Expect[client.Hold](t, http.MethodGet, e.holdURL(), http.StatusOK, e.SignedIn)
	if !hold.Held || hold.Fields == nil || hold.Fields.FamilyName == nil || *hold.Fields.FamilyName != "Lovelace" ||
		hold.Fields.DateOfBirth == nil || *hold.Fields.DateOfBirth != "1990-12-10" ||
		hold.Fields.AddressLine1 == nil || *hold.Fields.AddressLine1 != "1 Analytical Way" {
		t.Errorf("hold = %+v, want her name, date of birth and address readable by the Owner after her key is gone", hold)
	}
	if len(hold.MemberIDs) != 1 || hold.MemberIDs[0] != memberID {
		t.Errorf("held member IDs = %v, want [%s]", hold.MemberIDs, memberID)
	}
	if hold.CanFinish {
		t.Error("the Owner can finish the Erasure years before the period ends")
	}

	var scope map[string]any
	e.readErasureScope(&scope)
	if _, claimed := scope["heldNotice"]; claimed || scope["heldUntil"] != "2032-12-10" {
		t.Errorf("erasure record = %v, want the end date and no word that the Client was told", scope)
	}
	for _, v := range scope {
		if s, ok := v.(string); ok && (strings.Contains(s, "Lovelace") || strings.Contains(s, memberID)) {
			t.Errorf("erasure record carries a held value: %q", s)
		}
	}

	if refused := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.holdURL()+"/finish", http.StatusConflict, e.SignedIn); !strings.Contains(refused.Message, "December 10, 2032") {
		t.Errorf("refusal = %q, want it to name the end date", refused.Message)
	}
}

func TestErase_AnUnpaidClaimHoldsOpenEnded(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2040, 1, 1, 12, 0, 0, 0, time.UTC)))
	e.submitClaim("", "accepted")

	got := e.erasureResponse()
	if got.Held == nil || got.Held.Until != nil || !got.Held.AwaitingPayment {
		t.Fatalf("Held = %+v, want open-ended until the Claim is paid", got.Held)
	}
	const wantNotice = "Most of your information has been deleted today. Because your care was billed to Medicaid, the law requires us to keep your name, date of birth, address, and Medicaid claim records on file for a period set by law. It counts from the last visit on a claim, the last day the claim was sent, or the day it was paid, whichever is latest. Once it has passed, your doula can finish deleting them too."
	if got.Held.Notice != wantNotice {
		t.Errorf("notice = %q, want no day and every day the period counts from", got.Held.Notice)
	}
	hold := reqtest.Expect[client.Hold](t, http.MethodGet, e.holdURL(), http.StatusOK, e.SignedIn)
	if hold.CanFinish || !hold.AwaitingPayment {
		t.Errorf("hold = %+v, want no finish while unpaid, however late the date", hold)
	}
	refused := reqtest.Expect[apierr.APIError](t, http.MethodPost, e.holdURL()+"/finish", http.StatusConflict, e.SignedIn)
	if !strings.Contains(refused.Message, "until the payer has finished with the claim") {
		t.Errorf("refusal = %q", refused.Message)
	}
}

func TestFinishErasure_AnOwnerFinishesOnceThePeriodEnds(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)))
	periodID := e.submitClaim("2026-12-10", "accepted")
	e.erase()

	e.MoveClockTo(time.Date(2032, 12, 9, 12, 0, 0, 0, time.UTC))
	owner := e.As(e.Staff)
	reqtest.ExpectStatus(t, http.MethodPost, e.holdURL()+"/finish", http.StatusConflict, owner)

	// Already December 10 in UTC, still December 9 in the Practice's zone.
	e.MoveClockTo(time.Date(2032, 12, 10, 4, 0, 0, 0, time.UTC))
	owner = e.As(e.Staff)
	reqtest.ExpectStatus(t, http.MethodPost, e.holdURL()+"/finish", http.StatusConflict, owner)

	e.MoveClockTo(time.Date(2032, 12, 10, 12, 0, 0, 0, time.UTC))
	owner = e.As(e.Staff)
	if hold := reqtest.Expect[client.Hold](t, http.MethodGet, e.holdURL(), http.StatusOK, owner); !hold.CanFinish {
		t.Fatal("the Owner cannot finish on the day the period ends")
	}
	finished := reqtest.Expect[client.Hold](t, http.MethodPost, e.holdURL()+"/finish", http.StatusOK, owner)
	if finished.Held || finished.FinishedAt == nil || finished.Fields != nil {
		t.Errorf("hold after finishing = %+v", finished)
	}
	if family := testdb.Scalar[*string](t, e.DB.Admin, `SELECT family_name FROM client_erasure_holds WHERE client_id = $1`, e.ClientID); family != nil {
		t.Errorf("held family name = %q, want destroyed", *family)
	}
	if member := testdb.Scalar[*string](t, e.DB.Admin, `SELECT member_id FROM payer_periods WHERE id = $1`, periodID); member != nil {
		t.Errorf("member ID = %q, want destroyed", *member)
	}
	if n := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE subject_kind = 'client' AND subject_id = $1 AND action = 'erasure_finished' AND actor_staff_id = $2`, e.ClientID, e.Staff.ID); n != 1 {
		t.Errorf("erasure_finished entries = %d, want 1 naming who", n)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.holdURL()+"/finish", http.StatusConflict, owner)
}

func TestFinishHoldsOfPractice_FinishesThatPracticesOpenHoldsOnceAndNoOthers(t *testing.T) {
	now := time.Date(2026, 12, 28, 12, 0, 0, 0, time.UTC)
	e := newEraseEnv(t, fixture.At(now))
	e.submitClaim("2026-12-10", "accepted")
	file := e.returned("835-held", "PCN3479")
	e.erase()
	const another = "00000000-0000-0000-0000-00000000dead"

	for _, step := range []struct {
		practiceID        string
		holds, claimFiles int
	}{{another, 0, 0}, {e.Practice.ID, 1, 1}, {e.Practice.ID, 0, 0}} {
		e.inTx(func(tx *sql.Tx) {
			if _, err := tx.ExecContext(t.Context(), `SELECT set_config('app.current_practice_id', $1, true)`, step.practiceID); err != nil {
				t.Fatal(err)
			}
			holds, claimFiles, err := client.FinishHoldsOfPractice(t.Context(), tx, step.practiceID, now)
			if err != nil || holds != step.holds || claimFiles != step.claimFiles {
				t.Errorf("practice %s: finished %d holds and %d files, err %v, want %d and %d", step.practiceID, holds, claimFiles, err, step.holds, step.claimFiles)
			}
		})
		if step.practiceID == another {
			e.requireFile(file, nil)
		}
	}

	e.requireFile(file, &now)
	if left := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM client_erasure_holds WHERE finished_at IS NULL OR finished_by IS NOT NULL OR family_name IS NOT NULL`); left != 0 {
		t.Errorf("%d holds are still open, name a person, or keep a name", left)
	}
}

func TestHold_IsTheOwnersAlone(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("2026-12-10", "accepted")
	e.erase()
	admin := newEnv(t, signedInAs(fixture.Admin()))
	reqtest.ExpectStatus(t, http.MethodGet, admin.clientURL(e.ClientID, "/erasure-hold"), http.StatusForbidden, admin.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPost, admin.clientURL(e.ClientID, "/erasure-hold")+"/finish", http.StatusForbidden, admin.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPost, admin.clientURL(e.ClientID, "/erasure-hold")+"/told", http.StatusForbidden, admin.SignedIn)
}

func TestErase_APayerTheFileDoesNotKnowHoldsOpenEnded(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("2026-12-10", "accepted")
	mustExec(t, e.DB.Admin, `ALTER TABLE claim_lines DISABLE TRIGGER claim_lines_frozen`)
	mustExec(t, e.DB.Admin, `UPDATE claim_lines SET payer_id = 'nobody'`)

	if got := e.erasureResponse(); got.Held == nil || got.Held.OpenReason != client.OpenNoPeriod {
		t.Errorf("Held = %+v, want open-ended where the rates file states no period", got.Held)
	}
}

func TestHold_UnknownClientIsNotFound(t *testing.T) {
	e := newEraseEnv(t)
	missing := e.clientURL("00000000-0000-0000-0000-000000000000", "/erasure-hold")
	reqtest.ExpectStatus(t, http.MethodGet, missing, http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPost, missing+"/finish", http.StatusNotFound, e.SignedIn)
	reqtest.ExpectStatus(t, http.MethodPost, missing+"/told", http.StatusNotFound, e.SignedIn)
}

func TestErase_APracticeDeletionHoldsNothing(t *testing.T) {
	e := newEraseEnv(t)
	periodID := e.submitClaim("2026-12-10", "accepted")

	tx := e.DB.BeginAs(t, testdb.Practice(e.Practice.ID))
	if _, err := client.Erase(t.Context(), tx, e.Practice.ID, e.ClientID, activity.SystemActor(), time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)); err != nil {
		t.Fatalf("Erase: %v", err)
	}
	if held := testdb.Scalar[int](t, tx, `SELECT count(*) FROM client_erasure_holds WHERE client_id = $1`, e.ClientID); held != 0 {
		t.Errorf("hold rows = %d, want none: the export hands the records over before the cascade", held)
	}
	if member := testdb.Scalar[*string](t, tx, `SELECT member_id FROM payer_periods WHERE id = $1`, periodID); member != nil {
		t.Errorf("member ID = %q, want destroyed by the cascade", *member)
	}
}

// billedTo moves the seeded Claim to another payer.
func (e *eraseEnv) billedTo(payerID string) {
	e.T.Helper()
	mustExec(e.T, e.DB.Admin, `ALTER TABLE claim_lines DISABLE TRIGGER claim_lines_frozen`)
	mustExec(e.T, e.DB.Admin, `UPDATE claim_lines SET payer_id = $1`, payerID)
}

func TestErase_AMinorOnAPlanIsHeldFromTheAgeOfMajorityAndTheHoldKeepsTheDay(t *testing.T) {
	e := newEraseEnv(t)
	e.submitClaim("2026-12-10", "accepted")
	e.billedTo("mmc-ny-healthfirst")
	mustExec(t, e.DB.Admin, `UPDATE clients SET date_of_birth = '2010-06-01' WHERE id = $1`, e.ClientID)

	e.requireHeldUntil(e.erasureResponse().Held, "2038-12-31")

	hold := reqtest.Expect[client.Hold](t, http.MethodGet, e.holdURL(), http.StatusOK, e.SignedIn)
	if hold.Until == nil || *hold.Until != "2038-12-31" {
		t.Errorf("after the Erasure the hold ends %v, want the same day", hold.Until)
	}
}

func TestErase_HealthfirstHoldsFromTheLastVisitThatHasBegun(t *testing.T) {
	e := newEraseEnv(t, fixture.At(time.Date(2027, 6, 1, 12, 0, 0, 0, time.UTC)))
	e.submitClaim("2026-12-10", "accepted")
	e.billedTo("mmc-ny-healthfirst")
	lateOnApril2InNewYork := time.Date(2027, 4, 3, 2, 0, 0, 0, time.UTC)
	for _, at := range []time.Time{lateOnApril2InNewYork, time.Date(2027, 8, 1, 16, 0, 0, 0, time.UTC)} {
		mustExec(t, e.DB.Admin, `INSERT INTO visits (engagement_id, staff_id, scheduled_at) SELECT engagement_id, $1, $2 FROM claims`, e.Staff.ID, at)
	}

	e.requireHeldUntil(e.erasureResponse().Held, "2037-04-02")
}
