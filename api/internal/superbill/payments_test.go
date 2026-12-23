package superbill_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/pdftext"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/superbill"
	"doula-cloud/api/internal/testdb"
)

const recordersNote = "handed over in the parking lot"

func (e *env) byHand(method string, cents int64, day string) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, method, note)
		 VALUES ($1, $2, $3::timestamptz, 'manual', $4::payment_method, $5) RETURNING id`, e.invoice(), cents, day+"T00:00:00Z", method, recordersNote)
}

func (e *env) byStripe(method string, cents int64, at time.Time) string {
	e.T.Helper()
	return testdb.Scalar[string](e.T, e.DB.Admin,
		`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, stripe_payment_reference, stripe_method)
		 VALUES ($1, $2, $3, 'stripe', 'pi_' || gen_random_uuid(), NULLIF($4, '')::stripe_payment_method) RETURNING id`, e.invoice(), cents, at, method)
}

func (e *env) undo(kind, paymentID string, cents int64, at time.Time) {
	e.T.Helper()
	e.Exec(`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id, reason, note)
		 SELECT invoice_id, $2, $3, $4::payment_kind, id, CASE WHEN $4 = 'reversal' THEN 'bounced' END, CASE WHEN $4 = 'refund' THEN $5 END
		   FROM payments WHERE id = $1`, paymentID, cents, at, kind, recordersNote)
}

func (e *env) pdfLines(id string) []string {
	e.T.Helper()
	return strings.Split(pdftext.Text(reqtest.ExpectPDF(e.T, http.MethodGet, e.pdfURL(id), e.SignedIn).Body), "\n")
}

func (e *env) portalPDFURL(id string) string {
	return e.portalURL(e.Engagement.ID, "/"+id+"/pdf")
}

// wantFrozenEverywhere checks that Staff and the Client both still read want.
func (e *env) wantFrozenEverywhere(id string, want []string) {
	e.T.Helper()
	wantLines(e.T, e.pdfLines(id), want...)
	wantLines(e.T, strings.Split(pdftext.Text(reqtest.ExpectPDF(e.T, http.MethodGet, e.portalPDFURL(id), e.AsClient).Body), "\n"), want...)
}

// paymentsPrinted is the PDF from its Payments heading to the total.
func paymentsPrinted(t *testing.T, lines []string) []string {
	t.Helper()
	from := slices.Index(lines, "Payments")
	to := slices.IndexFunc(lines, func(l string) bool { return strings.HasPrefix(l, "Total paid for the whole course of care") })
	if from < 0 || to < from {
		t.Fatalf("no Payments section before its total in %q", lines)
	}
	return lines[from+1 : to+1]
}

func wantLines(t *testing.T, got []string, want ...string) {
	t.Helper()
	if !slices.Equal(got, want) {
		t.Fatalf("lines =\n%s\nwant\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}

func newYork(t *testing.T, opts ...fixture.SceneOption) *env {
	t.Helper()
	e := newEnv(t, opts...)
	e.Exec(`UPDATE practices SET timezone = 'America/New_York' WHERE id = $1`, e.Practice.ID)
	return e
}

func (e *env) expectFrozenSum(id string) {
	e.T.Helper()
	var paid, rows int64
	if err := e.DB.Admin.QueryRowContext(e.T.Context(),
		`SELECT s.amount_paid_cents, (SELECT COALESCE(SUM(amount_cents), 0) FROM superbill_payments WHERE superbill_id = s.id) FROM superbills s WHERE s.id = $1`, id,
	).Scan(&paid, &rows); err != nil {
		e.T.Fatal(err)
	}
	if paid != rows {
		e.T.Fatalf("amount paid %d and the Payments printed %d disagree", paid, rows)
	}
}

func TestPayments_EachStandingOneAndEachRefundIsPrintedAndTheyAddUp(t *testing.T) {
	e := newYork(t)
	noon := func(day int) time.Time { return time.Date(2027, 3, day, 16, 0, 0, 0, time.UTC) }
	partly := e.byHand("check", 10000, "2027-03-01")
	fully := e.byStripe("card", 20000, noon(2))
	bounced := e.byHand("check", 40000, "2027-03-03")
	e.byStripe("us_bank_account", 30000, noon(4))
	e.byStripe("", 5000, noon(5))
	e.byHand("bank_transfer", 700, "2027-03-06")
	e.byHand("cash", 800, "2027-03-07")
	e.byHand("other", 900, "2027-03-08")
	e.undo("refund", partly, -1234, noon(9))
	e.undo("refund", partly, -100, noon(10))
	e.undo("refund", fully, -20000, noon(11))
	e.undo("reversal", bounced, -40000, noon(12))
	draft := e.draftCharging(1000)

	e.issue(draft.SuperbillID)

	lines := e.pdfLines(draft.SuperbillID)
	wantLines(t, paymentsPrinted(t, lines),
		"Mar 1, 2027 | Check | $100.00",
		"Mar 2, 2027 | Card | $200.00",
		"Mar 4, 2027 | Bank debit | $300.00",
		"Mar 5, 2027 | Online payment | $50.00",
		"Mar 6, 2027 | Bank transfer | $7.00",
		"Mar 7, 2027 | Cash | $8.00",
		"Mar 8, 2027 | Other | $9.00",
		"Mar 9, 2027 | Refund | -$12.34",
		"Mar 10, 2027 | Refund | -$1.00",
		"Mar 11, 2027 | Refund | -$200.00",
		"Total paid for the whole course of care: $460.66",
	)
	e.expectFrozenSum(draft.SuperbillID)
	text := strings.ToLower(strings.Join(lines, "\n"))
	for _, never := range []string{recordersNote, "bounced", "$400.00", "proof of payment", "accept", "pi_"} {
		if strings.Contains(text, never) {
			t.Errorf("the PDF carries %q:\n%s", never, text)
		}
	}
}

func TestPayments_ADayIsThePracticesAndATypedDayIsTheOneTyped(t *testing.T) {
	e := newYork(t)
	card := e.byStripe("card", 10000, time.Date(2027, 3, 3, 2, 30, 0, 0, time.UTC))
	e.byHand("check", 5000, "2027-03-02")
	e.undo("refund", card, -500, time.Date(2027, 3, 16, 3, 59, 0, 0, time.UTC))
	draft := e.draftCharging(1000)

	e.issue(draft.SuperbillID)

	wantLines(t, paymentsPrinted(t, e.pdfLines(draft.SuperbillID)),
		"Mar 2, 2027 | Card | $100.00",
		"Mar 2, 2027 | Check | $50.00",
		"Mar 15, 2027 | Refund | -$5.00",
		"Total paid for the whole course of care: $145.00",
	)
}

func TestPayments_AreFrozenAtIssueWhateverIsRecordedLaterInTheSameSecond(t *testing.T) {
	e := newPortalEnv(t)
	first := e.byStripe("card", 10000, today)
	draft := e.draftCharging(9000)
	e.issue(draft.SuperbillID)
	before := e.pdfLines(draft.SuperbillID)
	wantLines(t, paymentsPrinted(t, before),
		"Mar 20, 2027 | Card | $100.00", "Total paid for the whole course of care: $100.00")

	e.byStripe("card", 1000, today)
	byHand := e.byHand("check", 3000, todayDay)
	e.wantFrozenEverywhere(draft.SuperbillID, before)

	e.undo("refund", first, -2500, today)
	e.undo("reversal", byHand, -3000, today)
	wantLines(t, e.pdfLines(draft.SuperbillID), before...)
	e.expectFrozenSum(draft.SuperbillID)
	reqtest.ExpectStatus(t, http.MethodGet, e.portalPDFURL(draft.SuperbillID), http.StatusConflict, e.AsClient)
}

func TestPayments_ASuperbillIssuedBeforeTheyWereFrozenStillRenders(t *testing.T) {
	e := newEnv(t)
	draft := e.startDraft()
	e.Exec(`UPDATE superbills SET status = 'issued', reference = 'SB-0001', issued_at = now(), issued_on = '2027-03-20',
	        amount_paid_cents = 10000, client_given_name = 'Nadia' WHERE id = $1`, draft.SuperbillID)

	lines := e.pdfLines(draft.SuperbillID)

	if slices.Contains(lines, "Payments") || !slices.Contains(lines, "Total paid for the whole course of care: $100.00") {
		t.Fatalf("lines = %q, want the total and no empty Payments section", lines)
	}
}

func TestPayments_TheDatabaseRefusesAChangeOnceIssued(t *testing.T) {
	e := newEnv(t)
	draft := e.paidDraft()
	const insert = `INSERT INTO superbill_payments (practice_id, superbill_id, position, payment_id, kind, paid_on, method, amount_cents)
		SELECT s.practice_id, s.id, 9, p.id, 'payment', '2027-03-01', 'cash', 1 FROM superbills s, payments p WHERE s.id = $1`
	e.Exec(insert, draft.SuperbillID)
	e.Exec(`DELETE FROM superbill_payments WHERE superbill_id = $1`, draft.SuperbillID)
	e.issue(draft.SuperbillID)

	for _, status := range []string{"issued", "voided"} {
		e.Exec(`UPDATE superbills SET status = $2::superbill_status WHERE id = $1`, draft.SuperbillID, status)
		for _, statement := range []string{
			insert,
			`UPDATE superbill_payments SET amount_cents = 1 WHERE superbill_id = $1`,
			`DELETE FROM superbill_payments WHERE superbill_id = $1`,
		} {
			if _, err := e.DB.Admin.ExecContext(t.Context(), statement, draft.SuperbillID); err == nil {
				t.Errorf("%s: %s succeeded, want the database to refuse it", status, statement)
			}
		}
	}
}

func TestPayments_RowsAreReadOnlyByThePracticeAndTheClientOnAnIssuedSuperbill(t *testing.T) {
	db := testdb.New(t)
	p, otherPractice := fixture.Practice(t, db), fixture.Practice(t, db)
	hers, someoneElses := fixture.Engagement(t, db, p), fixture.Engagement(t, db, p)
	seed := func(engagementID, status string) {
		id := testdb.Scalar[string](t, db.Admin, `INSERT INTO superbills (practice_id, engagement_id) VALUES ($1, $2) RETURNING id`, p.ID, engagementID)
		contract := testdb.Scalar[string](t, db.Admin,
			`INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at) VALUES ($1, 'signed', 'Prose', 100, now(), now()) ON CONFLICT (engagement_id) WHERE status <> 'voided' DO UPDATE SET prose = 'Prose' RETURNING id`, engagementID)
		payment := testdb.Scalar[string](t, db.Admin,
			`WITH i AS (INSERT INTO invoices (practice_id, contract_id, status, amount_cents, currency, reference, due_at, paid_at, billing_mode)
			            VALUES ($1, $2, 'paid', 100, 'usd', 'INV-TEST', now(), now(), 'by_hand') RETURNING id)
			 INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, method) SELECT id, 100, now(), 'manual', 'cash' FROM i RETURNING id`, p.ID, contract)
		for _, statement := range []string{
			`INSERT INTO superbill_payments (practice_id, superbill_id, position, payment_id, kind, paid_on, method, amount_cents)
			 SELECT practice_id, id, 0, '` + payment + `', 'payment', '2027-03-01', 'cash', 100 FROM superbills WHERE id = $1`,
			`UPDATE superbills SET status = '` + status + `' WHERE id = $1`,
		} {
			if _, err := db.Admin.ExecContext(t.Context(), statement, id); err != nil {
				t.Fatal(err)
			}
		}
	}
	seed(hers.ID, "issued")
	seed(hers.ID, "draft")
	seed(hers.ID, "voided")
	seed(someoneElses.ID, "issued")

	const count = `SELECT count(*) FROM superbill_payments`
	if n := testdb.Scalar[int](t, db.App, count); n != 0 {
		t.Errorf("no session reads %d rows, want 0", n)
	}
	for name, c := range map[string]struct {
		as   testdb.SessionVar
		want int
	}{
		"the Practice":     {testdb.Practice(p.ID), 4},
		"another Practice": {testdb.Practice(otherPractice.ID), 0},
		"the Client":       {testdb.Client(hers.Client.ID), 1},
	} {
		t.Run(name, func(t *testing.T) {
			if n := testdb.Scalar[int](t, db.BeginAs(t, c.as), count); n != c.want {
				t.Errorf("reads %d rows, want %d", n, c.want)
			}
		})
	}
}

func pagesOf(t *testing.T, f superbill.Frozen) [][]string {
	t.Helper()
	body, err := superbill.RenderPDF(f)
	if err != nil {
		t.Fatal(err)
	}
	var pages [][]string
	for stream := range strings.SplitSeq(string(body), "endstream") {
		if text := pdftext.Text([]byte(stream + "endstream")); text != "" {
			pages = append(pages, strings.Split(text, "\n"))
		}
	}
	return pages
}

func manyPayments(n int) superbill.Frozen {
	f := frozen(superbill.FrozenLine{ServiceDate: firstDay, ServiceType: superbill.Prenatal, ProcedureCode: procedureVisit,
		Units: 4, PlaceOfService: "12", DiagnosisCode: diagnosisInstruction, ChargeCents: 15000, StaffName: new("Maya Okonkwo"), StaffNPI: new(npi)})
	f.AmountPaidCents = 0
	card := paymentstanding.Card
	for i := range n {
		p := superbill.FrozenPayment{PaidOn: time.Date(2026, 9, 1+7*i, 0, 0, 0, 0, time.UTC).Format(time.DateOnly), Method: &card, AmountCents: 7500}
		if i%9 == 8 {
			p.Method, p.AmountCents = nil, -2550
		}
		f.Payments = append(f.Payments, p)
		f.AmountPaidCents += p.AmountCents
	}
	return f
}

func TestRenderPDF_ManyPaymentsRunOntoASecondPageInOrder(t *testing.T) {
	f := manyPayments(40)

	pages := pagesOf(t, f)

	want := slices.DeleteFunc(f.Text(), func(l string) bool { return l == "" })
	got := slices.Concat(pages...)
	if i, j := slices.Index(want, "Payments"), slices.Index(got, "Payments"); i < 0 || j < 0 || !slices.Equal(got[j:], want[i:]) {
		t.Fatalf("text from Payments on = %q, want %q", got, want)
	}
	if len(pages) != 2 {
		t.Fatalf("pages = %d, want 2", len(pages))
	}
}

func TestRenderPDF_NoPageEndsOnAHeadingOrOpensOnTheTotalPaid(t *testing.T) {
	for payments := range 4 {
		for lines := range 12 {
			f := manyPayments(payments)
			for range lines {
				f.Lines = append(f.Lines, f.Lines[0])
			}
			for _, page := range pagesOf(t, f) {
				if last := page[len(page)-1]; last == "Payments" || last == "Services" {
					t.Errorf("%d lines, %d Payments: %q is the last thing on a page", lines+1, payments, last)
				}
				if strings.HasPrefix(page[0], "Total paid") {
					t.Errorf("%d lines, %d Payments: a page opens on the total paid", lines+1, payments)
				}
			}
		}
	}
}
