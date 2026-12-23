package payments_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	partDay1 = "2099-01-05"
	partDay2 = "2099-02-05"
	partDay3 = "2099-03-05"

	partsField       = "parts"
	secondPartDueOn  = "parts[1].dueOn"
	secondPartAmount = "parts[1].amountCents"
)

func schedulePath(engagementID string) string {
	return "/engagements/" + engagementID + "/contract/payment-schedule"
}

func datedPart(amountCents int64, day string) payments.PaymentSchedulePart {
	return payments.PaymentSchedulePart{AmountCents: amountCents, DueOn: &day}
}

func schedule(parts ...payments.PaymentSchedulePart) payments.PaymentScheduleRequest {
	return payments.PaymentScheduleRequest{Parts: parts}
}

func (e *env) setSchedule(engagementID string, req payments.PaymentScheduleRequest, opts ...reqtest.Option) []payments.InvoiceView {
	e.T.Helper()
	return reqtest.Expect[payments.PaymentScheduleResponse](e.T, http.MethodPost, e.PracticeURL(schedulePath(engagementID)), http.StatusCreated,
		append([]reqtest.Option{e.SignedIn, reqtest.JSON(req)}, opts...)...).Invoices
}

// requireNoSchedule proves a refused schedule left nothing behind: no
// Invoice, no Activity entry, no Notification, no billing mode.
func (e *env) requireNoSchedule() {
	e.T.Helper()
	e.requireNothingRaised()
	for what, query := range map[string]string{
		"activity rows":     `SELECT count(*) FROM activity WHERE action = 'invoice_raised'`,
		"notification rows": `SELECT count(*) FROM invoice_notice_outbox`,
	} {
		if got := testdb.Scalar[int](e.T, e.DB.Admin, query); got != 0 {
			e.T.Fatalf("%s = %d, want 0", what, got)
		}
	}
}

func TestPostPaymentScheduleHandler_EachPartIsAnOrdinaryInvoice(t *testing.T) {
	for _, role := range []fixture.StaffOption{fixture.Owner(), fixture.Admin()} {
		e := newEnv(t, signedInAs(role), withBillingMode(payments.BillingModeByHand))
		engagementID, contractID := e.signedContract()

		made := e.setSchedule(engagementID, schedule(datedPart(5000, partDay1), datedPart(5000, partDay2), datedPart(5000, partDay3)))

		e.requireBilling(engagementID, seededPriceCents, 0)
		wantDays := []string{partDay1, partDay2, partDay3}
		wantReferences := []string{firstInvoiceReference, secondInvoiceReference, "INV-0003"}
		listed := e.listInvoices(engagementID).Items
		if len(made) != 3 || len(listed) != 3 {
			t.Fatalf("made %d and listed %d Invoices, want 3 of each", len(made), len(listed))
		}
		for i, view := range made {
			if view.ContractID != contractID || view.Status != invoiceStatusOpen || view.AmountCents != 5000 ||
				view.DueOn != wantDays[i] || view.Reference != wantReferences[i] || view.BillingMode != payments.BillingModeByHand {
				t.Fatalf("invoice %d = %+v, want open, 5000, due %s, %s, by hand", i, view, wantDays[i], wantReferences[i])
			}
			if got := listed[len(listed)-1-i]; got.ID != view.ID || got.DueOn != view.DueOn {
				t.Fatalf("listed newest first, row %d = %s, want %s", len(listed)-1-i, got.Reference, view.Reference)
			}
		}
	}
}

