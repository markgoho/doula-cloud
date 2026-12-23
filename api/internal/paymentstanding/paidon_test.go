package paymentstanding_test

import (
	"testing"
	"time"

	"doula-cloud/api/internal/paymentstanding"
)

func TestPaidOn_IsThePracticesDayUnlessTheDayWasTyped(t *testing.T) {
	newYork, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	lateEvening := time.Date(2027, 3, 3, 2, 30, 0, 0, time.UTC)
	if got := paymentstanding.PaidOn(lateEvening, false, newYork); got != "2027-03-02" {
		t.Errorf("9:30pm in New York = %q, want 2027-03-02", got)
	}
	typed := time.Date(2027, 3, 3, 0, 0, 0, 0, time.UTC)
	if got := paymentstanding.PaidOn(typed, true, newYork); got != "2027-03-03" {
		t.Errorf("a typed Mar 3 = %q, want 2027-03-03", got)
	}
}
