package payerenrollment_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/payerenrollment"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const hip = "mmc-ny-hip"

func TestStart_AsksOnlyForWhatThePayerNeeds(t *testing.T) {
	cases := map[string][]payerenrollment.TransactionType{
		hip:                         {payerenrollment.TransactionRemittance},
		"mmc-ny-independent-health": {payerenrollment.TransactionClaims, payerenrollment.TransactionRemittance},
	}
	for payerID, want := range cases {
		t.Run(payerID, func(t *testing.T) {
			e := newEnv(t)
			e.ready()

			var got []payerenrollment.TransactionType
			for _, row := range e.startWith(payerID).Enrollments {
				got = append(got, row.TransactionType)
			}

			if !slices.Equal(got, want) || len(e.fake.Calls(clearinghouse.MethodCreateEnrollment)) != len(want) {
				t.Fatalf("asked for %v, want %v", got, want)
			}
		})
	}
}

func TestRead_SaysWhatThePayerNeedsForEachTransaction(t *testing.T) {
	e := newEnv(t)

	needs := e.payerView(e.read(), hip).Needs

	want := []payerenrollment.Need{
		{TransactionType: payerenrollment.TransactionEligibility, Support: payerrates.Supported},
		{TransactionType: payerenrollment.TransactionClaimStatus, Support: payerrates.NotSupported},
		{TransactionType: payerenrollment.TransactionClaims, Support: payerrates.Supported},
		{TransactionType: payerenrollment.TransactionRemittance, Support: payerrates.EnrollmentRequired},
	}
	if !slices.Equal(needs, want) {
		t.Fatalf("needs = %+v, want %+v", needs, want)
	}
}

func TestSendAgain_RefusesWhatThePayerNoLongerNeeds(t *testing.T) {
	e := newEnv(t)
	e.ready()
	id := testdb.Scalar[string](t, e.DB.Admin,
		`INSERT INTO payer_enrollments (practice_id, payer_id, transaction_type, status, status_since, requested_at)
		 VALUES ($1, $2, 'claims', 'rejected', now(), now()) RETURNING id`, e.Practice.ID, hip)

	if rows := e.payerView(e.read(), hip).Enrollments; len(rows) != 1 || rows[0].CanSendAgain {
		t.Fatalf("rows = %+v, want the rejection kept and no Send again", rows)
	}
	reqtest.ExpectStatus(t, http.MethodPost, e.url("payer-enrollments/"+id+"/send-again"), http.StatusConflict, e.SignedIn)
}

func TestEnrollment_LiveNeedsNoEnrollmentWhereThePayerAsksForNone(t *testing.T) {
	e := newEnv(t)
	tx := e.DB.BeginAs(e.T, testdb.Practice(e.Practice.ID))
	defer func() { _ = tx.Rollback() }()

	for _, tc := range []struct {
		payerID, transaction string
		want                 bool
	}{
		{"11315", clearinghouse.TransactionEligibility, true},
		{"11315", clearinghouse.TransactionClaims, true},
		{"95308", clearinghouse.TransactionClaims, false},
		{"MCDNY", clearinghouse.TransactionEligibility, false},
	} {
		live, err := payerenrollment.Enrollment{}.Live(t.Context(), tx, e.Practice.ID, tc.payerID, tc.transaction)
		if err != nil || live != tc.want {
			t.Errorf("%s %s: live = %v, %v, want %v", tc.payerID, tc.transaction, live, err, tc.want)
		}
	}
}

func TestNoLongerNeeded_OnlyWhereTheListSaysThePayerNeedsNone(t *testing.T) {
	for payerID, want := range map[string]bool{hip: true, "medicaid-ny": false, "dropped-payer": false} {
		if got := payerenrollment.NoLongerNeeded(payerID, clearinghouse.TransactionClaims); got != want {
			t.Errorf("%s: %v, want %v", payerID, got, want)
		}
	}
}
