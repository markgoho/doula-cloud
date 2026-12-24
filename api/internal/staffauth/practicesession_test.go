package staffauth_test

import (
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/flag"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

// practiceSessionAs reads GET /api/practices/{practiceId}/session with
// credential and requires the 200.
func (e *env) practiceSessionAs(credential reqtest.Option) staffauth.PracticeSessionResponse {
	e.T.Helper()
	return reqtest.Expect[staffauth.PracticeSessionResponse](e.T, http.MethodGet, e.PracticeURL("/session"), http.StatusOK, credential)
}

// practiceSession reads it as the Staff member at the screen.
func (e *env) practiceSession() staffauth.PracticeSessionResponse {
	e.T.Helper()
	return e.practiceSessionAs(e.SignedIn)
}

// TestPracticeSessionHandler_ReportsPracticeAndRoles proves the moved
// handler (#836, out of routes_practice.go and into this package)
// answers with the caller's Practice name, roles, and employment-type
// axis -- exercised here through staffauth.Mount, the production
// interface, rather than through api's own route table.
func TestPracticeSessionHandler_ReportsPracticeAndRoles(t *testing.T) {
	e := newEnv(t,
		viaScene(fixture.InPractice(fixture.PracticeName("Practice Session Test Practice"))),
		signedInAs(fixture.Owner(), fixture.Doula(), fixture.Contractor()))

	out := e.practiceSession()

	if out.PracticeID != e.Practice.ID {
		t.Fatalf("practiceId = %q, want %q", out.PracticeID, e.Practice.ID)
	}
	if out.PracticeName != "Practice Session Test Practice" {
		t.Fatalf("practiceName = %q, want %q", out.PracticeName, "Practice Session Test Practice")
	}
	if len(out.Roles) != 2 {
		t.Fatalf("roles = %v, want 2 entries", out.Roles)
	}
	if !out.IsContractor {
		t.Fatal("isContractor = false, want true")
	}
	// #909: the caller's own Staff id rides along, so a route under this
	// Practice knows which roster entry is her without a second call.
	if out.StaffID != e.Staff.ID {
		t.Fatalf("staffId = %q, want %q", out.StaffID, e.Staff.ID)
	}

	lastPracticeID := testdb.Scalar[string](t, e.DB.Admin, `SELECT last_practice_id FROM staff WHERE identity_uid = $1`, e.Staff.UID)
	if lastPracticeID != e.Practice.ID {
		t.Fatalf("last_practice_id = %q, want %q", lastPracticeID, e.Practice.ID)
	}
}

// TestPracticeSessionHandler_HasClients proves HasClients (#2183) reads
// false for a Practice with no Client and true once it has one, whoever
// asks: a contractor Doula with no attachment reads the Practice's
// answer, not her own reach, so the bar still offers her Offers.
func TestPracticeSessionHandler_HasClients(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner(), fixture.Doula()))
	contractor := e.As(e.Colleague(fixture.Doula(), fixture.Contractor()))

	if e.practiceSession().HasClients {
		t.Fatal("hasClients = true, want false before any Client exists")
	}

	testdb.SeedNamedClient(t, e.DB, e.Practice.ID, "First Client", "")

	if !e.practiceSession().HasClients {
		t.Fatal("hasClients = false, want true once the Practice has a Client")
	}
	if !e.practiceSessionAs(contractor).HasClients {
		t.Fatal("hasClients = false for a contractor with no attachment, want the Practice's answer")
	}
}

