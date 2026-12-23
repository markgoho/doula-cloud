package payments_test

import (
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/pdftext"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	receiptReference = "INV-0042"
	receiptNote      = "handed over in the parking lot"
	receiptPaidCents = 150000
)

type receiptEnv struct {
	*testing.T
	db  *testdb.DB
	srv *httptest.Server
	clientMoney
	session, invoiceID string
}

func newReceiptEnv(t *testing.T) *receiptEnv {
	t.Helper()
	db := testdb.New(t)
	const uid = "client-receipt"
	me := seedClientMoney(t, db, uid, "Nadia Haddad", "nadia@example.com")
	e := &receiptEnv{T: t, db: db, srv: newClientMoneyServer(t, db), clientMoney: me, session: portalSession(t, db, uid)}
	e.exec(`UPDATE practices SET timezone = 'America/New_York', billing_name = 'Rivera Birth Services LLC',
	        billing_address_line1 = '12 Main St', billing_address_line2 = 'Suite 3', billing_address_locality = 'Rochester',
	        billing_address_region = 'NY', billing_address_postal_code = '14607', billing_phone = '585-555-0100',
	        billing_ein = '12-3456789', billing_npi = '1234567893' WHERE id = $1`, me.practiceID)
	e.invoiceID = e.invoice(me, receiptReference, invoiceStatusPaid)
	return e
}

func (e *receiptEnv) exec(query string, args ...any) {
	e.Helper()
	if _, err := e.db.Admin.ExecContext(e.Context(), query, args...); err != nil {
		e.Fatal(err)
	}
}

func (e *receiptEnv) invoice(whose clientMoney, reference, status string) string {
	e.Helper()
	return seedInvoice(e.T, e.db, whose.practiceID, whose.contractID, reference, status, receiptPaidCents, time.Now())
}

func (e *receiptEnv) paidByHand(method, day string) string {
	e.Helper()
	return testdb.Scalar[string](e.T, e.db.Admin,
		`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, method, note)
		 VALUES ($1, $2, $3::timestamptz, 'manual', $4::payment_method, $5) RETURNING id`,
		e.invoiceID, receiptPaidCents, day+"T00:00:00Z", method, receiptNote)
}

func (e *receiptEnv) paidOnline(stripeMethod string, at time.Time) string {
	e.Helper()
	return testdb.Scalar[string](e.T, e.db.Admin,
		`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, stripe_payment_reference, stripe_method)
		 VALUES ($1, $2, $3, 'stripe', 'pi_receipt', NULLIF($4, '')::stripe_payment_method) RETURNING id`,
		e.invoiceID, receiptPaidCents, at, stripeMethod)
}

func (e *receiptEnv) refund(paymentID string, cents int64, at time.Time) {
	e.Helper()
	e.exec(`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id, note)
	        VALUES ($1, $2, $3, 'refund', $4, $5)`, e.invoiceID, -cents, at, paymentID, receiptNote)
}

func (e *receiptEnv) url(engagementID, invoiceID string) string {
	return e.srv.URL + clientInvoicesPath(engagementID, "/"+invoiceID+"/receipt")
}

func (e *receiptEnv) download() (lines []string, disposition string) {
	e.Helper()
	pdf := reqtest.ExpectPDF(e.T, http.MethodGet, e.url(e.engagementID, e.invoiceID), reqtest.Session(e.session))
	return strings.Split(pdftext.Text(pdf.Body), "\n"), pdf.Disposition
}

func (e *receiptEnv) refused(engagementID, invoiceID string, want int) {
	e.Helper()
	reqtest.ExpectStatus(e.T, http.MethodGet, e.url(engagementID, invoiceID), want, reqtest.Session(e.session))
	if n := testdb.Scalar[int](e.T, e.db.Admin, `SELECT count(*) FROM activity WHERE action = 'invoice_receipt_downloaded'`); n != 0 {
		e.Fatalf("a refusal recorded %d downloads", n)
	}
}

