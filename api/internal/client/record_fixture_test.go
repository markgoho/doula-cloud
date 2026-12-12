package client_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

type cast struct {
	DB         *testdb.DB
	PracticeID string

	OwnerUID, AdminUID, EmployeeUID, AttachedUID, StrangerUID string
	OwnerID, AdminID, EmployeeID, AttachedID, StrangerID      string
}

func newCast(t *testing.T) *cast {
	t.Helper()
	db := testdb.New(t)
	c := &cast{
		DB:          db,
		OwnerUID:    "cast-owner",
		AdminUID:    "cast-admin",
		EmployeeUID: "cast-employee",
		AttachedUID: "cast-attached",
		StrangerUID: "cast-stranger",
	}
	c.PracticeID, c.OwnerID = testdb.SeedStaffAtNewPractice(t, db, c.OwnerUID, []string{ownerRole}, "employee")
	c.AdminID = testdb.SeedStaffAtPractice(t, db, c.PracticeID, c.AdminUID, []string{adminRole}, "employee")
	c.EmployeeID = testdb.SeedStaffAtPractice(t, db, c.PracticeID, c.EmployeeUID, []string{doulaRole}, "employee")
	c.AttachedID = testdb.SeedContractorAtPractice(t, db, c.PracticeID, c.AttachedUID)
	c.StrangerID = testdb.SeedContractorAtPractice(t, db, c.PracticeID, c.StrangerUID)
	return c
}

func (c *cast) readers() []struct{ Name, UID string } {
	return []struct{ Name, UID string }{
		{ownerRole, c.OwnerUID},
		{adminRole, c.AdminUID},
		{castEmployee, c.EmployeeUID},
		{castAttached, c.AttachedUID},
		{castUnattached, c.StrangerUID},
	}
}

func (c *cast) serve(t *testing.T, uid string) (srv *httptest.Server, session string) {
	t.Helper()
	return newServer(t, c.DB, uid)
}

func (c *cast) detailOf(t *testing.T, uid, clientID string) client.DetailResponse {
	t.Helper()
	return readDetail(t, c, uid, clientID, reqtest.Decode[client.DetailResponse])
}

func readDetail[T any](t *testing.T, c *cast, uid, clientID string, decode func(*testing.T, *http.Response) T) T {
	t.Helper()
	srv, session := c.serve(t, uid)
	defer srv.Close()
	resp := authedGet(t, session, c.url(srv, "/clients/"+clientID))
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	return decode(t, resp)
}

func (c *cast) url(srv *httptest.Server, path string) string {
	return srv.URL + "/api/practices/" + c.PracticeID + path
}
