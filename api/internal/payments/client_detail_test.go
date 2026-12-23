package payments_test

import (
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

// forbiddenClientFields are the names that must never cross to a Client
// (#1011), checked against the raw JSON so a struct that grew one fails.
var forbiddenClientFields = []string{
	"stripe_invoice_id", "stripeInvoiceId", "stripe_customer_id", "stripeCustomerId",
	"stripe_payment_reference", "stripePaymentReference", "contract_id", "contractId", "note",
}

func TestClientGetInvoice_PaidByHandCarriesMethodAndRefundNeverTheNote(t *testing.T) {
	db := testdb.New(t)
	const uid = "client-detail"
	me := seedClientMoney(t, db, uid, "Jordan Client", "jordan@example.com")
	invoiceID := seedInvoice(t, db, me.practiceID, me.contractID, "in_cd_paid", invoiceStatusPaid, 5000, time.Now())
	paymentID := seedManualPayment(t, db, invoiceID, methodCheck, "SECRET-RECORDER-NOTE")
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id, method)
		 VALUES ($1, -1200, now(), 'refund', $2, 'check')`, invoiceID, paymentID); err != nil {
		t.Fatalf("seed refund: %v", err)
	}

	srv := newClientMoneyServer(t, db)
	session := portalSession(t, db, uid)
	status, body := getPortal(t, srv, session, clientInvoicesPath(me.engagementID, "/"+invoiceID))
	if status != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", status, body)
	}
	var view payments.ClientInvoiceView
	if err := json.Unmarshal([]byte(body), &view); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if view.ID != invoiceID || view.Status != invoiceStatusPaid || view.AmountCents != 5000 || view.Reference != "in_cd_paid" || view.BillingMode != string(payments.BillingModeStripe) {
		t.Fatalf("view = %+v", view)
	}
	if view.PaidMethodLabel == nil || *view.PaidMethodLabel != "Check" {
		t.Fatalf("paidMethodLabel = %v, want Check", view.PaidMethodLabel)
	}
	if view.RefundedCents != 1200 {
		t.Fatalf("refundedCents = %d, want 1200", view.RefundedCents)
	}
	for _, f := range forbiddenClientFields {
		if strings.Contains(body, `"`+f+`"`) || strings.Contains(body, "SECRET-RECORDER-NOTE") {
			t.Fatalf("body leaks %q: %s", f, body)
		}
	}

	// The list carries the same row.
	list := readClientInvoices(t, srv, session, me.engagementID, "")
	if len(list.Items) != 1 || list.Items[0].RefundedCents != 1200 || list.Items[0].PaidMethodLabel == nil {
		t.Fatalf("list row differs from detail: %+v", list.Items)
	}
}

func TestClientGetInvoice_ReversedManualPaymentShowsNoMethod(t *testing.T) {
	db := testdb.New(t)
	const uid = "client-reversed"
	me := seedClientMoney(t, db, uid, "Jordan Client", "jordan@example.com")
	invoiceID := seedInvoice(t, db, me.practiceID, me.contractID, "in_cd_rev", invoiceStatusPaid, 5000, time.Now())
	paymentID := seedManualPayment(t, db, invoiceID, "cash", "n")
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, target_payment_id, reason)
		 VALUES ($1, -5000, now(), 'reversal', $2, 'entered in error')`, invoiceID, paymentID); err != nil {
		t.Fatalf("seed reversal: %v", err)
	}

	srv := newClientMoneyServer(t, db)
	list := readClientInvoices(t, srv, portalSession(t, db, uid), me.engagementID, "")
	if len(list.Items) != 1 || list.Items[0].PaidMethodLabel != nil {
		t.Fatalf("items = %+v, want one row with no paidMethodLabel", list.Items)
	}
}

// #4268: the page names the method in the words the payment receipt prints.
func TestClientGetInvoice_PaidOnlineNamesTheMethodTheReceiptPrints(t *testing.T) {
	db := testdb.New(t)
	const uid = "client-paid-online"
	me := seedClientMoney(t, db, uid, "Jordan Client", "jordan@example.com")
	srv := newClientMoneyServer(t, db)
	session := portalSession(t, db, uid)
	for stripeMethod, want := range map[string]string{"card": "Card", "us_bank_account": "Bank debit", "": onlinePayment} {
		invoiceID := seedInvoice(t, db, me.practiceID, me.contractID, "in_online_"+stripeMethod, invoiceStatusPaid, 5000, time.Now())
		seedPayment(t, db, invoiceID, "pi_online_"+stripeMethod, 5000, time.Now())
		if _, err := db.Admin.ExecContext(t.Context(),
			`UPDATE payments SET stripe_method = NULLIF($2, '')::stripe_payment_method WHERE invoice_id = $1`, invoiceID, stripeMethod); err != nil {
			t.Fatalf("set stripe_method: %v", err)
		}
		path := clientInvoicesPath(me.engagementID, "/"+invoiceID)
		_, body := getPortal(t, srv, session, path)
		var view payments.ClientInvoiceView
		if err := json.Unmarshal([]byte(body), &view); err != nil {
			t.Fatalf("decode: %v", err)
		}
		if view.PaidMethodLabel == nil || *view.PaidMethodLabel != want {
			t.Errorf("stripe_method %q: paidMethodLabel = %v, want %s", stripeMethod, view.PaidMethodLabel, want)
		}
	}
}

