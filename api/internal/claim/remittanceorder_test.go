package claim_test

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/claim"
	"doula-cloud/api/internal/claimmoney"
	"doula-cloud/api/internal/clearinghouse"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

func TestRemittance_AReversalComesBeforeItsReplacementHoweverTheyArrive(t *testing.T) {
	const paid = 5000
	for name, tick := range map[string]time.Duration{"at one instant": 0, "one after the other": time.Microsecond} {
		for order, reversedFirst := range map[string]bool{"reversal first": true, "replacement first": false} {
			t.Run(name+", "+order, func(t *testing.T) {
				e := newEnv(t, fixture.AlsoMounting(fixture.Routes(func(g *staffauth.GatedRouter, _ *idempotency.Router) { claimmoney.Mount(g) })))
				v := e.sent()
				e.tick = tick
				e.remit("TRN-0", remitted("1", v.PatientControlNumber, "TCN-0", paid, "97"))
				for i := range 6 {
					e.anHourPasses()
					both := []clearinghouse.RemittedClaim{
						remitted("22", v.PatientControlNumber, "TCN-1", -paid, ""),
						remitted("1", v.PatientControlNumber, "TCN-1", paid, "97"),
					}
					if !reversedFirst {
						both[0], both[1] = both[1], both[0]
					}
					e.remit(fmt.Sprintf("TRN-%d", i+1), both...)
				}

				money := reqtest.Expect[claimmoney.Response](t, http.MethodGet, e.PracticeURL("/claim-payments"), http.StatusOK, e.SignedIn)

				for _, d := range money.Deposits {
					if d.TraceNumber == "TRN-0" {
						continue
					}
					if len(d.Claims) != 2 || d.Claims[0].State != claimmoney.StateReversed || d.Claims[1].State != claimmoney.StatePaidInPart {
						t.Errorf("%s = %+v, want the reversal and then a payment of $50.00 of $84.37", d.TraceNumber, d.Claims)
					}
				}
				if money.TotalCents != paid || testdb.Scalar[int](t, e.DB.Admin, `SELECT sum(paid_cents) FROM claim_payments`) != paid {
					t.Errorf("total = %d, want %d", money.TotalCents, paid)
				}
				if st := e.read(v.ClaimID).ClaimStatus; st.State != claim.StatePaidInPart || !st.CanVoid {
					t.Errorf("status = %+v", st)
				}
			})
		}
	}
}
