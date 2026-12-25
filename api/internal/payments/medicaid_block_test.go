package payments_test

import (
	"net/http"
	"reflect"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/payments"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	listedService  = "Placenta encapsulation"
	writtenService = "Newborn photography class"
	kindFFS        = "medicaid_ffs"
	inForceFrom    = "2020-01-01"
)

// seedPayerPeriod puts a Payer on the Engagement, ended when to is not empty,
// bypassing the Engagement package's own handlers.
func seedPayerPeriod(t *testing.T, db *testdb.DB, practiceID, engagementID, kind, from, to string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO payer_periods (practice_id, engagement_id, kind, jurisdiction, effective_from, effective_to)
		 VALUES ($1, $2, $3, CASE WHEN $3 LIKE 'medicaid%' THEN 'NY' END, $4, NULLIF($5, '')::date)`,
		practiceID, engagementID, kind, from, to,
	); err != nil {
		t.Fatalf("seed payer period: %v", err)
	}
}

func medicaidRequest(service string) reqtest.Option {
	by := string(payments.BillingModeByHand)
	return reqtest.JSON(payments.CreateInvoiceRequest{BillingMode: &by, NotCoveredService: &service})
}

func (e *env) medicaidEngagement(kind, from, to string) string {
	e.T.Helper()
	engagementID, _ := e.signedContract()
	seedPayerPeriod(e.T, e.DB, e.Practice.ID, engagementID, kind, from, to)
	return engagementID
}

func TestPostInvoiceHandler_MedicaidPayerRefusesOnAnyDate(t *testing.T) {
	cases := []struct{ name, kind, from, to string }{
		{"fee-for-service, in force", kindFFS, inForceFrom, ""},
		{"managed care, ended long ago", "medicaid_managed_care", inForceFrom, "2020-06-30"},
		{"fee-for-service, starts in the future", kindFFS, "2099-01-01", ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t)
			engagementID := e.medicaidEngagement(tc.kind, tc.from, tc.to)

			out := e.refuseRaise(engagementID, http.StatusConflict)

			if out.Code != apierr.CodeMedicaidInvoiceRefused || out.Message != payments.MsgMedicaidInvoiceRefused {
				t.Fatalf("refusal = %+v, want the Medicaid refusal", out)
			}
			e.requireNothingRaised()
		})
	}
}

func TestPostInvoiceHandler_TheMedicaidRefusalIsTheSameWithMedicaidBillingOnAndOff(t *testing.T) {
	var refusals []apierr.APIError
	for _, opts := range [][]fixture.PracticeOption{nil, {fixture.FlagOn(flag.MedicaidBilling)}} {
		e := newEnv(t, viaScene(fixture.InPractice(opts...)))
		refusals = append(refusals, e.refuseRaise(e.medicaidEngagement(kindFFS, inForceFrom, ""), http.StatusConflict))
	}
	if refusals[0].Code != apierr.CodeMedicaidInvoiceRefused || !reflect.DeepEqual(refusals[0], refusals[1]) {
		t.Fatalf("off = %+v, on = %+v, want the one Medicaid refusal", refusals[0], refusals[1])
	}
}

func TestHasMedicaidPayer_IsTrueForMedicaidAlone(t *testing.T) {
	for kind, want := range map[string]bool{kindFFS: true, "commercial": false} {
		t.Run(kind, func(t *testing.T) {
			e := newEnv(t)
			engagementID := e.medicaidEngagement(kind, inForceFrom, "")

			got, err := payments.HasMedicaidPayer(t.Context(), e.DB.BeginAs(t, testdb.Practice(e.Practice.ID)), engagementID)

			if err != nil || got != want {
				t.Fatalf("got %v, %v, want %v", got, err, want)
			}
		})
	}
}

func TestPostInvoiceHandler_MedicaidRefusalPrecedesTheAmount(t *testing.T) {
	e := newEnv(t)
	engagementID := e.medicaidEngagement(kindFFS, inForceFrom, "")
	tooMuch := int64(99_999_999)

	out := e.refuseRaiseFor(engagementID, tooMuch, http.StatusConflict)

	if out.Code != apierr.CodeMedicaidInvoiceRefused {
		t.Fatalf("code = %q, want the Medicaid refusal before the amount is read", out.Code)
	}
}

func TestPostInvoiceHandler_TricareAndPrivatePayDoNotBlock(t *testing.T) {
	for _, kind := range []string{"tricare", "commercial", "private_pay"} {
		t.Run(kind, func(t *testing.T) {
			e := newEnv(t)
			engagementID := e.medicaidEngagement(kind, inForceFrom, "")

			out := e.raiseWithMode(engagementID, string(payments.BillingModeByHand))

			if out.MedicaidOverrideActivityID != "" {
				t.Fatalf("override id = %q, want none on an ordinary Invoice", out.MedicaidOverrideActivityID)
			}
		})
	}
}

func TestPostInvoiceHandler_OverridesWithAListedOrWrittenService(t *testing.T) {
	cases := []struct {
		name                           string
		role                           fixture.StaffOption
		service, wantService, wantFrom string
	}{
		{"an Owner, from the program's list", fixture.Owner(), strings.ToLower(listedService), listedService, "list"},
		{"an Owner, written in", fixture.Owner(), "  " + writtenService + " ", writtenService, "written"},
		{"an Admin, from the program's list", fixture.Admin(), listedService, listedService, "list"},
		{"an Admin, written in", fixture.Admin(), writtenService, writtenService, "written"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, signedInAs(tc.role))
			engagementID := e.medicaidEngagement(kindFFS, inForceFrom, "")

			view := reqtest.Expect[payments.InvoiceView](t, http.MethodPost, e.PracticeURL(invoicesPath(engagementID)), http.StatusCreated,
				e.SignedIn, medicaidRequest(tc.service))

			if view.MedicaidOverrideActivityID == "" {
				t.Fatal("the Invoice carries no reference to the override")
			}
			stored := testdb.Scalar[string](t, e.DB.Admin, `SELECT medicaid_override_activity_id::text FROM invoices WHERE id = $1`, view.ID)
			if stored != view.MedicaidOverrideActivityID {
				t.Fatalf("stored reference = %q, want %q", stored, view.MedicaidOverrideActivityID)
			}
			var service, from, actor, subject string
			if err := e.DB.Admin.QueryRowContext(t.Context(),
				`SELECT diff->>'service', diff->>'from', actor_kind::text || ':' || actor_staff_id::text, subject_id::text FROM activity WHERE id = $1 AND action = 'invoice_medicaid_override'`,
				view.MedicaidOverrideActivityID,
			).Scan(&service, &from, &actor, &subject); err != nil {
				t.Fatalf("read the override entry: %v", err)
			}
			if service != tc.wantService || from != tc.wantFrom || actor != "staff:"+e.Staff.ID || subject != engagementID {
				t.Fatalf("entry = %q %q %q on %q, want %q %q by the caller %q on the Engagement", service, from, actor, subject, tc.wantService, tc.wantFrom, e.Staff.ID)
			}
		})
	}
}

func TestPostInvoiceHandler_ADoulaMayNotOverride(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	engagementID := e.medicaidEngagement(kindFFS, inForceFrom, "")

	out := e.postRefused(invoicesPath(engagementID), http.StatusForbidden, medicaidRequest(listedService))

	if out.Message != payments.MsgMedicaidOverrideRefused {
		t.Fatalf("message = %q, want %q", out.Message, payments.MsgMedicaidOverrideRefused)
	}
	e.requireNothingRaised()
	if got := e.activityCount("invoice_medicaid_override", engagementID); got != 0 {
		t.Fatalf("override entries = %d, want none", got)
	}
}

func TestPostInvoiceHandler_OverrideServiceTooLongRefused(t *testing.T) {
	e := newEnv(t)
	engagementID := e.medicaidEngagement(kindFFS, inForceFrom, "")

	out := e.postRefused(invoicesPath(engagementID), http.StatusBadRequest, medicaidRequest(strings.Repeat("a", 201)))

	if out.Details["notCoveredService"] != payments.MsgMedicaidServiceTooLong {
		t.Fatalf("details = %+v, want the service named", out.Details)
	}
	e.requireNothingRaised()
}

func TestPostInvoiceHandler_OverrideWithARefusedAmountRecordsNothing(t *testing.T) {
	e := newEnv(t)
	engagementID := e.medicaidEngagement(kindFFS, inForceFrom, "")
	tooMuch := int64(99_999_999)
	by := string(payments.BillingModeByHand)
	listed := listedService

	e.postRefused(invoicesPath(engagementID), http.StatusBadRequest,
		reqtest.JSON(payments.CreateInvoiceRequest{AmountCents: &tooMuch, BillingMode: &by, NotCoveredService: &listed}))

	if got := e.activityCount("invoice_medicaid_override", engagementID); got != 0 {
		t.Fatalf("override entries = %d, want none for an Invoice that was never raised", got)
	}
}

func TestGetMedicaidBlockHandler(t *testing.T) {
	cases := []struct {
		name         string
		role         fixture.StaffOption
		kind         string
		wantBlocked  bool
		wantOverride bool
	}{
		{"owner on a Medicaid Engagement", fixture.Owner(), kindFFS, true, true},
		{"admin on a Medicaid Engagement", fixture.Admin(), "medicaid_managed_care", true, true},
		{"doula on a Medicaid Engagement", fixture.Doula(), kindFFS, true, false},
		{"owner on a TRICARE Engagement", fixture.Owner(), "tricare", false, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := newEnv(t, signedInAs(tc.role))
			engagementID := e.medicaidEngagement(tc.kind, inForceFrom, "")

			got := reqtest.Expect[payments.MedicaidBlock](t, http.MethodGet, e.PracticeURL(invoicesPath(engagementID)+"/medicaid-block"), http.StatusOK, e.SignedIn)

			if got.Blocked != tc.wantBlocked || got.CanOverride != tc.wantOverride {
				t.Fatalf("block = %+v, want blocked %v override %v", got, tc.wantBlocked, tc.wantOverride)
			}
			if tc.wantBlocked && (got.Program == "" || !slices.Contains(got.NotCovered, listedService)) {
				t.Fatalf("block = %+v, want the program and its list", got)
			}
			if got.NotCovered == nil {
				t.Fatal("notCovered is null, want an empty list")
			}
		})
	}
}
