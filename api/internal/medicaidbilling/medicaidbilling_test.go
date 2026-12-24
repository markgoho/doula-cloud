package medicaidbilling_test

import (
	"net/http"
	"os"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/medicaidbilling"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

func TestMain(m *testing.M) {
	os.Exit(testdb.Main(m))
}

func mountBill(_ *staffauth.GatedRouter, ir *idempotency.Router) {
	medicaidbilling.Behind(ir).Replayable("POST /api/practices/{practiceId}/bill", false,
		http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) }))
}

func TestBehind_RefusesAWriteUntilTheFlagIsOnForThePractice(t *testing.T) {
	off := fixture.NewScene(t, fixture.Routes(mountBill))
	refusal := apierrtest.Expect(t, http.MethodPost, off.PracticeURL("/bill"), http.StatusConflict, off.SignedIn)
	if refusal.Code != apierr.CodeMedicaidBillingOff || refusal.Message != medicaidbilling.MsgOff {
		t.Fatalf("refusal = %+v", refusal)
	}

	on := fixture.NewScene(t, fixture.Routes(mountBill), fixture.InPractice(fixture.FlagOn(flag.MedicaidBilling)))
	reqtest.ExpectStatus(t, http.MethodPost, on.PracticeURL("/bill"), http.StatusNoContent, on.SignedIn)
}
