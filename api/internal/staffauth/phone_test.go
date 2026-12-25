package staffauth_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

const phoneRoute = "/api/staff/phone"

func (e *env) putPhone(phone string) string {
	e.T.Helper()
	return reqtest.Expect[staffauth.PhoneResponse](e.T, http.MethodPut, e.URL(phoneRoute), http.StatusOK,
		e.SignedIn, reqtest.JSON(staffauth.UpdatePhoneRequest{Phone: phone})).Phone
}

func TestUpdatePhone_AddsChangesAndClearsAndRecordsEach(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))

	if got := e.putPhone(" (585) 555-0142 "); got != "+15855550142" {
		t.Fatalf("stored %q, want E.164", got)
	}
	if got := e.sessionAs(e.SignedIn).Phone; got != "+15855550142" {
		t.Fatalf("session phone = %q", got)
	}
	e.putPhone("585 555 0142")
	e.putPhone("585 555 0199")
	e.putPhone("")
	if got := e.sessionAs(e.SignedIn).Phone; got != "" {
		t.Fatalf("session phone after clearing = %q", got)
	}

	recorded := testdb.Column[string](t, e.DB.Admin,
		`SELECT action || ' ' || (actor_staff_id = subject_id) || ' ' || diff::text FROM activity
		  WHERE subject_id = $1 AND action LIKE 'phone_%' ORDER BY created_at, id`, e.Staff.ID)
	want := []string{
		string(activity.ActionPhoneAdded) + " true {}",
		string(activity.ActionPhoneChanged) + " true {}",
		string(activity.ActionPhoneRemoved) + " true {}",
	}
	if !slices.Equal(recorded, want) {
		t.Fatalf("recorded %q, want %q", recorded, want)
	}
}

func TestUpdatePhone_RefusesWhatIsNotANumber(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Doula()))
	reqtest.ExpectStatus(t, http.MethodPut, e.URL(phoneRoute), http.StatusBadRequest,
		e.SignedIn, reqtest.JSON(staffauth.UpdatePhoneRequest{Phone: "call me"}))
	reqtest.ExpectStatus(t, http.MethodPut, e.URL(phoneRoute), http.StatusBadRequest,
		e.SignedIn, reqtest.JSON("not an object"))
	reqtest.ExpectStatus(t, http.MethodPut, e.URL(phoneRoute), http.StatusUnauthorized,
		reqtest.Session(""), reqtest.JSON(staffauth.UpdatePhoneRequest{Phone: "585 555 0142"}))
	if got := e.sessionAs(e.SignedIn).Phone; got != "" {
		t.Fatalf("a refused save stored %q", got)
	}
}
