package claim_test

import (
	"net/http"
	"testing"

	"doula-cloud/api/internal/testdb"
)

func TestRecurring_AnAnswerThatWaitedOver90DaysIsComparedFromTheDayItIsApplied(t *testing.T) {
	p := &practices{env: newEnv(t)}
	v := p.lateDraft()
	arrived := p.now
	p.remitOn(answeredDay, "TRN-K1", paying(v.PatientControlNumber, cutToFifty))
	lines := func(when string, want int) {
		t.Helper()
		if got := p.compared(); got.Lines != want {
			t.Fatalf("%s: differences = %+v, want %d lines", when, got, want)
		}
	}
	lines("while it waits", 0)

	applied := arrived.AddDate(0, 0, 100)
	p.moveTo(applied)
	p.mail(v.ClaimID, http.StatusOK, courtMailing())

	lines("the day it is applied", 1)
	if day := testdb.Scalar[string](t, p.DB.Admin, `SELECT received_on::text FROM claim_settlements_to_compare($1)`, applied.AddDate(0, 0, -90)); day != arrived.UTC().Format("2006-01-02") {
		t.Errorf("the payment's day = %s, want the day the answer came, %s", day, arrived)
	}
	p.moveTo(applied.AddDate(0, 0, 89))
	lines("89 days after it is applied", 1)
	p.moveTo(applied.AddDate(0, 0, 91))
	lines("91 days after it is applied", 0)
}

func TestRecurring_AnAnswerAppliedAsItComesIsComparedFor90Days(t *testing.T) {
	p := &practices{env: newEnv(t)}
	v := p.sent()
	p.remit("TRN-K2", paying(v.PatientControlNumber, cutToFifty))
	arrived := p.now
	for day, want := range map[int]int{89: 1, 91: 0} {
		p.moveTo(arrived.AddDate(0, 0, day))
		if got := p.compared(); got.Lines != want {
			t.Errorf("%d days on: differences = %+v, want %d lines", day, got, want)
		}
	}
}
