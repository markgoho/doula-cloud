package payments_test

import (
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/invoicereminder"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	remindersAction = "invoice_reminders_set"
	beforeDec17On   = "before 2026-12-17 on"
	afterNov26On    = "after 2026-11-26 on"
	afterDec23On    = "after 2026-12-23 on"
)

var bothReminders = invoicereminder.Timings()

func remindersPath(invoiceID string) string { return invoiceActionPath(invoiceID, "reminders") }

func (e *env) putReminders(invoiceID string, timings ...invoicereminder.Timing) payments.InvoiceReminding {
	e.T.Helper()
	return reqtest.Expect[payments.InvoiceReminding](e.T, http.MethodPut, e.PracticeURL(remindersPath(invoiceID)), http.StatusOK,
		e.SignedIn, reqtest.JSON(payments.InvoiceRemindersRequest{Reminders: timings}))
}

func (e *env) remindersRefused(invoiceID string, want int, timings ...invoicereminder.Timing) apierr.APIError {
	e.T.Helper()
	return reqtest.Expect[apierr.APIError](e.T, http.MethodPut, e.PracticeURL(remindersPath(invoiceID)), want,
		e.SignedIn, reqtest.JSON(payments.InvoiceRemindersRequest{Reminders: timings}))
}

// raiseReminding raises an Invoice due on day with these reminders.
func (e *env) raiseReminding(day string, reminders []invoicereminder.Timing) payments.InvoiceView {
	e.T.Helper()
	amount := int64(100)
	return reqtest.Expect[payments.InvoiceView](e.T, http.MethodPost, e.PracticeURL(invoicesPath(e.Engagement.ID)), http.StatusCreated,
		e.SignedIn, reqtest.JSON(payments.CreateInvoiceRequest{AmountCents: &amount, DueOn: &day, Reminders: reminders}))
}

// raisable is an env whose Engagement can be billed, on November 20.
func raisable(t *testing.T) *env {
	t.Helper()
	e := newEnv(t, viaScene(fixture.WithClient(fixture.WithPortalLogin())), atInstant(remindedNov20), withBillingMode(payments.BillingModeByHand))
	seedSignedContract(t, e.DB, e.Engagement.ID)
	return e
}

// remindersOf is "timing day state" for each reminder both Staff reads show.
func (e *env) remindersOf(invoiceID string) []string {
	e.T.Helper()
	said := e.reminding(invoiceID)
	mine, book := said["the Engagement's Invoices"].Reminders, said["the Practice's book"].Reminders
	if !reflect.DeepEqual(mine, book) {
		e.T.Fatalf("the two reads disagree: %v and %v", mine, book)
	}
	return wordReminders(mine)
}

func wordReminders(reminders []invoicereminder.Reminder) []string {
	var out []string
	for _, r := range reminders {
		out = append(out, string(r.Timing)+" "+r.On+" "+string(r.State))
	}
	return out
}

func (e *env) raisedReminders(invoiceID string) any {
	e.T.Helper()
	for _, row := range activityRows(e.T, e.DB, "invoice_raised", e.Engagement.ID) {
		if row.diff["invoiceId"] == invoiceID {
			return row.diff["reminders"]
		}
	}
	e.T.Fatalf("no invoice_raised entry for %s", invoiceID)
	return nil
}

// #3299: reminders are chosen as the Invoice is sent, and the next one starts
// from the same choice.
func TestPostInvoiceHandler_SetsTheRemindersChosen(t *testing.T) {
	e := raisable(t)
	if got := e.listInvoices(e.Engagement.ID).LastReminders; got == nil || len(got) != 0 {
		t.Fatalf("first time = %v, want an empty choice", got)
	}

	view := e.raiseReminding("2026-12-20", bothReminders)

	if got := e.remindersOf(view.ID); !slices.Equal(got, []string{beforeDec17On, afterDec23On}) {
		t.Errorf("reminders = %q", got)
	}
	if got := e.raisedReminders(view.ID); got != string(invoicereminder.Both) {
		t.Errorf("the entry says %v, want both", got)
	}
	if got := e.listInvoices(e.Engagement.ID).LastReminders; !slices.Equal(got, bothReminders) {
		t.Errorf("last choice = %v, want both", got)
	}
}

