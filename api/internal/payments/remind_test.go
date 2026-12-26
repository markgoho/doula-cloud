package payments_test

import (
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reminder"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/tasknudge"
	"doula-cloud/api/internal/testdb"
)

// remindedNov20 is a Friday afternoon in the Practice's zone, UTC here.
var remindedNov20 = time.Date(2026, 11, 20, 15, 0, 0, 0, time.UTC)

const (
	dayAfterReminding = "2026-11-21"
	kindReminder      = "reminder"
	kindRaised        = "raised"
	statusPending     = "pending"
	statusSentMail    = "sent"

	msgInvoiceEmailedToday = "This Client was already emailed about an Invoice today. You can send a reminder tomorrow."
)

// remindable is an env with one open Invoice, raised before today, whose
// Client can sign in to the portal.
func remindable(t *testing.T, opts ...envOption) (e *env, invoiceID string) {
	t.Helper()
	e = newEnv(t, append([]envOption{viaScene(fixture.WithClient(fixture.WithPortalLogin())), atInstant(remindedNov20)}, opts...)...)
	return e, seedByHandInvoice(t, e.DB, e.Practice.ID, seedSignedContract(t, e.DB, e.Engagement.ID))
}

func remindPath(invoiceID string) string { return invoiceActionPath(invoiceID, "remind") }

func (e *env) seedInvoiceNotice(invoiceID, kind, status string, at time.Time) {
	e.T.Helper()
	e.Exec(`INSERT INTO invoice_notice_outbox (practice_id, invoice_id, kind, triggered_by_staff_id, status, next_attempt_at, created_at, sent_at, dead_letter_reason)
	        VALUES ($1, $2, $3::invoice_notice_kind, $4, $5::invoice_notice_outbox_status, $6, $6,
	                CASE WHEN $5 = 'sent' THEN $6::timestamptz END,
	                CASE WHEN $5 = 'dead_lettered' THEN 'own_data'::outbox_dead_letter_reason END)`,
		e.Practice.ID, invoiceID, kind, e.Staff.ID, status, at)
}

func (e *env) invoiceReminders() int {
	e.T.Helper()
	return testdb.Scalar[int](e.T, e.DB.Admin,
		`SELECT count(*) FROM activity WHERE subject_id = $1 AND action = $2 AND actor_staff_id = $3`,
		e.Engagement.ID, string(activity.ActionInvoiceReminded), e.Staff.ID)
}

// reminding is what each of the two Staff reads says about invoiceID.
func (e *env) reminding(invoiceID string) map[string]payments.InvoiceReminding {
	e.T.Helper()
	out := map[string]payments.InvoiceReminding{"the Engagement's Invoices": e.invoiceRow(e.Engagement.ID, invoiceID).InvoiceReminding}
	for _, it := range reqtest.Expect[payments.PracticeInvoicesResponse](e.T, http.MethodGet, e.PracticeURL(practiceInvoicesPath()), http.StatusOK, e.SignedIn).Items {
		if it.ID == invoiceID {
			out["the Practice's book"] = it.InvoiceReminding
		}
	}
	return out
}

