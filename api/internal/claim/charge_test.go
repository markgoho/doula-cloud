package claim_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/testdb"
)

const noVisitCharge = "Your Practice has no charge for T1032. An Owner or Admin sets it in Settings, Claim charges"

func (e *env) clearCharges() {
	e.T.Helper()
	e.Exec(`DELETE FROM practice_claim_charges WHERE practice_id = $1`, e.Practice.ID)
}

func TestCharge_AClaimIsFiledAtThePracticesChargeAndExpectsTheRate(t *testing.T) {
	e := newEnv(t)
	v := e.draft(e.visit(visitDay, 45), e.visit("2027-03-12", 60))
	e.wantCodes(v)

	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()

	got := e.lastSubmission()
	if len(got.Lines) != 2 || got.Lines[0].ChargeCents != visitCharge || got.Lines[1].ChargeCents != visitCharge || got.TotalChargeCents != 2*visitCharge {
		t.Fatalf("filed at %+v, total %d", got.Lines, got.TotalChargeCents)
	}
	sent := e.read(v.ClaimID)
	if l := sent.Lines[0]; l.ExpectedCents == nil || *l.ExpectedCents != 8437 || l.ChargeCents == nil || *l.ChargeCents != visitCharge {
		t.Fatalf("line = %+v", l)
	}
	if sent.ClaimStatus.ExpectedCents != 2*8437 {
		t.Fatalf("expected = %d, want the rate for both lines", sent.ClaimStatus.ExpectedCents)
	}
}

func TestCharge_AMissingChargeBlocksTheClaimUntilItIsSet(t *testing.T) {
	e := newEnv(t)
	e.clearCharges()
	v := e.draft(e.visit(visitDay, 45), e.visit("2027-03-12", 60))

	e.wantCodes(v, claim.CodeNoCharge)
	if v.Problems[0].Text != noVisitCharge || v.Lines[0].ChargeCents != nil || v.Lines[0].ExpectedCents == nil {
		t.Fatalf("problem = %+v, line = %+v", v.Problems[0], v.Lines[0])
	}
	e.send(v.ClaimID, http.StatusConflict, claim.SendRequest{})
	e.drain()
	if len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != 0 {
		t.Fatal("a Claim with no charge was filed")
	}

	e.charge("T1032", "visit", visitCharge)
	e.wantCodes(e.read(v.ClaimID))
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
}

func TestCharge_AChargeForAnotherUnitOfTheSameCodeIsNotThisService(t *testing.T) {
	e := newEnv(t)
	e.clearCharges()
	e.charge("T1032", "15-minute", visitCharge)

	e.wantCodes(e.draft(e.visit(visitDay, 45)), claim.CodeNoCharge)
}

func TestCharge_BelowTheRateWarnsAndDoesNotBlock(t *testing.T) {
	e := newEnv(t)
	e.charge("T1032", "visit", 8436)
	v := e.draft(e.visit(visitDay, 45), e.visit("2027-03-12", 60))

	e.wantCodes(v)
	warned := 0
	for _, w := range v.Warnings {
		if strings.HasPrefix(w, "Your charge for T1032 is below the "+v.Lines[0].PayerName+" rate") {
			warned++
		}
	}
	if warned != 1 {
		t.Fatalf("warnings = %v, want the low charge named once", v.Warnings)
	}

	e.charge("T1032", "visit", 8437)
	if got := e.read(v.ClaimID).Warnings; slices.ContainsFunc(got, func(w string) bool { return strings.Contains(w, "below the") }) {
		t.Fatalf("warnings = %v, a charge at the rate is not below it", got)
	}
}

func TestCharge_ACorrectionChargesEveryUnitAndASentVersionKeepsItsCharge(t *testing.T) {
	e := newEnv(t)
	paid := e.partlyPaid()
	e.charge("T1032", "visit", 13000)
	if got := e.read(paid.ClaimID).Lines[0].ChargeCents; got == nil || *got != visitCharge {
		t.Fatalf("a sent Claim's charge moved to %v", got)
	}
	draft := e.correct(paid.ClaimID)
	two := 2
	e.editLine(paid.ClaimID, draft.Lines[0].LineID, http.StatusOK, claim.LineEdit{Units: &two})

	e.send(paid.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()

	if got := e.lastSubmission(); got.Lines[0].ChargeCents != 26000 || got.TotalChargeCents != 26000 {
		t.Fatalf("correction = %+v", got.Lines)
	}
}

func TestCharge_AWithdrawalCarriesTheChargeOfTheClaimItWithdraws(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.acknowledge(v.PatientControlNumber, accepted())
	e.clearCharges()

	e.void(v.ClaimID, http.StatusOK, reasonWithdraw)
	e.drain()

	got := e.lastSubmission()
	if got.Resubmission == nil || !got.Resubmission.Void || got.TotalChargeCents != visitCharge {
		t.Fatalf("withdrawal = %+v", got)
	}
}

func TestCharge_AFrozenLineWithNoChargeIsNeverFiled(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.Exec(`ALTER TABLE claim_lines DISABLE TRIGGER claim_lines_frozen`)
	e.Exec(`UPDATE claim_lines SET charge_cents = NULL`)
	e.Exec(`ALTER TABLE claim_lines ENABLE TRIGGER claim_lines_frozen`)

	e.drain()

	if len(e.fake.Calls(clearinghouse.MethodSubmitClaim)) != 0 || e.submissions("dead_lettered") != 1 {
		t.Fatal("a line with no charge was filed")
	}
}

func TestCharge_APaymentAboveTheExpectedAmountShowsTheDifference(t *testing.T) {
	e := newEnv(t)
	v := e.sent()

	e.remit("TRN-9", paying(v.PatientControlNumber, 9375, clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "45", AmountCents: 2625}))

	st := e.read(v.ClaimID).ClaimStatus
	if st.State != claim.StatePaid || st.Reason != "The payer paid $93.75 on Mar 18, 2027, $9.38 more than expected." {
		t.Fatalf("status = %+v", st)
	}
}

func TestCharge_ADraftStoresNoChargeUntilItIsSent(t *testing.T) {
	e := newEnv(t)
	v := e.readyDraft()

	stored := func() int {
		return testdb.Scalar[int](t, e.DB.Admin, `SELECT COALESCE(sum(charge_cents), 0)::int FROM claim_lines WHERE version_id = $1`, v.VersionID)
	}
	if stored() != 0 {
		t.Fatal("a draft fixed its charge before the send")
	}
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	if stored() != visitCharge {
		t.Fatalf("frozen charge = %d", stored())
	}
}
