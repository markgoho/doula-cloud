package claim_test

import (
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/testdb"
)

const (
	planHealthfirst = "mmc-ny-healthfirst"
	labelSendBy     = "Send by"
	// day180 is 180 days after visitDay.
	day180         = "2027-09-06"
	labelTimeEnded = "Time to correct ended"
)

// noonOn is noon in New York on a day.
func noonOn(t *testing.T, day string) time.Time {
	t.Helper()
	at, err := time.Parse(time.DateOnly, day)
	if err != nil {
		t.Fatal(err)
	}
	return at.Add(16 * time.Hour)
}

func (e *env) wantDeadline(st claim.Standing, want claim.StatusDeadline) {
	e.T.Helper()
	if st.Deadline == nil || *st.Deadline != want {
		e.T.Fatalf("deadline = %+v, want %+v", st.Deadline, want)
	}
}

func TestPlanDeadline_TheLastDaySaysWhoseItIsAndALateClaimStillGoes(t *testing.T) {
	for payerID, c := range map[string]struct {
		last, late       claim.StatusDeadline
		lastDay, dayLate string
	}{
		planFidelis: {
			last:    claim.StatusDeadline{Label: labelSendBy, Date: timelyDay, Note: "Fidelis Care's published rule. Your contract can differ."},
			late:    claim.StatusDeadline{Label: labelNinety, Date: timelyDay, Note: "Late by Fidelis Care's published rule. Your contract can differ."},
			lastDay: timelyDay, dayLate: "2027-06-09",
		},
		planHealthfirst: {
			last:    claim.StatusDeadline{Label: labelSendBy, Date: day180, Note: "Healthfirst's longest time. Your contract can be shorter."},
			late:    claim.StatusDeadline{Label: "180 days ended", Date: day180, Note: "Past Healthfirst's longest time."},
			lastDay: day180, dayLate: "2027-09-07",
		},
	} {
		t.Run(payerID, func(t *testing.T) {
			e := newEnv(t)
			e.onPlan(payerID, clearinghouse.TransactionRemittance)
			v := e.readyDraft()

			e.moveSigned(noonOn(t, c.lastDay))
			e.wantDeadline(e.read(v.ClaimID).ClaimStatus, c.last)

			e.moveSigned(noonOn(t, c.dayLate))
			late := e.read(v.ClaimID)
			e.wantDeadline(late.ClaimStatus, c.late)
			if late.Late != nil {
				t.Fatalf("a plan's Claim asks for a New York delay reason: %+v", late.Late)
			}
			e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
			e.drain()
			if e.submissions("sent") != 1 {
				t.Fatal("a Claim past the plan's published time was not filed")
			}
		})
	}
}

func TestPlanDeadline_ADeniedClaimIsReplacedWithThePlansNumberEvenPastItsTime(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.remit("TRN-1", remitted("4", v.PatientControlNumber, "HIP-1", 0, deniedCode))
	e.toPlan(planHIP)

	st := e.read(v.ClaimID).ClaimStatus
	e.wantDeadline(st, claim.StatusDeadline{Label: labelCorrect, Date: "2027-10-16", Note: "HIP / EmblemHealth's published rule. Your contract can differ."})
	if !offers(st, claim.ActionCorrect) || st.TriesLeft != nil {
		t.Fatalf("status = %+v", st)
	}

	late := claim.StatusDeadline{Label: labelTimeEnded, Date: "2027-10-16", Note: "Late by HIP / EmblemHealth's published rule. Your contract can differ."}
	e.moveTo(noonOn(t, "2027-10-17"))
	st = e.read(v.ClaimID).ClaimStatus
	e.wantDeadline(st, late)
	if !offers(st, claim.ActionCorrect) {
		t.Fatalf("status = %+v", st)
	}

	draft := e.correct(v.ClaimID)
	named := testdb.Scalar[string](t, e.DB.Admin, `SELECT payer_claim_number FROM claim_versions WHERE id = $1`, draft.VersionID)
	if draft.FrequencyCode != claim.FrequencyCorrection || named != "HIP-1" {
		t.Fatalf("draft = %+v", draft)
	}
	e.wantDeadline(draft.ClaimStatus, late)
	if draft.ClaimStatus.State != claim.StateNotSent {
		t.Fatalf("draft status = %+v", draft.ClaimStatus)
	}
}
