package paymentstanding_test

import (
	"database/sql"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/paymentstanding"
	"doula-cloud/api/internal/testdb"
)

func begin(t *testing.T, db *testdb.DB) *sql.Tx {
	t.Helper()
	tx, err := db.Admin.BeginTx(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = tx.Rollback() })
	return tx
}

func TestOnInvoice_ReadsItsOwnStandingRowsAndOnEngagementReadsEveryInvoices(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Rows Practice")
	invoiceID, bounced := paidInvoice(t, db, practiceID)
	point(t, db, invoiceID, bounced, paymentstanding.KindReversal, -15000)
	paid := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, method) VALUES ($1, 15000, now(), 'manual', 'cash') RETURNING id`, invoiceID)
	point(t, db, invoiceID, paid, paymentstanding.KindRefund, -4000)
	sibling := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO invoices (practice_id, contract_id, status, amount_cents, currency, reference, due_at, paid_at, billing_mode)
		 SELECT practice_id, contract_id, 'paid', 700, 'usd', 'INV-SIBLING', now(), now(), 'by_hand' FROM invoices WHERE id = $1 RETURNING id`, invoiceID)
	testdb.Scalar[string](t, db.Admin,
		`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, method) VALUES ($1, 700, now(), 'manual', 'check') RETURNING id`, sibling)
	paidInvoice(t, db, practiceID)
	engagementID := testdb.Scalar[string](t, db.Admin,
		`SELECT c.engagement_id FROM invoices i JOIN contracts c ON c.id = i.contract_id WHERE i.id = $1`, invoiceID)

	tx := begin(t, db)
	onInvoice, err := paymentstanding.OnInvoice(t.Context(), tx, invoiceID)
	if err != nil {
		t.Fatal(err)
	}
	onEngagement, err := paymentstanding.OnEngagement(t.Context(), tx, engagementID)
	if err != nil {
		t.Fatal(err)
	}

	cents := func(rows []paymentstanding.Row) (out []int64) {
		for _, row := range rows {
			out = append(out, row.Cents)
		}
		return out
	}
	if got := cents(onInvoice); !slices.Equal(got, []int64{15000, -4000}) {
		t.Errorf("OnInvoice = %v", got)
	}
	if got := cents(onEngagement); !slices.Equal(got, []int64{15000, -4000, 700}) {
		t.Errorf("OnEngagement = %v", got)
	}
}

// #1410: neither a Refund that failed nor its failure is money a document
// prints.
func TestOnInvoice_LeavesOutARefundThatFailed(t *testing.T) {
	db := testdb.New(t)
	invoiceID, paymentID := paidInvoice(t, db, testdb.SeedPractice(t, db, "Failed Practice"))
	refundID := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id, stripe_payment_reference) VALUES ($1, -4000, now(), 'refund', $2, 're_failed') RETURNING id`, invoiceID, paymentID)
	point(t, db, invoiceID, refundID, paymentstanding.KindRefundFailed, 4000)
	tx := begin(t, db)

	rows, err := paymentstanding.OnInvoice(t.Context(), tx, invoiceID)

	if err != nil || len(rows) != 1 || rows[0].Cents != 15000 {
		t.Fatalf("OnInvoice = %+v, %v, want the Payment alone", rows, err)
	}
	standing, refunded, err := paymentstanding.Read(t.Context(), tx, paymentID)
	if err != nil || standing != paymentstanding.Live || refunded != 0 {
		t.Fatalf("Read = (%s, %d, %v), want live with nothing returned", standing, refunded, err)
	}
}

func TestRowLine_NamesTheMethodAndTheDay(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Line Practice")
	newYork, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	const practiceEvening = "2027-03-02"
	for name, c := range map[string]struct {
		kind, method, stripeMethod, reference string
		wantDay, wantLabel                    string
	}{
		"by hand": {paymentstanding.KindManual, "check", "", "", "2027-03-03", "Check"},
		"card":    {paymentstanding.KindStripe, "", "card", "pi_card", practiceEvening, "Card"},
		"bank":    {paymentstanding.KindStripe, "", "us_bank_account", "pi_bank", practiceEvening, "Bank debit"},
		"unnamed": {paymentstanding.KindStripe, "", "", "pi_unnamed", practiceEvening, "Online payment"},
	} {
		t.Run(name, func(t *testing.T) {
			invoiceID, paymentID := paidInvoice(t, db, practiceID)
			if _, err := db.Admin.ExecContext(t.Context(),
				`UPDATE payments SET paid_at = '2027-03-03T02:30:00Z', kind = $2::payment_kind, method = NULLIF($3, '')::payment_method,
				        stripe_method = NULLIF($4, '')::stripe_payment_method, stripe_payment_reference = NULLIF($5, '') WHERE id = $1`,
				paymentID, c.kind, c.method, c.stripeMethod, c.reference); err != nil {
				t.Fatal(err)
			}
			point(t, db, invoiceID, paymentID, paymentstanding.KindRefund, -4000)
			tx := begin(t, db)
			rows, err := paymentstanding.OnInvoice(t.Context(), tx, invoiceID)
			if err != nil || len(rows) != 2 {
				t.Fatalf("OnInvoice = %v, %v", rows, err)
			}

			payment, refund := rows[0].Line(newYork), rows[1].Line(newYork)

			if payment.PaidOn != c.wantDay || payment.Method == nil || payment.Method.Label() != c.wantLabel || payment.AmountCents != 15000 {
				t.Errorf("payment = %+v, want %s on %s", payment, c.wantLabel, c.wantDay)
			}
			if refund.Method != nil || refund.AmountCents != -4000 {
				t.Errorf("refund = %+v", refund)
			}
		})
	}
}