// TestClientInvoice_RaisedOnIsThePracticesDay is #2205's: an Invoice
// raised at 8pm on Oct 25 in New York (00:00Z on Oct 26) reads as raised
// on Oct 25 on her portal, the detail and the list alike -- the same day
// the Practice's own screens print as Raised (#2146), whatever zone her
// browser is in.
func TestClientInvoice_RaisedOnIsThePracticesDay(t *testing.T) {
	db := testdb.New(t)
	const uid = "client-raised-on"
	me := seedClientMoney(t, db, uid, "Nadia Client", "nadia@example.com")
	invoiceID := seedInvoice(t, db, me.practiceID, me.contractID, "in_cd_raised", invoiceStatusOpen, 5000,
		time.Date(2026, 10, 26, 0, 0, 0, 0, time.UTC))

	srv := newClientMoneyServer(t, db)
	session := portalSession(t, db, uid)
	status, body := getPortal(t, srv, session, clientInvoicesPath(me.engagementID, "/"+invoiceID))
	if status != http.StatusOK {
		t.Fatalf("status = %d, want 200; body %s", status, body)
	}
	var view payments.ClientInvoiceView
	if err := json.Unmarshal([]byte(body), &view); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if view.RaisedOn != dayOct25 {
		t.Fatalf("detail raisedOn = %q, want %s", view.RaisedOn, dayOct25)
	}

	list := readClientInvoices(t, srv, session, me.engagementID, "")
	if len(list.Items) != 1 || list.Items[0].RaisedOn != dayOct25 {
		t.Fatalf("list items = %+v, want raisedOn %s", list.Items, dayOct25)
	}
}

// TestClientGetInvoice_RefusesWhatIsNotHers covers every way to ask for
// an Invoice that is not the caller's: all read as the same 404.
func TestClientGetInvoice_RefusesWhatIsNotHers(t *testing.T) {
	db := testdb.New(t)
	const uid = "client-refuse"
	me := seedClientMoney(t, db, uid, "Jordan Client", "jordan@example.com")
	other := seedClientMoney(t, db, "client-refuse-other", "Other Client", "other@example.com")
	// A second Engagement of her own: same Client, different Engagement.
	second := testdb.Scalar[string](t, db.Admin, `INSERT INTO engagements (client_id, practice_id, kind) VALUES ($1, $2, 'birth') RETURNING id`,
		me.clientID, me.practiceID)
	secondContract := seedSignedContract(t, db, second)
	theirs := seedInvoice(t, db, other.practiceID, other.contractID, "in_rf_theirs", invoiceStatusOpen, 100, time.Now())
	elsewhere := seedInvoice(t, db, me.practiceID, secondContract, "in_rf_second", invoiceStatusOpen, 100, time.Now())

	srv := newClientMoneyServer(t, db)
	session := portalSession(t, db, uid)
	for name, id := range map[string]string{"another Client's": theirs, "another Engagement's": elsewhere, "malformed": notAUUID} {
		status, body := getPortal(t, srv, session, clientInvoicesPath(me.engagementID, "/"+id))
		if status != http.StatusNotFound {
			t.Errorf("%s: status = %d, want 404; body %s", name, status, body)
		}
	}
	// Another Client's Engagement in the path never resolves for her.
	if status, _ := getPortal(t, srv, session, clientInvoicesPath(other.engagementID, "")); status == http.StatusOK {
		t.Errorf("list on another Client's Engagement returned 200")
	}
}

// TestClientInvoiceRoutes_RefuseAStaffSession proves the gate is the
// Client's own portal access: a Staff session, Owner included, reads none.
func TestClientInvoiceRoutes_RefuseAStaffSession(t *testing.T) {
	e := newEnv(t)
	engagementID, contractID := e.contractWithStatus("signed")
	invoiceID := seedInvoice(t, e.DB, e.Practice.ID, contractID, "in_sg", invoiceStatusOpen, 100, time.Now())

	for _, suffix := range []string{"", "/" + invoiceID, "/" + invoiceID + "/receipt"} {
		reqtest.ExpectStatus(t, http.MethodGet, e.URL(clientInvoicesPath(engagementID, suffix)), http.StatusUnauthorized, e.SignedIn)
	}
}
