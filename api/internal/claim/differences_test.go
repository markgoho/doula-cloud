package claim_test

import (
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/internalauth"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	upstateRate = 8437
	cityRate    = 9375
	cutToFifty  = 5000
	workerKey   = "worker-secret"
	limitCode   = "119"
	ownWords    = "Millie Boyd ID ZZ99999Z"
)

// settledLine is one line of a remittance on a Claim of one Visit.
func settledLine(pcn string, l clearinghouse.RemittedLine) clearinghouse.RemittedClaim {
	l.ControlNumber = "1"
	return clearinghouse.RemittedClaim{PatientControlNumber: pcn, PayerClaimNumber: payerNumber, StatusCode: "1", PaidCents: l.PaidCents, Lines: []clearinghouse.RemittedLine{l}}
}

func contractual(cents int64) clearinghouse.Adjustment {
	return clearinghouse.Adjustment{GroupCode: "CO", ReasonCode: "45", AmountCents: cents}
}

func (e *env) settledAs(charge int, l clearinghouse.RemittedLine) claim.LinePaid {
	e.T.Helper()
	e.clearCharges()
	e.charge(codeVisit, "visit", charge)
	v := e.sent()
	e.remit("TRN-1", settledLine(v.PatientControlNumber, l))
	paid := e.read(v.ClaimID).Lines[0].Paid
	if paid == nil {
		e.T.Fatal("the line does not say what the payer paid")
	}
	return *paid
}

func TestLine_SaysHowWhatThePayerPaidCompares(t *testing.T) {
	for name, c := range map[string]struct {
		charge int
		line   clearinghouse.RemittedLine
		want   claim.Comparison
		cents  int64
		floor  bool
	}{
		"the expected amount":                 {12_000, clearinghouse.RemittedLine{PaidCents: upstateRate}, claim.AsExpected, 0, false},
		"less":                                {12_000, clearinghouse.RemittedLine{PaidCents: cutToFifty}, claim.PaidLess, 3437, false},
		"more":                                {12_000, clearinghouse.RemittedLine{PaidCents: cityRate}, claim.PaidMore, 938, false},
		"the rest from the Client":            {12_000, clearinghouse.RemittedLine{PaidCents: 8000, Adjustments: []clearinghouse.Adjustment{{GroupCode: "PR", ReasonCode: "2", AmountCents: 437}}}, claim.AsExpected, 0, false},
		"a charge that hides a higher rate":   {upstateRate, clearinghouse.RemittedLine{PaidCents: upstateRate}, claim.CannotTell, 0, false},
		"a charge under the rate":             {8000, clearinghouse.RemittedLine{PaidCents: 8000}, claim.CannotTell, 0, false},
		"a hidden rate the payer allows":      {upstateRate, clearinghouse.RemittedLine{PaidCents: upstateRate, AllowedCents: new(int64(cityRate))}, claim.PaidMore, 938, false},
		"the whole of a charge over the rate": {9000, clearinghouse.RemittedLine{PaidCents: 9000}, claim.PaidMore, 563, true},
	} {
		t.Run(name, func(t *testing.T) {
			got := newEnv(t).settledAs(c.charge, c.line)
			if got.Compared != c.want || got.DifferenceCents != c.cents || got.AtLeast != c.floor || *got.PaidCents != c.line.PaidCents {
				t.Errorf("paid = %+v", got)
			}
		})
	}
}

func TestLine_APaymentTakenBackIsNotShownOnIt(t *testing.T) {
	e := newEnv(t)
	v := e.sent()
	e.remit("TRN-1", paying(v.PatientControlNumber, upstateRate))
	e.aDayPasses()
	back := paying(v.PatientControlNumber, -upstateRate)
	back.StatusCode = "22"
	e.remit("TRN-2", back)

	if got := e.read(v.ClaimID).Lines[0].Paid; got != nil {
		t.Errorf("paid = %+v", got)
	}
}