func (e *receiptEnv) wantLines(got []string, want ...string) {
	e.Helper()
	if !slices.Equal(got, want) {
		e.Fatalf("receipt =\n%s\nwant\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}

const receiptIsForAPayment = "This is a receipt for a payment. It is not a record of care given."

func TestClientReceipt_PrintsThePaymentAndNothingClinicalAndRecordsTheClient(t *testing.T) {
	e := newReceiptEnv(t)
	e.paidByHand("check", "2027-03-02")

	lines, disposition := e.download()

	e.wantLines(lines,
		"Payment receipt",
		"Invoice number: INV-0042",
		"Practice",
		"Rivera Birth Services LLC",
		"12 Main St, Suite 3",
		"Rochester, NY, 14607",
		"Phone: 585-555-0100",
		"Client",
		"Nadia Haddad",
		"Payment",
		"For: Birth care",
		"Paid: Mar 2, 2027",
		"Method: Check",
		"Amount: $1,500.00",
		receiptIsForAPayment,
	)
	if !strings.Contains(disposition, `"payment-receipt-INV-0042.pdf"`) {
		t.Errorf("disposition = %q", disposition)
	}
	var actorKind, actor, subject, invoiceID, reference string
	if err := e.db.Admin.QueryRowContext(t.Context(),
		`SELECT actor_kind::text, actor_client_id::text, subject_id::text, diff->>'invoiceId', diff->>'reference'
		   FROM activity WHERE action = 'invoice_receipt_downloaded'`).Scan(&actorKind, &actor, &subject, &invoiceID, &reference); err != nil {
		t.Fatal(err)
	}
	if actorKind != "client" || actor != e.clientID || subject != e.engagementID || invoiceID != e.invoiceID || reference != receiptReference {
		t.Fatalf("recorded %s %s on %s about %s %s", actorKind, actor, subject, invoiceID, reference)
	}
}

func TestClientReceipt_NamesTheMethodAndThePracticesDay(t *testing.T) {
	lateEvening := time.Date(2027, 3, 3, 2, 30, 0, 0, time.UTC)
	for name, c := range map[string]struct {
		pay  func(*receiptEnv)
		want string
	}{
		"bank transfer":  {func(e *receiptEnv) { e.paidByHand("bank_transfer", "2027-03-02") }, "Bank transfer"},
		"cash":           {func(e *receiptEnv) { e.paidByHand("cash", "2027-03-02") }, "Cash"},
		"other":          {func(e *receiptEnv) { e.paidByHand("other", "2027-03-02") }, "Other"},
		"card":           {func(e *receiptEnv) { e.paidOnline("card", lateEvening) }, "Card"},
		"bank":           {func(e *receiptEnv) { e.paidOnline("us_bank_account", lateEvening) }, "Bank debit"},
		"online unnamed": {func(e *receiptEnv) { e.paidOnline("", lateEvening) }, "Online payment"},
	} {
		t.Run(name, func(t *testing.T) {
			e := newReceiptEnv(t)
			c.pay(e)

			lines, _ := e.download()

			if !slices.Contains(lines, "Paid: Mar 2, 2027") || !slices.Contains(lines, "Method: "+c.want) {
				t.Fatalf("receipt = %q, want Mar 2, 2027 by %s", lines, c.want)
			}
			if text := strings.Join(lines, "\n"); strings.Contains(text, receiptNote) || strings.Contains(text, "pi_") {
				t.Fatalf("receipt carries a note or a Stripe id: %q", text)
			}
		})
	}
}

func TestClientReceipt_ListsEachRefundWithItsDayAndWhatIsLeft(t *testing.T) {
	noon := func(day int) time.Time { return time.Date(2027, 3, day, 16, 0, 0, 0, time.UTC) }
	afterPayment := func(lines []string) []string { return lines[slices.Index(lines, "Amount: $1,500.00")+1:] }

	t.Run("partial, recorded out of order", func(t *testing.T) {
		e := newReceiptEnv(t)
		payment := e.paidOnline("card", noon(2))
		e.refund(payment, 10000, noon(12))
		e.refund(payment, 1234, time.Date(2027, 3, 10, 3, 59, 0, 0, time.UTC))

		lines, _ := e.download()

		e.wantLines(afterPayment(lines), "Refunds", "Mar 9, 2027 | Refund | -$12.34", "Mar 12, 2027 | Refund | -$100.00",
			"Paid after refunds: $1,387.66", receiptIsForAPayment)
	})
	t.Run("whole", func(t *testing.T) {
		e := newReceiptEnv(t)
		e.refund(e.paidByHand("check", "2027-03-02"), receiptPaidCents, noon(9))

		lines, _ := e.download()

		e.wantLines(afterPayment(lines), "Refunds", "Mar 9, 2027 | Refund | -$1,500.00", "Paid after refunds: $0.00", receiptIsForAPayment)
	})
}

func TestClientReceipt_ReversedPaymentIsLeftOutOfALaterOne(t *testing.T) {
	e := newReceiptEnv(t)
	bounced := e.paidByHand("check", "2027-03-01")
	e.exec(`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id, reason)
	        VALUES ($1, $2, now(), 'reversal', $3, 'bounced')`, e.invoiceID, -receiptPaidCents, bounced)
	e.refused(e.engagementID, e.invoiceID, http.StatusConflict)

	e.paidByHand("cash", "2027-03-05")
	lines, _ := e.download()

	if !slices.Contains(lines, "Method: Cash") || slices.Contains(lines, "Method: Check") || slices.Contains(lines, "Refunds") {
		t.Fatalf("receipt = %q, want only the Payment that stands", lines)
	}
}

func TestClientReceipt_SaysWhatThePracticeHasNotProvided(t *testing.T) {
	e := newReceiptEnv(t)
	e.exec(`UPDATE practices SET name = 'Rivera Doulas', billing_name = NULL, billing_address_line1 = NULL, billing_address_line2 = NULL,
	        billing_address_locality = NULL, billing_address_region = NULL, billing_address_postal_code = NULL, billing_phone = NULL
	        WHERE id = $1`, e.practiceID)
	e.exec(`UPDATE engagements SET kind = 'postpartum' WHERE id = $1`, e.engagementID)
	e.paidByHand("check", "2027-03-02")

	lines, _ := e.download()

	for _, want := range []string{"Rivera Doulas", "Address: not provided", "Phone: not provided", "For: Postpartum care"} {
		if !slices.Contains(lines, want) {
			t.Errorf("receipt lacks %q: %q", want, lines)
		}
	}
}

func TestClientReceipt_RefusesAnInvoiceThatIsNotPaid(t *testing.T) {
	e := newReceiptEnv(t)
	for _, status := range []string{invoiceStatusOpen, invoiceStatusVoid, invoiceStatusUncollectible} {
		e.refused(e.engagementID, e.invoice(e.clientMoney, "INV-"+status, status), http.StatusConflict)
	}
}

func TestClientReceipt_RefusesWhatIsNotHers(t *testing.T) {
	e := newReceiptEnv(t)
	e.paidByHand("check", "2027-03-02")
	other := seedClientMoney(t, e.db, "client-receipt-other", "Other Client", "other@example.com")
	theirs := e.invoice(other, "INV-theirs", invoiceStatusPaid)
	seedManualPayment(t, e.db, theirs, methodCheck, "n")
	second := testdb.Scalar[string](t, e.db.Admin,
		`INSERT INTO engagements (client_id, practice_id, kind) VALUES ($1, $2, 'birth') RETURNING id`, e.clientID, e.practiceID)

	e.refused(e.engagementID, theirs, http.StatusNotFound)
	e.refused(other.engagementID, theirs, http.StatusForbidden)
	e.refused(second, e.invoiceID, http.StatusNotFound)
	e.refused(e.engagementID, notAUUID, http.StatusNotFound)
	reqtest.ExpectStatus(t, http.MethodGet, e.url(e.engagementID, e.invoiceID), http.StatusUnauthorized)
}
