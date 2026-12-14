package payments_test

import (
	"database/sql"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/testdb"
)

// These tests call the two SECURITY DEFINER functions a Client's pay screen
// writes through, as a Client-portal session (db.App with only
// app.current_client_id set), because a Client has no UPDATE policy on
// invoices and these functions are her only write.

const piOther = "pi_other"

func attachedPaymentIntent(t *testing.T, tx *sql.Tx, invoiceID, paymentIntentID string) sql.NullString {
	t.Helper()
	var held sql.NullString
	if err := tx.QueryRowContext(t.Context(), `SELECT invoice_attach_payment_intent($1, $2)`, invoiceID, paymentIntentID).Scan(&held); err != nil {
		t.Fatalf("invoice_attach_payment_intent: %v", err)
	}
	return held
}

func forgottenAttempt(t *testing.T, tx *sql.Tx, invoiceID, paymentIntentID string) sql.NullInt64 {
	t.Helper()
	var attempt sql.NullInt64
	if err := tx.QueryRowContext(t.Context(), `SELECT invoice_forget_payment_intent($1, $2)`, invoiceID, paymentIntentID).Scan(&attempt); err != nil {
		t.Fatalf("invoice_forget_payment_intent: %v", err)
	}
	return attempt
}

func storedPaymentIntentAndAttempt(t *testing.T, q testdb.Querier, invoiceID string) (sql.NullString, int) {
	t.Helper()
	var stored sql.NullString
	var attempt int
	if err := q.QueryRowContext(t.Context(),
		`SELECT stripe_payment_intent_id, payment_intent_attempt FROM invoices WHERE id = $1`, invoiceID,
	).Scan(&stored, &attempt); err != nil {
		t.Fatalf("read invoice: %v", err)
	}
	return stored, attempt
}

// storedAfter reads the Invoice inside the Client's own transaction when the
// function was meant to write (an uncommitted write is invisible to anyone
// else), and from the admin pool once that transaction is gone when it was
// meant to refuse, since the Client cannot see another Client's row.
func storedAfter(t *testing.T, db *testdb.DB, tx *sql.Tx, invoiceID string, wrote bool) (sql.NullString, int) {
	t.Helper()
	if wrote {
		return storedPaymentIntentAndAttempt(t, tx, invoiceID)
	}
	if err := tx.Rollback(); err != nil {
		t.Fatalf("roll back: %v", err)
	}
	return storedPaymentIntentAndAttempt(t, db.Admin, invoiceID)
}

func TestInvoiceAttachPaymentIntent_AttachesOnlyToHerOwnOpenCardInvoiceWithNone(t *testing.T) {
	db := testdb.New(t)
	practice := fixture.Practice(t, db)
	mine := seedBilled(t, db, practice, "", invoiceStatusOpen, 5000)
	other := seedBilled(t, db, practice, "", invoiceStatusOpen, 5000)
	byHand := seedByHandInvoice(t, db, practice.ID, mine.contractID)
	paid := seedBilled(t, db, practice, "", invoiceStatusPaid, 5000)
	attached := seedBilled(t, db, practice, "pi_already", invoiceStatusOpen, 5000)

	cases := []struct {
		name      string
		client    string
		invoiceID string
		want      bool
	}{
		{"her own open card Invoice with none", mine.clientID, mine.invoiceID, true},
		{"another Client's Invoice", mine.clientID, other.invoiceID, false},
		{"a by-hand Invoice", mine.clientID, byHand, false},
		{"an Invoice already paid", paid.clientID, paid.invoiceID, false},
		{"an Invoice that already holds one", attached.clientID, attached.invoiceID, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			tx := clientTx(t, db, tc.client)
			held := attachedPaymentIntent(t, tx, tc.invoiceID, "pi_attached_"+tc.invoiceID)

			if held.Valid != tc.want {
				t.Fatalf("function returned %+v, want valid=%v", held, tc.want)
			}
			stored, _ := storedAfter(t, db, tx, tc.invoiceID, tc.want)
			if tc.want && stored.String != "pi_attached_"+tc.invoiceID {
				t.Fatalf("stored PaymentIntent = %q, want the attached one", stored.String)
			}
			if !tc.want && stored.String == "pi_attached_"+tc.invoiceID {
				t.Fatal("the PaymentIntent was attached to an Invoice it should have refused")
			}
		})
	}
}

func TestInvoiceForgetPaymentIntent_ForgetsOnlyHerOwnOpenCardInvoiceHoldingThatOne(t *testing.T) {
	db := testdb.New(t)
	practice := fixture.Practice(t, db)
	mine := seedBilled(t, db, practice, "pi_mine", invoiceStatusOpen, 5000)
	other := seedBilled(t, db, practice, piOther, invoiceStatusOpen, 5000)
	paid := seedBilled(t, db, practice, "pi_paid", invoiceStatusPaid, 5000)
	byHand := seedByHandInvoice(t, db, practice.ID, mine.contractID)

	cases := []struct {
		name            string
		client          string
		invoiceID       string
		paymentIntentID string
		held            string
		want            bool
	}{
		{"her own open card Invoice holding that one", mine.clientID, mine.invoiceID, "pi_mine", "", true},
		{"another Client's Invoice", mine.clientID, other.invoiceID, piOther, piOther, false},
		{"an Invoice holding a different one", other.clientID, other.invoiceID, "pi_not_held", piOther, false},
		{"an Invoice already paid", paid.clientID, paid.invoiceID, "pi_paid", "pi_paid", false},
		{"a by-hand Invoice", mine.clientID, byHand, "pi_none", "", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			tx := clientTx(t, db, tc.client)
			attempt := forgottenAttempt(t, tx, tc.invoiceID, tc.paymentIntentID)

			if attempt.Valid != tc.want {
				t.Fatalf("function returned %+v, want valid=%v", attempt, tc.want)
			}
			stored, count := storedAfter(t, db, tx, tc.invoiceID, tc.want)
			if tc.want && (stored.Valid || count != 1) {
				t.Fatalf("stored = %+v attempt = %d, want none and 1", stored, count)
			}
			if !tc.want && (stored.String != tc.held || count != 0) {
				t.Fatalf("stored = %q attempt = %d, want %q and 0", stored.String, count, tc.held)
			}
		})
	}
}