// TestPracticeSessionHandler_Flags proves the session names each Flag that
// is on for this Practice (#2732), and none that is on only for another.
func TestPracticeSessionHandler_Flags(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))
	other := testdb.SeedPractice(t, e.DB, "Another Practice")
	list := func(practiceID string) {
		t.Helper()
		if _, err := e.DB.Admin.ExecContext(t.Context(), `INSERT INTO flag_practices VALUES ($1, $2)`, flag.Example.Key(), practiceID); err != nil {
			t.Fatal(err)
		}
	}
	list(other)

	if got := e.practiceSession().Flags; len(got) != 0 {
		t.Fatalf("flags = %v, want none", got)
	}
	if got := e.sessionAs(e.SignedIn).Memberships[0].Flags; len(got) != 0 {
		t.Fatalf("membership flags = %v, want none", got)
	}

	list(e.Practice.ID)

	if got := e.practiceSession().Flags; !slices.Equal(got, []flag.Key{flag.Example.Key()}) {
		t.Fatalf("flags = %v, want %q", got, flag.Example.Key())
	}
	if got := e.sessionAs(e.SignedIn).Memberships[0].Flags; !slices.Equal(got, []flag.Key{flag.Example.Key()}) {
		t.Fatalf("membership flags = %v, want %q", got, flag.Example.Key())
	}
}

// TestPracticeSessionHandler_HasOtherDoulas proves HasOtherDoulas (#2675)
// is false for the Practice's only Doula, and true for an Admin beside her
// and for her once a second Doula joins.
func TestPracticeSessionHandler_HasOtherDoulas(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner(), fixture.Doula()))
	admin := e.As(e.Colleague(fixture.Roles(adminRole)))

	if e.practiceSession().HasOtherDoulas {
		t.Fatal("hasOtherDoulas = true for the only Doula, want false")
	}
	if !e.practiceSessionAs(admin).HasOtherDoulas {
		t.Fatal("hasOtherDoulas = false for an Admin beside a Doula, want true")
	}

	e.Colleague(fixture.Doula(), fixture.Contractor())

	if !e.practiceSession().HasOtherDoulas {
		t.Fatal("hasOtherDoulas = false once a second Doula joins, want true")
	}
}

// TestPracticeSessionHandler_ClientsCanPay proves ClientsCanPay (#2293)
// is cardpayments.ClientsCanPay's fact: false until the Practice's card
// payments capability is active, then true.
func TestPracticeSessionHandler_ClientsCanPay(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))

	if e.practiceSession().ClientsCanPay {
		t.Fatal("clientsCanPay = true before card payments are active, want false")
	}

	testdb.SeedClientsCanPay(t, e.DB, e.Practice.ID)

	if !e.practiceSession().ClientsCanPay {
		t.Fatal("clientsCanPay = false once card payments are active, want true")
	}
}

// TestPracticeSessionHandler_BillingMode proves BillingMode (#2200) is
// practices.billing_mode as stored: empty until the Practice has chosen
// one, then the word it chose.
func TestPracticeSessionHandler_BillingMode(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner()))

	if got := e.practiceSession().BillingMode; got != "" {
		t.Fatalf("billingMode = %q before one is chosen, want empty", got)
	}

	testdb.SeedBillingMode(t, e.DB, e.Practice.ID, "by_hand")

	if got := e.practiceSession().BillingMode; got != "by_hand" {
		t.Fatalf("billingMode = %q, want by_hand", got)
	}
}

func TestPracticeSessionHandler_OnCallChangesAt(t *testing.T) {
	e := newEnv(t)
	doula := e.As(e.Colleague(fixture.Doula()))
	e.Exec(`UPDATE practices SET on_call_changes_at = '07:30' WHERE id = $1`, e.Practice.ID)

	if got := e.practiceSessionAs(doula).OnCallChangesAt; got != "07:30" {
		t.Fatalf("on call changes at %q for a Doula, want the Practice's 07:30", got)
	}
}

// TestPracticeSessionHandler_Timezone proves Timezone (#2867) is
// practices.timezone as stored, for every caller, and follows a change of it.
func TestPracticeSessionHandler_Timezone(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner(), fixture.Doula()))
	doula := e.As(e.Colleague(fixture.Doula()))

	if got := e.practiceSession().Timezone; got != "America/New_York" {
		t.Fatalf("timezone = %q, want America/New_York", got)
	}

	testdb.SetPracticeTimezone(t, e.DB, e.Practice.ID, "Asia/Tokyo")

	if got := e.practiceSession().Timezone; got != "Asia/Tokyo" {
		t.Fatalf("timezone = %q after the change, want Asia/Tokyo", got)
	}
	if got := e.practiceSessionAs(doula).Timezone; got != "Asia/Tokyo" {
		t.Fatalf("timezone = %q for a Doula, want the Practice's Asia/Tokyo", got)
	}
}