// A reminder whose day has already come is left out, and keeps its place in
// the last choice since nobody was offered it.
func TestPostInvoiceHandler_LeavesOutAReminderThatIsTooLate(t *testing.T) {
	e := raisable(t)
	e.raiseReminding("2026-12-20", bothReminders)

	view := e.raiseReminding("2026-11-23", []invoicereminder.Timing{invoicereminder.After})

	if got := e.remindersOf(view.ID); !slices.Equal(got, []string{afterNov26On}) {
		t.Errorf("reminders = %q", got)
	}
	if got := e.listInvoices(e.Engagement.ID).LastReminders; !slices.Equal(got, bothReminders) {
		t.Errorf("last choice = %v, want both still", got)
	}
}

func TestPostInvoiceHandler_WithNoWordOnReminders(t *testing.T) {
	e := raisable(t)
	e.raiseReminding("2026-12-20", bothReminders)

	view := e.raiseReminding("2026-12-20", nil)

	if got := e.raisedReminders(view.ID); got != nil {
		t.Errorf("the entry says %v, want nothing", got)
	}
	if got := e.listInvoices(e.Engagement.ID).LastReminders; !slices.Equal(got, bothReminders) {
		t.Errorf("last choice = %v, want both still", got)
	}
	e.raiseReminding("2026-12-20", []invoicereminder.Timing{})
	if got := e.listInvoices(e.Engagement.ID).LastReminders; len(got) != 0 {
		t.Errorf("last choice = %v, want none once none is chosen", got)
	}
}

func TestPostInvoiceHandler_AContractorReadsTheLastChoice(t *testing.T) {
	e := raisable(t)
	e.raiseReminding("2026-12-20", bothReminders)
	contractor := e.Colleague(fixture.Doula(), fixture.Contractor())
	testdb.SeedGrantedAttachment(t, e.DB, e.Engagement.ID, contractor.ID)

	got := reqtest.Expect[payments.ContractorInvoicesResponse](t, http.MethodGet, e.PracticeURL(invoicesPath(e.Engagement.ID)), http.StatusOK, e.As(contractor))

	if !slices.Equal(got.LastReminders, bothReminders) {
		t.Errorf("last choice = %v, want both", got.LastReminders)
	}
}

func TestPostPaymentScheduleHandler_SetsRemindersOnEveryPart(t *testing.T) {
	e := raisable(t)
	req := schedule(datedPart(100, "2026-11-23"), datedPart(100, "2026-12-20"))
	req.Reminders = bothReminders

	made := e.setSchedule(e.Engagement.ID, req)

	if got := e.remindersOf(made[0].ID); !slices.Equal(got, []string{afterNov26On}) {
		t.Errorf("first = %q", got)
	}
	if got := e.remindersOf(made[1].ID); !slices.Equal(got, []string{beforeDec17On, afterDec23On}) {
		t.Errorf("second = %q", got)
	}
}

func TestReminders_AnUnknownOneIsRefused(t *testing.T) {
	e := raisable(t)
	weekly := []invoicereminder.Timing{"weekly"}
	amount, day := int64(100), "2026-12-20"
	req := schedule(datedPart(100, day), datedPart(100, day))
	req.Reminders = weekly

	for name, out := range map[string]apierr.APIError{
		"sending":    e.postRefused(invoicesPath(e.Engagement.ID), http.StatusBadRequest, reqtest.JSON(payments.CreateInvoiceRequest{AmountCents: &amount, DueOn: &day, Reminders: weekly})),
		"scheduling": e.postRefused(schedulePath(e.Engagement.ID), http.StatusBadRequest, reqtest.JSON(req)),
		"changing":   e.remindersRefused(unknownID, http.StatusBadRequest, weekly...),
	} {
		if out.Details["reminders"] == "" {
			t.Errorf("%s = %+v, want the reminders refused", name, out)
		}
	}
}