func TestLine_GivesThePayersReasonOnlyWhereTheClaimHasMoreThanOneLine(t *testing.T) {
	e := newEnv(t)
	first, second := e.visit("2027-03-01T15:00:00Z", 45), e.visit("2027-03-02T15:00:00Z", 45)
	v := e.draft(first, second)
	e.send(v.ClaimID, http.StatusOK, claim.SendRequest{})
	e.drain()
	e.remit("TRN-1", clearinghouse.RemittedClaim{PatientControlNumber: v.PatientControlNumber, StatusCode: "1", PaidCents: upstateRate, Lines: []clearinghouse.RemittedLine{
		{ControlNumber: "1", PaidCents: upstateRate},
		{ControlNumber: "2", Adjustments: []clearinghouse.Adjustment{{GroupCode: "CO", ReasonCode: limitCode, AmountCents: 12_000}}},
	}})

	lines := e.read(v.ClaimID).Lines
	if len(lines[0].Paid.Reasons) != 0 || lines[0].Paid.Compared != claim.AsExpected {
		t.Errorf("the paid line = %+v", lines[0].Paid)
	}
	if got := lines[1].Paid; got.Compared != claim.PaidLess || len(got.Reasons) != 1 || got.Reasons[0] != "The most this program pays for this service has been reached." {
		t.Errorf("the unpaid line = %+v", got)
	}
}

// practices writes settled Claims for several Practices from one real one, so
// the comparison runs on rows the real intake wrote.
type practices struct {
	*env
	paid claim.View
	made int
}

func newPractices(t *testing.T, l clearinghouse.RemittedLine) *practices {
	t.Helper()
	e := newEnv(t)
	v := e.sent()
	e.remit("TRN-1", settledLine(v.PatientControlNumber, l))
	return &practices{env: e, paid: v}
}

// more copies the settled Claim: n more of them in the Practice named.
func (p *practices) more(practiceID string, n int) {
	p.T.Helper()
	for range n {
		p.made++
		p.Exec(`WITH src AS (SELECT cl.*, v.id AS vid FROM claim_lines cl JOIN claim_versions v ON v.id = cl.version_id WHERE v.claim_id = $1),
		 c AS (INSERT INTO claims (practice_id, engagement_id) SELECT $2, engagement_id FROM claims WHERE id = $1 RETURNING id),
		 v AS (INSERT INTO claim_versions (practice_id, claim_id, version, frequency_code, patient_control_number)
		       SELECT $2, c.id, 1, '1', 'COPY' || $3::text FROM c RETURNING id, claim_id),
		 l AS (INSERT INTO claim_lines (practice_id, version_id, position, visit_id, service_date, payer_id, program_id, payer_period_id, service_id,
		         procedure_code, units, place_of_service, diagnosis_code, rendering_staff_id, region, expected_cents, charge_cents)
		       SELECT $2, v.id, 1, src.visit_id, src.service_date, src.payer_id, src.program_id, src.payer_period_id, src.service_id,
		              src.procedure_code, 1, src.place_of_service, src.diagnosis_code, src.rendering_staff_id, src.region, src.expected_cents, src.charge_cents
		         FROM src, v RETURNING id),
		 p AS (INSERT INTO claim_payments (practice_id, claim_id, version_id, file_id, trace_number, status_code, paid_cents, received_at)
		       SELECT $2, v.claim_id, v.id, pay.file_id, 'COPY' || $3::text, '1', pay.paid_cents, pay.received_at
		         FROM v, claim_payments pay WHERE pay.claim_id = $1 RETURNING id)
		 INSERT INTO claim_payment_lines (practice_id, payment_id, line_id, control_number, paid_cents, allowed_cents, adjustments, remark_codes)
		 SELECT $2, p.id, l.id, '1', pl.paid_cents, pl.allowed_cents, pl.adjustments, pl.remark_codes
		   FROM p, l, claim_payment_lines pl JOIN claim_payments pay ON pay.id = pl.payment_id WHERE pay.claim_id = $1`,
			p.paid.ClaimID, practiceID, strconv.Itoa(p.made))
	}
}

func (p *practices) another() string {
	p.T.Helper()
	return testdb.Scalar[string](p.T, p.DB.Admin, `INSERT INTO practices (name, timezone) VALUES ('Finger Lakes Doulas', 'America/New_York') RETURNING id`)
}

