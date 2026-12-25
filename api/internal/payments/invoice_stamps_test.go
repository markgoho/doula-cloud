package payments_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	stampSent         = "a sent Invoice"
	stampRecorded     = "a payment recorded"
	stampReversed     = "a payment reversed"
	stampRefund       = "a refund"
	stampRefundFailed = "a refund that failed"
	stampVoided       = "a void stamp"
	stampWrittenOff   = "a write-off"
)

// handMade is each state of an Invoice a person puts it in, with the acts that
// put it there, by the Staff member at the screen, and the stamps it reads.
var handMade = map[string]struct {
	act    func(e *env, invoiceID string)
	status string
	want   []string
}{
	"just sent": {
		func(e *env, id string) {
			testdb.SeedActivityWithDiff(e.T, e.DB, e.Practice.ID, activity.SubjectEngagement, e.Engagement.ID,
				string(activity.ActionInvoiceRaised), activity.StaffActor(e.Staff.ID), []byte(`{"invoiceId":"`+id+`"}`))
		}, invoiceStatusOpen, []string{stampSent},
	},
	"a void": {
		func(e *env, id string) {
			reqtest.ExpectStatus(e.T, http.MethodPost, e.PracticeURL(invoiceActionPath(id, "void")), http.StatusOK, e.SignedIn)
		}, invoiceStatusVoid, []string{stampVoided},
	},
	"written off": {
		func(e *env, id string) {
			reqtest.ExpectStatus(e.T, http.MethodPost, e.PracticeURL(invoiceActionPath(id, "write-off")), http.StatusOK, e.SignedIn)
		}, invoiceStatusUncollectible, []string{stampWrittenOff},
	},
	"paid by hand": {
		func(e *env, id string) { e.record(id) }, invoiceStatusPaid, []string{stampRecorded},
	},
	"payment reversed": {
		func(e *env, id string) { e.reverse(id, e.record(id), "bounced") }, invoiceStatusOpen, []string{stampReversed},
	},
	"refunded twice": {
		func(e *env, id string) {
			paymentID := e.record(id)
			e.refund(id, paymentID, checkRefund(100))
			e.refund(id, paymentID, checkRefund(200))
		}, invoiceStatusPaid, []string{stampRecorded, stampRefund, stampRefund},
	},
	"voided after a payment was reversed": {
		func(e *env, id string) {
			e.reverse(id, e.record(id), "bounced")
			reqtest.ExpectStatus(e.T, http.MethodPost, e.PracticeURL(invoiceActionPath(id, "void")), http.StatusOK, e.SignedIn)
		}, invoiceStatusVoid, []string{stampVoided},
	},
}

func byKey(s payments.InvoiceStamps) map[string][]activitypage.Stamp {
	out := map[string][]activitypage.Stamp{}
	for key, stamp := range map[string]*activitypage.Stamp{
		stampSent: s.Sent, stampVoided: s.Voided, stampWrittenOff: s.WrittenOff, stampRecorded: s.PaymentRecorded, stampReversed: s.PaymentReversed, stampRefundFailed: s.RefundFailed,
	} {
		if stamp != nil {
			out[key] = []activitypage.Stamp{*stamp}
		}
	}
	if len(s.Refunds) > 0 {
		out[stampRefund] = s.Refunds
	}
	return out
}

// stamps is what each Invoice reads, on each of the two Staff reads.
func (e *env) stamps(reader reqtest.Option) map[string]map[string]payments.InvoiceStamps {
	e.T.Helper()
	section, book := map[string]payments.InvoiceStamps{}, map[string]payments.InvoiceStamps{}
	for _, it := range reqtest.Expect[payments.ListInvoicesResponse](e.T, http.MethodGet, e.PracticeURL(invoicesPath(e.Engagement.ID)), http.StatusOK, reader).Items {
		section[it.ID] = it.InvoiceStamps
	}
	for _, it := range reqtest.Expect[payments.PracticeInvoicesResponse](e.T, http.MethodGet, e.PracticeURL(practiceInvoicesPath()), http.StatusOK, reader).Items {
		book[it.ID] = it.InvoiceStamps
	}
	return map[string]map[string]payments.InvoiceStamps{"the Engagement's Invoices": section, "the Practice's book": book}
}

func requireStamps(t *testing.T, view string, got payments.InvoiceStamps, want []string, by string) {
	t.Helper()
	var keys []string
	for key, stamps := range byKey(got) {
		for _, s := range stamps {
			keys = append(keys, key)
			if s.By != by || time.Since(s.At).Abs() > time.Hour {
				t.Errorf("%s: %s = %+v, want now, by %q", view, key, s, by)
			}
		}
	}
	slices.Sort(keys)
	if !slices.Equal(keys, want) {
		t.Errorf("%s: stamps = %v, want %v", view, keys, want)
	}
}

