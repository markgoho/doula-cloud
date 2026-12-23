package fixture

import (
	"net/http"

	"doula-cloud/api/internal/reqtest"
)

// EndMembership has an Owner remove who from the Practice through staffauth's
// own route, for a test of what the Practice reads afterward.
func (s *Scene) EndMembership(who StaffRecord) {
	s.T.Helper()
	srv, session := ServeStaff(s.T, s.DB, s.Colleague(Owner()).UID, mountStaffauth)
	reqtest.ExpectStatus(s.T, http.MethodDelete, srv.URL+"/api/practices/"+s.Practice.ID+"/staff/"+who.ID+"/membership", http.StatusNoContent,
		reqtest.Session(session), reqtest.Header("X-Confirmed", "true"))
}