func (p *practices) compared() claim.Differences {
	p.T.Helper()
	handler := claim.DifferencesHandler(p.DB.App, internalauth.FromSecret(workerKey))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		handler.ServeHTTP(w, r.WithContext(clock.Into(r.Context(), func() time.Time { return p.now })))
	}))
	p.T.Cleanup(srv.Close)
	reqtest.ExpectStatus(p.T, http.MethodPost, srv.URL, http.StatusUnauthorized)
	return reqtest.Expect[claim.Differences](p.T, http.MethodPost, srv.URL, http.StatusOK, reqtest.Header("X-Internal-Secret", workerKey))
}

func ruleIDs(d claim.RecurringDifference) string {
	ids := []string{}
	for _, r := range d.Rules {
		ids = append(ids, r.ID)
	}
	return strings.Join(ids, ",")
}

func TestRecurring_NeedsThreeClaimsInTwoPracticesOrSixInOne(t *testing.T) {
	p := newPractices(t, clearinghouse.RemittedLine{PaidCents: cutToFifty, Adjustments: []clearinghouse.Adjustment{contractual(3437)}})
	wantNone := func(when string) {
		t.Helper()
		if got := p.compared(); len(got.Recurring) != 0 {
			t.Fatalf("%s: recurring = %+v", when, got.Recurring)
		}
	}
	wantNone("one Claim")
	other := p.another()
	p.more(other, 1)
	wantNone("two Claims in two Practices")
	p.more(p.Practice.ID, 1)

	got := p.compared()
	if len(got.Recurring) != 1 {
		t.Fatalf("three Claims in two Practices: %+v", got)
	}
	d := got.Recurring[0]
	if d.Claims != 3 || d.Practices != 2 || d.Compared != claim.PaidLess || d.PayerName != payerName || d.ProcedureCode != codeVisit ||
		ruleIDs(d) != "N3,N5" || d.Rules[0].Rule == "" || d.LastOn == "" ||
		len(d.Amounts) != 1 || d.Amounts[0].SettledCents != cutToFifty || *d.Amounts[0].ExpectedCents != upstateRate || d.Amounts[0].Claims != 3 || d.Amounts[0].Codes[0] != "45" {
		t.Errorf("difference = %+v", d)
	}

	p.Exec(`DELETE FROM claim_payments WHERE practice_id = $1`, other)
	p.more(p.Practice.ID, 3)
	wantNone("five Claims in one Practice")
	p.more(p.Practice.ID, 1)
	if got := p.compared().Recurring; len(got) != 1 || got[0].Claims != 6 || got[0].Practices != 1 {
		t.Errorf("six Claims in one Practice: %+v", got)
	}
}

func TestRecurring_NamesTheRuleTheAmountOrTheCodeSpeaksAgainst(t *testing.T) {
	denied := func(code string) clearinghouse.RemittedLine {
		return clearinghouse.RemittedLine{Adjustments: []clearinghouse.Adjustment{{GroupCode: "CO", ReasonCode: code, AmountCents: 12_000}}}
	}
	for name, c := range map[string]struct {
		line clearinghouse.RemittedLine
		want string
	}{
		"the city's rate upstate": {clearinghouse.RemittedLine{PaidCents: cityRate}, "N6,N7,N8,N3,N5"},
		"another amount":          {clearinghouse.RemittedLine{PaidCents: 9000}, "N3,N5"},
		"the limit reached":       {denied(limitCode), "N10"},
		"sent too late":           {denied("29"), "N45"},
		"the wrong code":          {denied("181"), "N1"},
	} {
		t.Run(name, func(t *testing.T) {
			p := newPractices(t, c.line)
			p.more(p.another(), 2)

			got := p.compared()

			if len(got.Recurring) != 1 || ruleIDs(got.Recurring[0]) != c.want {
				t.Errorf("differences = %+v, want the rules %s", got, c.want)
			}
		})
	}
}

