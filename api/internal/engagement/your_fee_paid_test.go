package engagement_test

import (
	"testing"

	"doula-cloud/api/internal/fixture"
)

// seedFeeAttachmentID is seedFeeAttachment returning the Attachment's id, so
// a Fee Payment can stand against it.
func seedFeeAttachmentID(t *testing.T, e *env, staffID string, feeCents int64) string {
	t.Helper()
	seedFeeAttachment(t, e.DB, e.Engagement.ID, staffID, staffID, feeCents, "2026-07-23T03:30:00Z")
	var id string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`SELECT id FROM engagement_attachments WHERE engagement_id = $1 AND staff_id = $2`, e.Engagement.ID, staffID,
	).Scan(&id); err != nil {
		t.Fatalf("read attachment id: %v", err)
	}
	return id
}

// payFee records a Fee Payment against attachmentID and answers its id.
func payFee(t *testing.T, e *env, attachmentID string, cents int64) string {
	t.Helper()
	var id string
	if err := e.DB.Admin.QueryRowContext(t.Context(),
		`INSERT INTO attachment_fee_payments (practice_id, attachment_id, kind, amount_cents, method, paid_on, recorded_by, recorded_at)
		 VALUES ($1, $2, 'recorded', $3, 'check', '2026-12-12', $4, now()) RETURNING id`,
		e.Practice.ID, attachmentID, cents, e.Staff.ID,
	).Scan(&id); err != nil {
		t.Fatalf("seed fee payment: %v", err)
	}
	return id
}

// #2755: a contractor reads on her own record whether her fee is paid, the
// payment that stands against it, and nothing once it is reversed.
func TestDetailHandler_ContractorReadsHerFeePaid(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Contractor()), withEngagement(fixture.Status(fixture.StatusActive)))
	attachmentID := seedFeeAttachmentID(t, e, e.Staff.ID, 45000)

	if d := e.detail(); d.YourFee == nil || d.YourFee.Paid != nil {
		t.Fatalf("yourFee = %+v, want her fee with no payment yet", d.YourFee)
	}

	paymentID := payFee(t, e, attachmentID, 45000)
	paid := e.detail().YourFee.Paid
	if paid == nil || paid.AmountCents != 45000 || paid.Method != "check" || paid.PaidOn != "2026-12-12" {
		t.Fatalf("yourFee.paid = %+v, want $450.00 by check on 2026-12-12", paid)
	}

	e.Exec(`INSERT INTO attachment_fee_payments (practice_id, attachment_id, kind, amount_cents, target_id, reason, recorded_by, recorded_at)
		 VALUES ($1, $2, 'reversal', -45000, $3, 'bounced', $4, now())`, e.Practice.ID, attachmentID, paymentID, e.Staff.ID)
	if got := e.detail().YourFee.Paid; got != nil {
		t.Fatalf("yourFee.paid = %+v, want none once the Fee Payment is reversed", got)
	}
}

// Another Doula on the same Engagement never receives a payment that is not
// hers, and a Doula with no fee receives no yourFee at all.
func TestDetailHandler_FeePaidIsOnlyTheReadersOwn(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Contractor()), withEngagement(fixture.Status(fixture.StatusActive)))
	other := e.Colleague(fixture.Doula(), fixture.Contractor())
	employee := e.Colleague(fixture.Doula())
	owner := e.Colleague(fixture.Owner())
	paidAttachment := seedFeeAttachmentID(t, e, e.Staff.ID, 45000)
	seedFeeAttachmentID(t, e, other.ID, 60000)
	e.Exec(`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by) VALUES ($1, $2, 'granted', $2)`, e.Engagement.ID, employee.ID)
	payFee(t, e, paidAttachment, 45000)

	if got := e.detailAs(other).YourFee; got == nil || got.AmountCents != 60000 || got.Paid != nil {
		t.Fatalf("the other Doula's yourFee = %+v, want her own $600.00 fee, unpaid, and not the payment against Lena's", got)
	}
	if got := e.detailAs(employee).YourFee; got != nil {
		t.Fatalf("the Doula with no fee reads yourFee = %+v, want absent", got)
	}
	if got := e.detailAs(owner).YourFee; got != nil {
		t.Fatalf("the Owner reads yourFee = %+v, want absent", got)
	}
}