// #4462, #4515: an Invoice says who put it in the state it stands in and when,
// on both Staff reads, and as a former colleague once that login is deleted.
func TestInvoiceStamps_SayWhoAndWhen(t *testing.T) {
	for name, tc := range handMade {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, viaScene(fixture.WithClient()))
			contractID := seedSignedContract(t, e.DB, e.Engagement.ID)
			acted := seedByHandInvoice(t, e.DB, e.Practice.ID, contractID)
			open := seedByHandInvoice(t, e.DB, e.Practice.ID, contractID)
			tc.act(e, acted)
			other := e.As(e.Colleague(fixture.Owner()))

			for view, got := range e.stamps(other) {
				requireStamps(t, view, got[acted], tc.want, e.Staff.Name)
				requireStamps(t, view+", an open Invoice", got[open], nil, "")
			}

			e.DeleteLogin(e.Staff)
			for view, got := range e.stamps(other) {
				requireStamps(t, view, got[acted], tc.want, activity.DepartedStaffName)
			}
		})
	}
}

// #4606: raising an Invoice is what says who sent it.
func TestInvoiceStamps_SayWhoSentIt(t *testing.T) {
	e := newEnv(t, viaScene(fixture.WithClient()))
	seedSignedContract(t, e.DB, e.Engagement.ID)
	sent := e.raiseWithMode(e.Engagement.ID, "by_hand").ID
	other := e.As(e.Colleague(fixture.Admin()))
	for view, got := range e.stamps(other) {
		requireStamps(t, view, got[sent], []string{stampSent}, e.Staff.Name)
	}
}

func TestInvoiceStamps_APaymentRecordedAgainIsTheNewestOne(t *testing.T) {
	e := newEnv(t, viaScene(fixture.WithClient()))
	invoiceID := seedByHandInvoice(t, e.DB, e.Practice.ID, seedSignedContract(t, e.DB, e.Engagement.ID))
	e.reverse(invoiceID, e.record(invoiceID), "bounced")
	second := e.Colleague(fixture.Admin())
	reqtest.ExpectStatus(t, http.MethodPost, e.PracticeURL(paymentsPath(invoiceID)), http.StatusCreated,
		e.As(second), paymentRequest(payments.PaymentMethodCheck, "check #2", todayInSeededZone(t)))

	for view, got := range e.stamps(e.SignedIn) {
		requireStamps(t, view, got[invoiceID], []string{stampRecorded}, second.Name)
	}
}

// A card Payment is the Client's own act, and a Refund made in the Stripe
// Dashboard is no Staff member's here, so it reads the day alone.
func TestInvoiceStamps_ARefundFromStripeNamesNobody(t *testing.T) {
	e := newEnv(t, connected())
	engagementID, invoiceID, paymentID := e.seedCardPayment("pi_stamp")
	f := refundWebhookFixture{db: e.DB, accountID: e.AccountID, engagementID: engagementID, invoiceID: invoiceID, paymentID: paymentID, pi: "pi_stamp"}
	requireStamps(t, "a card Payment", e.invoiceRow(engagementID, invoiceID).InvoiceStamps, nil, "")

	deliver(t, f, refundPayload(t, "evt_stamp", f.accountID, "re_dashboard", f.pi, statusSucceeded, 2000))

	requireStamps(t, "a Dashboard Refund", e.invoiceRow(engagementID, invoiceID).InvoiceStamps, []string{stampRefund}, "")
}

// The Activity a contractor reads leaves each of these acts out, and a Client
// never learns which Staff member did it.
func TestInvoiceStamps_NameNobodyToAContractorOrTheClient(t *testing.T) {
	for name, tc := range handMade {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, viaScene(fixture.WithClient(fixture.WithPortalLogin())))
			invoiceID := seedByHandInvoice(t, e.DB, e.Practice.ID, seedSignedContract(t, e.DB, e.Engagement.ID))
			tc.act(e, invoiceID)
			contractor := e.Colleague(fixture.Doula(), fixture.Contractor())
			testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, contractor.ID)

			for reader, body := range map[string][]byte{
				"a contractor":           reqtest.ExpectBody(t, http.MethodGet, e.PracticeURL(invoicesPath(e.Engagement.ID)), http.StatusOK, e.As(contractor)),
				"the Client's list":      reqtest.ExpectBody(t, http.MethodGet, e.URL(clientInvoicesPath(e.Engagement.ID, "")), http.StatusOK, e.AsClient),
				"the Client's one of it": reqtest.ExpectBody(t, http.MethodGet, e.URL(clientInvoicesPath(e.Engagement.ID, "/"+invoiceID)), http.StatusOK, e.AsClient),
			} {
				if !strings.Contains(string(body), `"status":"`+tc.status+`"`) {
					t.Errorf("%s: no %s Invoice in %s", reader, tc.status, body)
				}
				for _, leak := range []string{e.Staff.Name, e.Staff.ID, `"sent"`, `"voided"`, `"writtenOff"`, `"paymentRecorded"`, `"paymentReversed"`} {
					if strings.Contains(string(body), leak) {
						t.Errorf("%s carries %q: %s", reader, leak, body)
					}
				}
			}
		})
	}
}
