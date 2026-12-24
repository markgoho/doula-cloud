package feepayment_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/feepayment"
	scenes "doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
)

func TestDeletedLogin_AFeeAndItsPaymentStayListed(t *testing.T) {
	s := scenes.NewScene(t, scenes.Routes(feepayment.Mount), scenes.SignedInAs(scenes.Owner()), scenes.WithEngagement())
	doula, payer := s.Colleague(scenes.Contractor()), s.Colleague(scenes.Admin())
	attachmentID := seedAcceptedOffer(t, s.DB, s.Engagement.ID, doula.ID, feeCents)
	fees := s.PracticeURL("/engagements/" + s.Engagement.ID + "/doula-fees")
	reqtest.ExpectStatus(t, http.MethodPost, fees+"/"+attachmentID+"/payments", http.StatusCreated, s.As(payer),
		reqtest.JSON(map[string]string{keyMethod: methodCash, keyPaidOn: paidOn}))
	s.DeleteLogin(doula)
	s.DeleteLogin(payer)

	items := reqtest.Expect[feepayment.ListResponse](t, http.MethodGet, fees, http.StatusOK, s.SignedIn).Items

	if len(items) != 1 || items[0].StaffID != doula.ID || items[0].DoulaName != activity.DepartedStaffName || items[0].AmountCents != feeCents {
		t.Fatalf("fees = %+v, want the fee of %q", items, activity.DepartedStaffName)
	}
	if paid := items[0].Paid; paid == nil || paid.RecordedBy != activity.DepartedStaffName {
		t.Fatalf("paid = %+v, want it recorded by %q", paid, activity.DepartedStaffName)
	}
}