func TestRecurring_KeepsAnUnderpaymentApartFromAnOverpayment(t *testing.T) {
	p := newPractices(t, clearinghouse.RemittedLine{PaidCents: cutToFifty})
	p.more(p.another(), 3)
	p.more(p.Practice.ID, 2)
	p.Exec(`UPDATE claim_payment_lines SET paid_cents = 9000
	         WHERE payment_id IN (SELECT id FROM claim_payments WHERE trace_number IN ('COPY1', 'COPY2', 'COPY4'))`)

	got := p.compared().Recurring

	if len(got) != 2 || got[0].Compared != claim.PaidLess || got[1].Compared != claim.PaidMore || got[0].Claims != 3 || got[1].Claims != 3 {
		t.Errorf("recurring = %+v", got)
	}
}

func TestRecurring_CountsWhatItCannotJudge(t *testing.T) {
	t.Run("a charge equal to the expected amount", func(t *testing.T) {
		p := newPractices(t, clearinghouse.RemittedLine{PaidCents: 12_000})
		p.Exec(`ALTER TABLE claim_lines DISABLE TRIGGER USER`)
		p.Exec(`UPDATE claim_lines SET expected_cents = 12000`)
		p.more(p.another(), 5)
		if got := p.compared(); got.CannotTell != 6 || got.Lines != 6 || len(got.Recurring) != 0 {
			t.Errorf("differences = %+v", got)
		}
	})
	t.Run("a denial no rule answers for", func(t *testing.T) {
		p := newPractices(t, clearinghouse.RemittedLine{Adjustments: []clearinghouse.Adjustment{{GroupCode: "CO", ReasonCode: "27", AmountCents: 12_000}}})
		p.more(p.another(), 5)
		if got := p.compared(); got.NoRule != 6 || len(got.Recurring) != 0 {
			t.Errorf("differences = %+v", got)
		}
	})
	t.Run("what was expected", func(t *testing.T) {
		p := newPractices(t, clearinghouse.RemittedLine{PaidCents: upstateRate})
		p.more(p.another(), 5)
		if got := p.compared(); got.CannotTell+got.NoRule+len(got.Recurring) != 0 || got.Lines != 6 {
			t.Errorf("differences = %+v", got)
		}
	})
}

func TestRecurring_LeavesOutTestPracticesOldPaymentsAndVoids(t *testing.T) {
	for name, statement := range map[string]string{
		"a Practice for testing": `UPDATE practices SET for_testing = true`,
		"91 days ago":            `UPDATE claim_payments SET received_at = received_at - interval '91 days'`,
		"a reversal":             `UPDATE claim_payments SET status_code = '22'`,
	} {
		t.Run(name, func(t *testing.T) {
			p := newPractices(t, clearinghouse.RemittedLine{PaidCents: cutToFifty})
			p.more(p.another(), 5)
			p.Exec(statement)
			if got := p.compared(); got.Lines != 0 {
				t.Errorf("differences = %+v", got)
			}
		})
	}
}

func TestRecurring_SaysNothingThatNamesAPersonAClaimOrAPractice(t *testing.T) {
	p := newPractices(t, clearinghouse.RemittedLine{PaidCents: cutToFifty, RemarkCodes: []string{ownWords, "MA01"},
		Adjustments: []clearinghouse.Adjustment{{GroupCode: "CO", ReasonCode: "253", AmountCents: 3437, Description: ownWords}}})
	p.more(p.another(), 2)
	p.Exec(`UPDATE claim_payments SET payer_name = $1`, ownWords)

	got := p.compared()

	body, err := json.Marshal(got)
	if err != nil || len(got.Recurring) != 1 {
		t.Fatalf("differences = %+v, %v", got, err)
	}
	for what, private := range map[string]string{
		"the payer's own words": ownWords, "the control number": p.paid.PatientControlNumber, "the Claim": p.paid.ClaimID,
		"the Practice": p.Practice.ID, "the Practice's name": "Finger Lakes Doulas", "the deposit": "TRN-1", "the day of care": p.paid.Lines[0].ServiceDate,
		"the Doula": p.paid.Lines[0].RenderingName, "the Client": "Okafor",
	} {
		if strings.Contains(string(body), private) {
			t.Errorf("the answer carries %s", what)
		}
	}
	if codes := got.Recurring[0].Amounts[0].Codes; strings.Join(codes, ",") != "253,MA01,another code" {
		t.Errorf("codes = %v", codes)
	}
}