// #3299: a reminder queues one mail, names who asked for it, and leaves the
// Invoice open.
func TestPostRemindInvoiceHandler_RemindsTheClient(t *testing.T) {
	enq := &tasknudge.FakeEnqueuer{}
	e, invoiceID := remindable(t, withEnqueuer(enq))
	if got := e.reminding(invoiceID); !got["the Practice's book"].CanRemind || !got["the Engagement's Invoices"].CanRemind {
		t.Fatalf("before = %+v, want a reminder offered on both reads", got)
	}

	out := reqtest.Expect[payments.InvoiceReminding](t, http.MethodPost, e.PracticeURL(remindPath(invoiceID)), http.StatusOK, e.SignedIn)

	said := e.reminding(invoiceID)
	said["the response"] = out
	for view, got := range said {
		if got.Reminded == nil || !got.Reminded.At.Equal(remindedNov20) || got.Reminded.By != e.Staff.Name || got.Reminded.Delivery != reminder.Queued {
			t.Errorf("%s: reminded = %+v, want now by %s, queued", view, got.Reminded, e.Staff.Name)
		}
		if got.CanRemind || got.CanRemindOn != dayAfterReminding || got.RemindWithheld != reminder.RemindedToday {
			t.Errorf("%s: canRemind = %v on %q, withheld %q, want not until tomorrow", view, got.CanRemind, got.CanRemindOn, got.RemindWithheld)
		}
	}
	if status := e.invoiceRow(e.Engagement.ID, invoiceID).Status; status != invoiceStatusOpen {
		t.Errorf("status = %q, want open", status)
	}
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT kind::text || ' ' || status::text || ' ' || triggered_by_staff_id::text FROM invoice_notice_outbox WHERE invoice_id = $1`, invoiceID); got != "reminder pending "+e.Staff.ID {
		t.Errorf("queued = %q", got)
	}
	if got := e.invoiceReminders(); got != 1 {
		t.Errorf("Activity entries = %d, want 1", got)
	}
	if calls := enq.Calls(); len(calls) != 1 || calls[0] != tasknudge.InvoiceNotice {
		t.Errorf("nudges = %v, want the Invoice notice's", calls)
	}
}

// Every reason the endpoint refuses for is the reason both reads withhold a
// reminder for, and a refusal writes nothing.
func TestPostRemindInvoiceHandler_RefusesForTheReasonTheReadsGive(t *testing.T) {
	anotherInvoice := func(e *env) string {
		return seedByHandInvoice(e.T, e.DB, e.Practice.ID, testdb.Scalar[string](e.T, e.DB.Admin, `SELECT id FROM contracts WHERE engagement_id = $1`, e.Engagement.ID))
	}
	for _, tc := range []struct {
		name     string
		prepare  func(e *env, invoiceID string)
		withheld reminder.Withheld
		on       string
		message  string
	}{
		{"reminded today", func(e *env, id string) {
			e.seedInvoiceNotice(id, kindReminder, statusSentMail, remindedNov20.Add(-time.Hour))
		},
			reminder.RemindedToday, dayAfterReminding, msgInvoiceEmailedToday},
		{"sent today", func(e *env, id string) {
			e.seedInvoiceNotice(id, kindRaised, statusSentMail, remindedNov20.Add(-time.Hour))
		},
			reminder.EmailedToday, dayAfterReminding, msgInvoiceEmailedToday},
		{"reminded of another Invoice today", func(e *env, _ string) {
			e.seedInvoiceNotice(anotherInvoice(e), kindReminder, statusPending, remindedNov20.Add(-time.Hour))
		}, reminder.RemindedToday, dayAfterReminding, msgInvoiceEmailedToday},
		{"an earlier one still queued", func(e *env, id string) {
			e.seedInvoiceNotice(id, kindReminder, statusPending, remindedNov20.Add(-30*time.Hour))
		},
			reminder.OnItsWay, "", "A reminder for this Invoice is already on its way."},
		{"never invited", func(e *env, _ string) {
			e.Exec(`DELETE FROM client_portal_users WHERE client_id = $1`, e.Engagement.Client.ID)
		}, reminder.NotInvited, "", "This Client hasn't been invited to the portal yet, so a reminder has nowhere to go."},
		{"invited and not joined", func(e *env, _ string) {
			e.Exec(`DELETE FROM client_portal_users WHERE client_id = $1`, e.Engagement.Client.ID)
			testdb.SeedPendingPortalInvite(e.T, e.DB, e.Engagement.Client.ID)
		}, reminder.NotJoined, "", "This Client hasn't accepted the portal invite yet, so a reminder has nowhere to go."},
	} {
		t.Run(tc.name, func(t *testing.T) {
			e, invoiceID := remindable(t)
			tc.prepare(e, invoiceID)

			for view, got := range e.reminding(invoiceID) {
				if got.CanRemind || got.RemindWithheld != tc.withheld || got.CanRemindOn != tc.on {
					t.Errorf("%s = %+v, want withheld %q until %q", view, got, tc.withheld, tc.on)
				}
			}
			out := e.postRefused(remindPath(invoiceID), http.StatusConflict)
			if out.Code != apierr.CodeFailedPrecondition || out.Message != tc.message {
				t.Errorf("refusal = %+v, want %q", out, tc.message)
			}
			if got := e.invoiceReminders(); got != 0 {
				t.Errorf("Activity entries = %d, want none", got)
			}
		})
	}
}

// A bank payment that hasn't settled leaves nothing to remind about, and the
// reads say so with the payment itself rather than a reason of their own.
func TestPostRemindInvoiceHandler_RefusesWhileABankPaymentIsOnItsWay(t *testing.T) {
	e, _ := remindable(t)
	contractID := testdb.Scalar[string](t, e.DB.Admin, `SELECT id FROM contracts WHERE engagement_id = $1`, e.Engagement.ID)
	invoiceID := seedInvoice(t, e.DB, e.Practice.ID, contractID, "pi_on_its_way", invoiceStatusOpen, 5000, remindedNov20.Add(-48*time.Hour))
	markProcessing(t, e.DB, invoiceID)

	for view, got := range e.reminding(invoiceID) {
		got.Reminders = nil
		if !reflect.DeepEqual(got, payments.InvoiceReminding{}) {
			t.Errorf("%s = %+v, want nothing about sending one now", view, got)
		}
	}
	out := e.postRefused(remindPath(invoiceID), http.StatusConflict)
	if want := "A payment on this Invoice is on its way, so there is nothing to remind the Client about."; out.Code != apierr.CodeFailedPrecondition || out.Message != want {
		t.Errorf("refusal = %+v, want %q", out, want)
	}
	if got := e.invoiceReminders(); got != 0 {
		t.Errorf("Activity entries = %d, want none", got)
	}
}

// A mail that never reached the Client, one from yesterday and a receipt do
// not hold the day.
func TestPostRemindInvoiceHandler_WhatDoesNotHoldTheDay(t *testing.T) {
	for name, prepare := range map[string]func(e *env, invoiceID string){
		"a reminder that wasn't delivered": func(e *env, id string) {
			e.seedInvoiceNotice(id, kindReminder, statusDeadLettered, remindedNov20.Add(-time.Hour))
		},
		"yesterday's reminder": func(e *env, id string) {
			e.seedInvoiceNotice(id, kindReminder, statusSentMail, remindedNov20.Add(-24*time.Hour))
		},
		"a receipt today": func(e *env, id string) {
			e.Exec(`WITH p AS (INSERT INTO payments (invoice_id, amount_cents, paid_at, kind, method) VALUES ($2, 100, $3, 'manual', 'check') RETURNING id)
			        INSERT INTO invoice_notice_outbox (practice_id, invoice_id, payment_id, kind, status, next_attempt_at, created_at, sent_at)
			        SELECT $1, $2, p.id, 'payment_received', 'sent', $3, $3, $3 FROM p`, e.Practice.ID, id, remindedNov20.Add(-time.Hour))
		},
	} {
		t.Run(name, func(t *testing.T) {
			e, invoiceID := remindable(t)
			prepare(e, invoiceID)

			e.expect(http.MethodPost, remindPath(invoiceID), http.StatusOK)

			if got := e.invoiceReminders(); got != 1 {
				t.Errorf("Activity entries = %d, want 1", got)
			}
		})
	}
}

// Once an Invoice isn't open the reads say nothing about reminding, and a
// person who has left is named as a former colleague.
func TestInvoiceReminding_OnlyOnAnOpenInvoice(t *testing.T) {
	e, invoiceID := remindable(t)
	e.seedInvoiceNotice(invoiceID, kindReminder, statusDeadLettered, remindedNov20.Add(-48*time.Hour))
	other := e.Colleague(fixture.Owner())
	e.Exec(`UPDATE invoice_notice_outbox SET triggered_by_staff_id = $1 WHERE invoice_id = $2`, other.ID, invoiceID)
	e.Exec(`UPDATE staff SET deleted_at = now() WHERE id = $1`, other.ID)

	for view, got := range e.reminding(invoiceID) {
		if got.Reminded == nil || got.Reminded.By != activity.DepartedStaffName || got.Reminded.Delivery != reminder.NotDelivered {
			t.Errorf("%s: reminded = %+v, want one not delivered, by a former colleague", view, got.Reminded)
		}
	}

	e.expect(http.MethodPost, invoiceActionPath(invoiceID, "void"), http.StatusOK)
	for view, got := range e.reminding(invoiceID) {
		if !reflect.DeepEqual(got, payments.InvoiceReminding{}) {
			t.Errorf("%s on a voided Invoice = %+v, want nothing", view, got)
		}
	}
	if out := e.postRefused(remindPath(invoiceID), http.StatusConflict); !strings.HasPrefix(out.Message, "This Invoice isn't open") {
		t.Errorf("refusal = %q", out.Message)
	}
}

func TestPostRemindInvoiceHandler_IsForAnOwnerOrAdmin(t *testing.T) {
	e, invoiceID := remindable(t, signedInAs(fixture.Doula()))

	e.expect(http.MethodPost, remindPath(invoiceID), http.StatusForbidden)
}

func TestPostRemindInvoiceHandler_AnInvoiceThatIsNotThePractices(t *testing.T) {
	e, _ := remindable(t)

	e.expect(http.MethodPost, remindPath(unknownID), http.StatusNotFound)
}

func TestPostRemindInvoiceHandler_APracticeZoneThatCannotBeRead(t *testing.T) {
	e, invoiceID := remindable(t)
	testdb.SetPracticeTimezone(t, e.DB, e.Practice.ID, "Nowhere/Atlantis")

	e.expect(http.MethodPost, remindPath(invoiceID), http.StatusInternalServerError)
}
