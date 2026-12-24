package message_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/message"
	"doula-cloud/api/internal/push"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const staffDevice = "https://push.example.com/"

type agency struct {
	db        *testdb.DB
	practice  fixture.PracticeRecord
	elsewhere fixture.PracticeRecord
	staff     map[string]fixture.StaffRecord
}

const (
	owner              = "owner"
	admin              = "admin"
	contractorOwner    = "contractor who is an Owner"
	employeeOn         = "employee on the birth"
	contractorOn       = "contractor on the birth"
	employeeRemoved    = "employee removed from the birth"
	contractorRemoved  = "contractor removed from the birth"
	employeeWorkedOnIt = "employee who worked on it"
	employeeOff        = "employee not on it"
	contractorOff      = "contractor not on it"
	formerMember       = "former member"
	ownerElsewhere     = "contractor here, Owner elsewhere"
)

func newAgency(t *testing.T) *agency {
	t.Helper()
	db := testdb.New(t)
	a := &agency{db: db, practice: fixture.Practice(t, db), elsewhere: fixture.Practice(t, db), staff: map[string]fixture.StaffRecord{}}
	for name, opts := range map[string][]fixture.StaffOption{
		owner:              {fixture.Owner()},
		admin:              {fixture.Admin()},
		contractorOwner:    {fixture.Owner(), fixture.Doula(), fixture.Contractor()},
		employeeOn:         nil,
		contractorOn:       {fixture.Contractor()},
		employeeRemoved:    nil,
		contractorRemoved:  {fixture.Contractor()},
		employeeWorkedOnIt: nil,
		employeeOff:        nil,
		contractorOff:      {fixture.Contractor()},
		formerMember:       nil,
		ownerElsewhere:     {fixture.Contractor()},
	} {
		a.staff[name] = fixture.Staff(t, db, a.practice, opts...)
		testdb.SeedPushSubscription(t, db, "staff", a.staff[name].ID, staffDevice+name)
	}
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO practice_memberships (practice_id, staff_id, roles, employment_type) VALUES ($1, $2, '{owner}', 'employee')`,
		a.elsewhere.ID, a.staff[ownerElsewhere].ID,
	); err != nil {
		t.Fatalf("seed second membership: %v", err)
	}
	return a
}

func (a *agency) birth(t *testing.T, at fixture.PracticeRecord, on ...string) fixture.EngagementRecord {
	t.Helper()
	opts := []fixture.EngagementOption{fixture.NewClient(fixture.WithPortalLogin())}
	for _, name := range on {
		opts = append(opts, fixture.WithDoula(a.staff[name]))
	}
	e := fixture.Engagement(t, a.db, at, opts...)
	if at == a.practice {
		testdb.SeedAttachment(t, a.db, e.ID, a.staff[employeeRemoved].ID, "granted", true)
		testdb.SeedAttachment(t, a.db, e.ID, a.staff[contractorRemoved].ID, "granted", true)
		testdb.SeedAttachment(t, a.db, e.ID, a.staff[employeeWorkedOnIt].ID, "accrued", false)
	}
	return e
}

func (a *agency) notifiedBy(t *testing.T, e fixture.EngagementRecord, who fixture.Signer) []string {
	t.Helper()
	pusher := push.NewFakePusher()
	srv, session := newPortalServerWithPusher(t, a.db, who, pusher)
	defer srv.Close()
	postMessage(t, session, srv.URL+"/api/portal/engagements/"+e.ID+"/messages", "Question about my visit.")
	got := []string{}
	for _, call := range pusher.Calls() {
		got = append(got, strings.TrimPrefix(call.Subscription.Endpoint, staffDevice))
	}
	slices.Sort(got)
	return got
}

// TestClientMessage_NotifiesOnlyTheStaffItIsFor is #4549: the Doulas on the
// Engagement, and the Owners and Admins only where no Doula is on it.
func TestClientMessage_NotifiesOnlyTheStaffItIsFor(t *testing.T) {
	a := newAgency(t)
	left := a.birth(t, a.practice, formerMember)
	testdb.EndMembership(t, a.db, a.practice.ID, a.staff[formerMember].ID, a.staff[owner].ID)

	for _, tc := range []struct {
		name  string
		birth fixture.EngagementRecord
		want  []string
	}{
		{"the Doulas on it", a.birth(t, a.practice, employeeOn, contractorOn), []string{contractorOn, employeeOn}},
		{"an Owner on it, as the Doula", a.birth(t, a.practice, contractorOwner), []string{contractorOwner}},
		{"no Doula on it", a.birth(t, a.practice), []string{admin, contractorOwner, owner}},
		{"its only Doula left the Practice", left, []string{admin, contractorOwner, owner}},
		{"a person at two Practices, on it here", a.birth(t, a.practice, ownerElsewhere), []string{ownerElsewhere}},
		{"a person at two Practices, Owner of this one", a.birth(t, a.elsewhere), []string{ownerElsewhere}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := a.notifiedBy(t, tc.birth, tc.birth.Client)
			if !slices.Equal(got, tc.want) {
				t.Fatalf("a Client's Message notified %q, want %q", got, tc.want)
			}
			support := fixture.SupportPerson(t, a.db, tc.birth, "Alex Rivera", true)
			if fromSupport := a.notifiedBy(t, tc.birth, support); !slices.Equal(fromSupport, tc.want) {
				t.Fatalf("a Support Person's Message notified %q, want %q", fromSupport, tc.want)
			}
			for _, name := range got {
				a.requireOnOverview(t, tc.birth, name)
			}
		})
	}
}

// requireOnOverview holds the push to the Overview's own read: whoever is
// notified finds the Client under "new messages" and can open the thread.
func (a *agency) requireOnOverview(t *testing.T, e fixture.EngagementRecord, name string) {
	t.Helper()
	srv, session := newServerWithPusher(t, a.db, a.staff[name], push.NewFakePusher())
	defer srv.Close()
	practice := srv.URL + "/api/practices/" + e.PracticeID
	reqtest.ExpectStatus(t, http.MethodGet, practice+"/engagements/"+e.ID+"/messages", http.StatusOK, reqtest.Session(session))
	waiting := reqtest.Expect[message.AwaitingReplyResponse](t, http.MethodGet, practice+"/messages/awaiting-reply", http.StatusOK, reqtest.Session(session))
	if !slices.ContainsFunc(waiting.Items, func(item message.AwaitingReplyItem) bool { return item.EngagementID == e.ID }) {
		t.Errorf("%s was notified of a thread their Overview does not show", name)
	}
}

func TestClientMessage_ADoulaWithNoDeviceIsStillWhoItIsFor(t *testing.T) {
	a := newAgency(t)
	e := a.birth(t, a.practice, employeeOn)
	if _, err := a.db.Admin.ExecContext(t.Context(), `DELETE FROM push_subscriptions WHERE owner_id = $1`, a.staff[employeeOn].ID); err != nil {
		t.Fatalf("remove device: %v", err)
	}
	if got := a.notifiedBy(t, e, e.Client); len(got) != 0 {
		t.Fatalf("notified %q, want nobody", got)
	}
}