func TestPutInvoiceRemindersHandler_TurnsThemOnAndOff(t *testing.T) {
	e := raisable(t)
	id := e.raiseReminding("2026-12-20", nil).ID

	for _, step := range []struct {
		timings     []invoicereminder.Timing
		want        []string
		was, became invoicereminder.Choice
	}{
		{[]invoicereminder.Timing{invoicereminder.After}, []string{"before 2026-12-17 off", afterDec23On}, invoicereminder.Neither, invoicereminder.OnlyAfter},
		{bothReminders, []string{beforeDec17On, afterDec23On}, invoicereminder.OnlyAfter, invoicereminder.Both},
		{[]invoicereminder.Timing{invoicereminder.Before}, []string{beforeDec17On, "after 2026-12-23 off"}, invoicereminder.Both, invoicereminder.OnlyBefore},
		{nil, []string{"before 2026-12-17 off", "after 2026-12-23 off"}, invoicereminder.OnlyBefore, invoicereminder.Neither},
	} {
		if got := wordReminders(e.putReminders(id, step.timings...).Reminders); !slices.Equal(got, step.want) {
			t.Fatalf("asking for %v = %q, want %q", step.timings, got, step.want)
		}
		rows := activityRows(t, e.DB, remindersAction, e.Engagement.ID)
		if last := rows[len(rows)-1].diff; last["remindersBefore"] != string(step.was) || last["remindersAfter"] != string(step.became) || last["invoiceId"] != id {
			t.Fatalf("entry = %v, want from %s to %s", last, step.was, step.became)
		}
	}
	e.putReminders(id)
	if got := len(activityRows(t, e.DB, remindersAction, e.Engagement.ID)); got != 4 {
		t.Errorf("entries = %d, want none for a request that changes nothing", got)
	}
}

func TestPutInvoiceRemindersHandler_OneWhoseDayHasCome(t *testing.T) {
	e := raisable(t)
	id := e.raiseReminding("2026-11-23", nil).ID

	out := e.remindersRefused(id, http.StatusConflict, bothReminders...)
	if out.Code != apierr.CodeFailedPrecondition || !strings.HasPrefix(out.Message, "The day for this reminder has already come") {
		t.Errorf("refusal = %+v", out)
	}
	if got := e.remindersOf(id); !slices.Equal(got, []string{"after 2026-11-26 off"}) {
		t.Errorf("reminders = %q, want nothing changed", got)
	}

	// One that has gone stays as it is, whatever is asked for the other.
	e.Exec(`INSERT INTO invoice_reminders (invoice_id, timing, practice_id, is_on, set_by_staff_id, set_at, handled_at) VALUES ($1, 'before', $2, true, $3, now(), now())`,
		id, e.Practice.ID, e.Staff.ID)
	want := []string{"before 2026-11-20 not_sent", afterNov26On}
	if got := wordReminders(e.putReminders(id, invoicereminder.After).Reminders); !slices.Equal(got, want) {
		t.Errorf("reminders = %q, want %q", got, want)
	}
}

func TestPutInvoiceRemindersHandler_Refuses(t *testing.T) {
	e := raisable(t)
	id := e.raiseReminding("2026-12-20", bothReminders).ID
	body := reqtest.JSON(payments.InvoiceRemindersRequest{})

	reqtest.ExpectStatus(t, http.MethodPut, e.PracticeURL(remindersPath(id)), http.StatusForbidden, e.As(e.Colleague(fixture.Doula())), body)
	e.expect(http.MethodPut, remindersPath(unknownID), http.StatusNotFound, body)
	e.expect(http.MethodPut, remindersPath(id), http.StatusBadRequest, reqtest.RawJSON([]byte("{")))
	e.expect(http.MethodPost, invoiceActionPath(id, "void"), http.StatusOK)
	if out := e.remindersRefused(id, http.StatusConflict); !strings.HasPrefix(out.Message, "This Invoice isn't open") {
		t.Errorf("refusal = %q", out.Message)
	}
	other, _ := remindable(t)
	otherID := testdb.Scalar[string](t, other.DB.Admin, `SELECT id::text FROM invoices`)
	testdb.SetPracticeTimezone(t, other.DB, other.Practice.ID, "Nowhere/Atlantis")
	other.expect(http.MethodPut, remindersPath(otherID), http.StatusInternalServerError, body)
}