// TestPracticeSessionHandler_EmployeeNotContractor proves IsContractor
// reads false for an employee Membership, not just true for a
// contractor.
func TestPracticeSessionHandler_EmployeeNotContractor(t *testing.T) {
	e := newEnv(t)

	if e.practiceSession().IsContractor {
		t.Fatal("isContractor = true, want false for an employee")
	}
}

// TestPracticeSessionHandler_RosterFacts proves HasMultipleDoulas and
// HasOtherStaff (#3122) follow the live memberships: false for a solo
// Practice and with only a pending Invitation, true once a second Doula's
// Invitation is accepted, and back to false for HasMultipleDoulas once she
// loses the role or leaves.
func TestPracticeSessionHandler_RosterFacts(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner(), fixture.Doula()))

	want := func(step string, multiple, otherStaff bool) {
		t.Helper()
		got := e.practiceSession()
		if got.HasMultipleDoulas != multiple || got.HasOtherStaff != otherStaff {
			t.Fatalf("%s: hasMultipleDoulas = %v, hasOtherStaff = %v, want %v and %v",
				step, got.HasMultipleDoulas, got.HasOtherStaff, multiple, otherStaff)
		}
	}

	want("solo Practice", false, false)

	e.inviteLive("second@example.com", employeeType)
	want("a pending Invitation", false, false)

	second := e.Colleague(fixture.Doula())
	want("the Invitation accepted", true, true)

	e.patch(second.ID, staffauth.UpdateMembershipRequest{Roles: []string{adminRole}, EmploymentType: employeeType}, http.StatusOK)
	want("she loses the Doula role", false, true)

	e.patch(second.ID, asDoula(), http.StatusOK)
	want("she is a Doula again", true, true)

	e.remove(second.ID, http.StatusNoContent)
	want("she is removed", false, false)
}

// TestPracticeSessionHandler_AdminBesideOneDoula proves an Admin who is not
// a Doula, with one Doula at the Practice, has another Doula and another
// Staff member but no choice of Doula (#3122).
func TestPracticeSessionHandler_AdminBesideOneDoula(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner(), fixture.Doula()))
	admin := e.As(e.Colleague(fixture.Roles(adminRole)))

	got := e.practiceSessionAs(admin)
	if !got.HasOtherDoulas || got.HasMultipleDoulas || !got.HasOtherStaff {
		t.Fatalf("Admin beside one Doula: hasOtherDoulas = %v, hasMultipleDoulas = %v, hasOtherStaff = %v, want true, false, true",
			got.HasOtherDoulas, got.HasMultipleDoulas, got.HasOtherStaff)
	}
}

// TestPracticeSessionHandler_HasOtherOwnerOrAdmin proves HasOtherOwnerOrAdmin
// (#3148) is false for a solo Practice and beside a Doula with neither role,
// and true once anyone besides the caller holds Owner or Admin.
func TestPracticeSessionHandler_HasOtherOwnerOrAdmin(t *testing.T) {
	e := newEnv(t, signedInAs(fixture.Owner(), fixture.Doula()))

	if e.practiceSession().HasOtherOwnerOrAdmin {
		t.Fatal("hasOtherOwnerOrAdmin = true for a solo Practice, want false")
	}

	doula := e.Colleague(fixture.Doula())
	if e.practiceSession().HasOtherOwnerOrAdmin {
		t.Fatal("hasOtherOwnerOrAdmin = true beside a Doula with no Owner or Admin role, want false")
	}

	e.patch(doula.ID, staffauth.UpdateMembershipRequest{Roles: []string{"doula", adminRole}, EmploymentType: employeeType}, http.StatusOK)
	if !e.practiceSession().HasOtherOwnerOrAdmin {
		t.Fatal("hasOtherOwnerOrAdmin = false beside an Admin, want true")
	}
}
