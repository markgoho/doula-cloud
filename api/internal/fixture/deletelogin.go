package fixture

import (
	"context"
	"database/sql"
	"net/http"

	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/idempotency"
	"doula-cloud/api/internal/objectstore"
	"doula-cloud/api/internal/offer"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/tasknudge"
)

func noSuppression(context.Context, *sql.Tx, string) (bool, error) {
	// coverage:ignore reason: login deletion never asks whether an address is suppressed
	return false, nil
}

func mountStaffauth(g *staffauth.GatedRouter, ir *idempotency.Router, app *sql.DB) {
	staffauth.Mount(g, ir, app, authntest.Verifier{}, authntest.NewFakeAccountManager(), tasknudge.NoOpEnqueuer{}, noSuppression, objectstore.NewMemoryStore(), offer.WithdrawForDeparture, nil)
}

// DeleteLogin has who delete their own login through staffauth's own route,
// for a test of what a Practice reads afterward.
func (s *Scene) DeleteLogin(who StaffRecord) {
	s.T.Helper()
	srv, session := ServeStaff(s.T, s.DB, who.UID, mountStaffauth)
	reqtest.ExpectStatus(s.T, http.MethodDelete, srv.URL+"/api/staff/account", http.StatusNoContent,
		reqtest.Session(session), reqtest.Header("X-Confirmed", "true"))
}
