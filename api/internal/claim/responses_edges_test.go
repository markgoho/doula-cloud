package claim_test

import (
	"bytes"
	"fmt"
	"log"
	"net/http"
	"strings"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestStatus_ARejectionWithNoWordsSaysSoAndALateClaimShowsWhenItsDaysEnded(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.Exec(`ALTER TABLE claim_lines DISABLE TRIGGER claim_lines_frozen`)
	e.Exec(`UPDATE claim_lines SET service_date = '2026-10-01'`)
	e.Exec(`ALTER TABLE claim_lines ENABLE TRIGGER claim_lines_frozen`)

	e.acknowledge(v.PatientControlNumber, clearinghouse.StatusMessage{CategoryCode: "E1"})

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StateNotAccepted || !strings.Contains(st.Reason, "did not say why") ||
		st.Deadline == nil || st.Deadline.Label != labelNinety || st.Deadline.Date != "2026-12-30" {
		t.Fatalf("status = %+v", st)
	}
}

func TestResponses_AFailedFetchIsRetriedByTheClearinghouseAndALineNobodySentIsKept(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.fake.Fail(clearinghouse.MethodRetrieveClaimAcknowledgment, &clearinghouse.Error{Kind: clearinghouse.Unavailable, Message: msgDown})
	e.fake.Fail(clearinghouse.MethodRetrieveRemittance, &clearinghouse.Error{Kind: clearinghouse.Unavailable, Message: msgDown})
	if e.deliver("evt-x", "transaction.x12.277", "t-x") != http.StatusInternalServerError || e.deliver("evt-y", "transaction.x12.835", "t-y") != http.StatusInternalServerError {
		t.Fatal("a failed fetch was acknowledged, so the clearinghouse would not deliver it again")
	}

	claimed := paying(v.PatientControlNumber, 8437)
	claimed.Lines = append(claimed.Lines, clearinghouse.RemittedLine{ControlNumber: "9"}, clearinghouse.RemittedLine{ControlNumber: "X"})
	e.remit("TRN-8", claimed)
	if e.count("claim_payment_lines") != 3 || testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM claim_payment_lines WHERE line_id IS NULL`) != 2 {
		t.Fatal("lines the payer returned that DoulaCloud did not send were dropped or matched")
	}
}

func TestResponses_ARemittanceRepeatedUnderANewEventAppliesOnce(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	remittance := clearinghouse.Remittance{TraceNumber: "TRN-9", Claims: []clearinghouse.RemittedClaim{paying(v.PatientControlNumber, 100)}}
	clearinghouse.Script(e.fake, clearinghouse.MethodRetrieveRemittance, remittance, nil)
	clearinghouse.Script(e.fake, clearinghouse.MethodRetrieveRemittance, remittance, nil)

	e.deliver("evt-1", "transaction.x12.835", "same-txn")
	e.deliver("evt-2", "transaction.x12.835", "same-txn")

	if e.count("claim_payments") != 1 || e.activityCount("claim_file_received") != 1 {
		t.Fatal("one transaction was applied twice")
	}
}

func TestResponses_ARemittanceWithAClaimNoPracticeHoldsKeepsNoRawFile(t *testing.T) {
	e := serialEnvAs(t, ownerDoula())
	v := e.sent()
	var logged bytes.Buffer
	original := log.Writer()
	log.SetOutput(&logged)
	t.Cleanup(func() { log.SetOutput(original) })

	e.remit("TRN-10", paying(v.PatientControlNumber, 100), paying("NOSUCHCLAIM00001", 100))

	if testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM claim_files WHERE raw IS NOT NULL`) != 0 || e.count("claim_payments") != 1 {
		t.Fatal("a file that named claims this Practice does not hold was kept whole")
	}
	log.SetOutput(original)
	if got := logged.String(); !strings.Contains(got, "names a patient control number no Claim holds") || strings.Contains(got, "NOSUCHCLAIM00001") {
		t.Fatalf("log = %q, want the unmatched claim reported without its number", got)
	}
}

// jscpd:ignore-start -- the same hidden-from-another-Practice walk the Claim tables get in claim_test.go, over the tables this ticket adds
func TestEveryResponseTableIsHiddenFromAnotherPractice(t *testing.T) {
	e := newEnv(t)
	e.enrollForStatus()
	v := e.sent()
	e.acknowledge(v.PatientControlNumber, accepted())
	e.checkStatus(v.ClaimID, http.StatusOK)
	e.remit("TRN-11", paying(v.PatientControlNumber, 100))
	other := fixture.Practice(t, e.DB)

	for _, table := range []string{"claim_files", "claim_acknowledgments", "claim_status_checks", "claim_payments", "claim_payment_lines"} {
		t.Run(table, func(t *testing.T) {
			if n := testdb.Scalar[int](t, e.DB.App, `SELECT count(*) FROM `+table); n != 0 {
				t.Fatalf("rows with no session variable = %d, want 0", n)
			}
			t.Run("another Practice", func(t *testing.T) {
				if n := testdb.Scalar[int](t, e.DB.BeginAs(t, testdb.Practice(other.ID)), `SELECT count(*) FROM `+table); n != 0 {
					t.Fatalf("another Practice reads %d rows", n)
				}
			})
			t.Run("this Practice", func(t *testing.T) {
				if n := testdb.Scalar[int](t, e.DB.BeginAs(t, testdb.Practice(e.Practice.ID)), `SELECT count(*) FROM `+table); n == 0 {
					t.Fatal("the owning Practice reads nothing")
				}
			})
		})
	}
}

// jscpd:ignore-end

func TestResponses_ALateAnswerForASentVersionNeverLandsOnARefileDraftThatSharesItsNumber(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.acknowledge(v.PatientControlNumber, rejected("Subscriber not found"))
	e.act(v.ClaimID, "refile", http.StatusOK)
	if e.versions(v.ClaimID) != 2 {
		t.Fatal("refile made no draft")
	}

	e.acknowledge(v.PatientControlNumber, rejected("Subscriber not found, again"))

	onSent := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM claim_acknowledgments a JOIN claim_versions v ON v.id = a.version_id WHERE v.claim_id = $1 AND v.version = 1`, v.ClaimID)
	onDraft := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM claim_acknowledgments a JOIN claim_versions v ON v.id = a.version_id WHERE v.claim_id = $1 AND v.status = 'draft'`, v.ClaimID)
	if onSent != 2 || onDraft != 0 {
		t.Fatalf("acknowledgments on the sent version = %d, on the draft = %d, want 2 and 0", onSent, onDraft)
	}
}

func TestCheckStatusAndRefile_NeedAClaimOnThisEngagement(t *testing.T) {
	e := newEnv(t)
	none := noSuchID
	e.checkStatus(none, http.StatusNotFound)
	reqtest.ExpectStatus(t, http.MethodPost, e.base()+"/"+none+"/refile", http.StatusNotFound, e.SignedIn,
		reqtest.Header("Idempotency-Key", fmt.Sprintf("refile-%d", sends.Add(1))))
}