func TestPostPaymentScheduleHandler_RecordsWhoMadeEachPartAndQueuesOneNotification(t *testing.T) {
	e := newEnv(t, withBillingMode(payments.BillingModeByHand))
	engagementID, _ := e.signedContract()

	made := e.setSchedule(engagementID, schedule(datedPart(4000, partDay1), datedPart(6000, partDay2)))

	rows := activityRows(t, e.DB, "invoice_raised", engagementID)
	if len(rows) != 2 {
		t.Fatalf("invoice_raised rows = %d, want 2", len(rows))
	}
	for i, row := range rows {
		if row.diff["part"] != float64(i+1) || row.diff[partsField] != float64(2) ||
			row.diff["amountCents"] != float64(made[i].AmountCents) || row.diff["dueOn"] != made[i].DueOn || row.diff["invoiceId"] != made[i].ID {
			t.Fatalf("diff %d = %v, want part %d of 2 for %+v", i, row.diff, i+1, made[i])
		}
	}
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM activity WHERE action = 'invoice_raised' AND actor_staff_id = $1`, e.Staff.ID); got != 2 {
		t.Fatalf("rows naming the Staff member = %d, want 2", got)
	}
	if got := testdb.Scalar[int](t, e.DB.Admin, `SELECT count(*) FROM invoice_notice_outbox`); got != 1 {
		t.Fatalf("notifications = %d, want 1 for the whole schedule", got)
	}
	if got := testdb.Scalar[int](t, e.DB.Admin,
		`SELECT count(*) FROM invoice_notice_outbox
		  WHERE kind = 'raised' AND status = 'pending' AND triggered_by_staff_id = $1 AND schedule_invoice_ids = ARRAY[$2, $3]::uuid[]`,
		e.Staff.ID, made[0].ID, made[1].ID); got != 1 {
		t.Fatalf("notification does not name the Staff member and both Invoices")
	}
}

func TestPostPaymentScheduleHandler_BillsWhatEarlierInvoicesLeft(t *testing.T) {
	e := newEnv(t, connected())
	engagementID, _ := e.signedContract(fixture.Kind("birth"), fixture.DueDate("2099-12-20"))
	e.raiseFor(engagementID, 5000)
	week := 37

	made := e.setSchedule(engagementID, schedule(datedPart(3333, partDay1), payments.PaymentSchedulePart{AmountCents: 3334, GestationalWeek: &week}))

	if made[1].DueOn != "2099-11-29" {
		t.Fatalf("week 37 dueOn = %q, want 2099-11-29", made[1].DueOn)
	}
	e.requireBilling(engagementID, 11667, 3333)
}

func TestPostPaymentScheduleHandler_FirstScheduleSetsTheBillingMode(t *testing.T) {
	e := newEnv(t)
	engagementID, _ := e.signedContract()
	req := schedule(datedPart(5000, partDay1), datedPart(5000, partDay2))

	refusal := e.postRefused(schedulePath(engagementID), http.StatusUnprocessableEntity, reqtest.JSON(req))
	if refusal.Details["billingMode"] != payments.DetailBillingModeRequired {
		t.Fatalf("details = %v, want the billing mode question", refusal.Details)
	}
	e.requireNoSchedule()

	req.BillingMode = new(string(payments.BillingModeByHand))
	e.setSchedule(engagementID, req)
	if got := testdb.Scalar[string](t, e.DB.Admin, `SELECT billing_mode::text FROM practices WHERE id = $1`, e.Practice.ID); got != "by_hand" {
		t.Fatalf("billing mode = %q, want by_hand", got)
	}
}

// TestPostPaymentScheduleHandler_RefusesTheWholeSchedule puts each fault
// in the last part: the middleware commits a refused request's
// transaction, so a part written before its check would stay.
func TestPostPaymentScheduleHandler_RefusesTheWholeSchedule(t *testing.T) {
	good := datedPart(5000, partDay1)
	week, badWeek := 37, 50
	past, malformed := "2020-01-01", "soon"
	day := partDay2
	tooMany := make([]payments.PaymentSchedulePart, payments.MaxScheduleParts+1)
	for i := range tooMany {
		tooMany[i] = datedPart(100, partDay1)
	}
	const countRule = "A payment schedule has from 2 to 12 Invoices."
	const overRule = "These Invoices add up to $150.01, more than the $150.00 left to bill on this Contract."
	cases := []struct {
		name   string
		req    payments.PaymentScheduleRequest
		field  string
		detail string
	}{
		{"no parts", schedule(), partsField, countRule},
		{"one part", schedule(good), partsField, countRule},
		{"too many parts", schedule(tooMany...), partsField, countRule},
		{"an amount of zero", schedule(good, datedPart(0, day)), secondPartAmount, detailAmountNotPositive},
		{"a negative amount", schedule(good, datedPart(-1, day)), secondPartAmount, detailAmountNotPositive},
		{"one part over the price", schedule(good, datedPart(15001, day)), secondPartAmount, "Amount cannot be more than $150.00, what is left to bill"},
		{"a total one cent over the price", schedule(good, datedPart(10001, day)), partsField, overRule},
		{"no due day", schedule(good, payments.PaymentSchedulePart{AmountCents: 100}), secondPartDueOn, "Give a date or a week of pregnancy"},
		{"a due day in the past", schedule(good, datedPart(100, past)), secondPartDueOn, "Due day cannot be before today"},
		{"a malformed due day", schedule(good, datedPart(100, malformed)), secondPartDueOn, "Due day must be a real date, like 2027-04-23"},
		{"a date and a week", schedule(good, payments.PaymentSchedulePart{AmountCents: 100, DueOn: &day, GestationalWeek: &week}), secondPartDueOn, "Due day cannot be a date and a week of pregnancy at once"},
		{"a week out of range", schedule(good, payments.PaymentSchedulePart{AmountCents: 100, GestationalWeek: &badWeek}), "parts[1].gestationalWeek", "Week of pregnancy must be from 20 to 42"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, withBillingMode(payments.BillingModeByHand))
			engagementID, _ := e.signedContract(fixture.Kind("birth"), fixture.DueDate("2099-12-20"))

			refusal := e.postRefused(schedulePath(engagementID), http.StatusBadRequest, reqtest.JSON(tc.req))

			if refusal.Code != apierr.CodeInvalidArgument || refusal.Details[tc.field] != tc.detail {
				t.Fatalf("refusal = %+v, want %s: %q", refusal, tc.field, tc.detail)
			}
			e.requireNoSchedule()
			e.requireBilling(engagementID, 0, seededPriceCents)
		})
	}
}

func TestPostPaymentScheduleHandler_RefusesABodyThatIsNotWholeCents(t *testing.T) {
	e := newEnv(t, withBillingMode(payments.BillingModeByHand))
	engagementID, _ := e.signedContract()

	e.postRefused(schedulePath(engagementID), http.StatusBadRequest,
		reqtest.RawJSON([]byte(`{"parts":[{"amountCents":50.5,"dueOn":"2099-01-05"},{"amountCents":50,"dueOn":"2099-02-05"}]}`)))

	e.requireNoSchedule()
}

func TestPostPaymentScheduleHandler_RefusesWhatASingleInvoiceIsRefused(t *testing.T) {
	req := reqtest.JSON(schedule(datedPart(5000, partDay1), datedPart(5000, partDay2)))

	t.Run("a Contract not signed", func(t *testing.T) {
		e := newEnv(t, withBillingMode(payments.BillingModeByHand))
		engagementID, _ := e.contractWithStatus("sent")
		e.postRefused(schedulePath(engagementID), http.StatusConflict, req)
		e.requireNoSchedule()
	})
	t.Run("no Contract", func(t *testing.T) {
		e := newEnv(t, withBillingMode(payments.BillingModeByHand))
		e.postRefused(schedulePath(fixture.Engagement(t, e.DB, e.Practice).ID), http.StatusNotFound, req)
		e.requireNoSchedule()
	})
	t.Run("a Medicaid Payer", func(t *testing.T) {
		e := newEnv(t, withBillingMode(payments.BillingModeByHand))
		refusal := e.postRefused(schedulePath(e.medicaidEngagement(kindFFS, inForceFrom, "")), http.StatusConflict, req)
		if refusal.Code != apierr.CodeMedicaidInvoiceRefused {
			t.Fatalf("code = %q, want the Medicaid refusal", refusal.Code)
		}
		e.requireNoSchedule()
	})
	t.Run("nothing left to bill", func(t *testing.T) {
		e := newEnv(t, withBillingMode(payments.BillingModeByHand))
		engagementID, _ := e.signedContract()
		e.raise(engagementID)
		e.postRefused(schedulePath(engagementID), http.StatusConflict, req)
		e.requireBilling(engagementID, seededPriceCents, 0)
	})
	t.Run("an erased Client", func(t *testing.T) {
		e := newEnv(t, withBillingMode(payments.BillingModeByHand))
		client := fixture.Client(t, e.DB, e.Practice)
		engagementID, _ := e.signedContract(fixture.ForClient(client))
		fixture.EraseClient(t, e.DB, client.ID)
		e.postRefused(schedulePath(engagementID), http.StatusConflict, req)
		e.requireNoSchedule()
	})
}

func TestPostPaymentScheduleHandler_OnlyAnOwnerOrAnAdmin(t *testing.T) {
	req := reqtest.JSON(schedule(datedPart(5000, partDay1), datedPart(5000, partDay2)))
	for name, role := range map[string]fixture.StaffOption{"an employed Doula": fixture.Doula(), "a contractor Doula": fixture.Contractor()} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, signedInAs(role), withBillingMode(payments.BillingModeByHand))
			engagementID, _ := e.signedContract(fixture.WithDoula(e.Staff))

			e.postRefused(schedulePath(engagementID), http.StatusForbidden, req)

			e.requireNoSchedule()
		})
	}
	t.Run("an Owner of another Practice", func(t *testing.T) {
		e := newEnv(t, withBillingMode(payments.BillingModeByHand))
		other := fixture.Practice(t, e.DB)
		elsewhere := fixture.Engagement(t, e.DB, other).ID
		seedSignedContract(t, e.DB, elsewhere)

		e.postRefused(schedulePath(elsewhere), http.StatusNotFound, req)

		e.requireNoSchedule()
	})
}

func TestPostPaymentScheduleHandler_ARepeatMakesNoDuplicates(t *testing.T) {
	e := newEnv(t, withBillingMode(payments.BillingModeByHand))
	engagementID, _ := e.signedContract()
	req := schedule(datedPart(3000, partDay1), datedPart(3000, partDay2))
	key := reqtest.Header("Idempotency-Key", "schedule-once")

	first := e.setSchedule(engagementID, req, key)
	second := e.setSchedule(engagementID, req, key)

	if len(second) != 2 || first[0].ID != second[0].ID || first[1].ID != second[1].ID {
		t.Fatalf("repeat = %+v, want the first answer again: %+v", second, first)
	}
	e.requireBilling(engagementID, 6000, 9000)
}

// TestPostPaymentScheduleHandler_ConcurrentRaisesCannotPassThePrice races
// schedules against schedules and against single Invoices, each for 10000
// of a 15000 Contract: exactly one request may win, and a schedule that
// wins is whole.
func TestPostPaymentScheduleHandler_ConcurrentRaisesCannotPassThePrice(t *testing.T) {
	amount := int64(10000)
	asSchedule := func(id string) (string, any) {
		return schedulePath(id), schedule(datedPart(4000, partDay1), datedPart(6000, partDay2))
	}
	asInvoice := func(id string) (string, any) {
		return invoicesPath(id), payments.CreateInvoiceRequest{AmountCents: &amount}
	}
	for name, racers := range map[string][]func(string) (string, any){
		"schedules":                     {asSchedule, asSchedule, asSchedule, asSchedule},
		"schedules and single Invoices": {asSchedule, asInvoice, asSchedule, asInvoice},
	} {
		t.Run(name, func(t *testing.T) {
			e := newEnv(t, withBillingMode(payments.BillingModeByHand))
			engagementID, _ := e.signedContract()

			statuses := e.raceRaises(len(racers), func(i int) (string, any) { return racers[i](engagementID) })

			created, wantInvoices := 0, 0
			for i, status := range statuses {
				switch status {
				case http.StatusCreated:
					created++
					wantInvoices = 2
					if path, _ := racers[i](engagementID); path == invoicesPath(engagementID) {
						wantInvoices = 1
					}
				case http.StatusBadRequest:
				default:
					t.Fatalf("statuses = %v, want only 201 and 400", statuses)
				}
			}
			if created != 1 {
				t.Fatalf("statuses = %v, want exactly one 201", statuses)
			}
			if got := invoiceCount(t, e.DB); got != wantInvoices {
				t.Fatalf("invoices = %d, want the winner's %d", got, wantInvoices)
			}
			e.requireBilling(engagementID, 10000, 5000)
		})
	}
}
