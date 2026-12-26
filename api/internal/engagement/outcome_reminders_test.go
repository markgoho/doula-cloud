package engagement_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/testdb"
)

// #3299: recording what happened stops the reminders about money still to
// come. One a person turned on again afterwards is left alone by a correction
// that says the same thing.
func TestRecordBirthOutcomeHandler_StopsInvoiceReminders(t *testing.T) {
	for _, outcome := range []string{engagement.OutcomeLiveBirth, engagement.OutcomeLoss} {
		t.Run(outcome, func(t *testing.T) {
			e := newOwnerEnv(t)
			bornAlive := 0
			if outcome == engagement.OutcomeLiveBirth {
				bornAlive = 2
			}
			e.Exec(`WITH c AS (INSERT INTO contracts (engagement_id, status, prose, amount_cents, sent_at, signed_at) VALUES ($1, 'signed', '', 90000, now(), now()) RETURNING id),
			             i AS (INSERT INTO invoices (practice_id, contract_id, status, amount_cents, reference, due_at, billing_mode)
			                   SELECT $2, c.id, 'open', 90000, 'INV-0001', now() + interval '30 days', 'by_hand' FROM c RETURNING id)
			        INSERT INTO invoice_reminders (invoice_id, timing, practice_id, is_on, set_by_staff_id, set_at)
			        SELECT i.id, 'before', $2, true, $3, now() FROM i`, e.Engagement.ID, e.Practice.ID, e.Staff.ID)
			isOn := func() bool { return testdb.Scalar[bool](t, e.DB.Admin, `SELECT is_on FROM invoice_reminders`) }

			e.putBabies(babiesBody(outcome, 1, 0, false), http.StatusOK)

			if isOn() {
				t.Fatal("the reminder is still on")
			}
			e.Exec(`UPDATE invoice_reminders SET is_on = true, stopped_at = NULL`)
			e.putBabies(babiesBody(outcome, 2, bornAlive, true), http.StatusOK)
			if !isOn() {
				t.Error("correcting the count stopped a reminder turned on since")
			}
		})
	}
}
