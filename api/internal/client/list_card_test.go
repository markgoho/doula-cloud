package client_test

import (
	"net/http"
	"slices"
	"testing"
	"time"

	"doula-cloud/api/internal/testdb"
)

const (
	onCall   = "onCall"
	dueLater = "dueLater"
	ongoing  = "ongoing"
	notYet   = "notYet"
	past     = "past"
	gapped   = "gap"
)

func daysFromToday(days int) string {
	return time.Now().UTC().AddDate(0, 0, days).Format(time.DateOnly)
}

func careGroups(t *testing.T, srvURL, session, practiceID, query string) (ids, groups []string) {
	t.Helper()
	for _, item := range readClients(t, srvURL, session, practiceID, query).Items {
		ids = append(ids, item.ClientID)
		groups = append(groups, string(item.CareGroup))
	}
	return ids, groups
}

func TestListHandler_GroupsClientsByWhereCareStandsInOneRun(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Care Groups Practice")
	const ownerUID = "staff-care-groups-owner"
	testdb.SeedStaffAtPractice(t, db, practiceID, ownerUID, []string{ownerRole}, "employee")
	staffID := testdb.SeedStaffAtPractice(t, db, practiceID, "staff-care-groups-requester", []string{ownerRole}, "employee")

	// The Practice's start week is 37, so on call opens 21 days before the due date.
	pastDue, pastDueEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Past Due", "", "active")
	setDueDate(t, db, pastDueEngagement, daysFromToday(-3))
	inWindow, inWindowEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "In Window", "", "active")
	setDueDate(t, db, inWindowEngagement, daysFromToday(20))
	later, laterEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Later", "", "active")
	setDueDate(t, db, laterEngagement, daysFromToday(22))
	undated, _ := testdb.SeedEngagementInStatus(t, db, practiceID, "Undated", "", "active")
	postpartum, postpartumEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Postpartum", "", "active")
	setPregnancyEnded(t, db, postpartumEngagement, "live_birth", daysFromToday(-10))
	request := testdb.SeedNamedClient(t, db, practiceID, "Request Only", "")
	seedPendingRequest(t, db, practiceID, request, staffID, "birth")
	noWork := testdb.SeedNamedClient(t, db, practiceID, "No Work", "")
	ended, _ := testdb.SeedEngagementInStatus(t, db, practiceID, "Ended Care", "", "completed")

	srv, session := newServer(t, db, ownerUID)
	defer srv.Close()

	ids, groups := careGroups(t, srv.URL, session, practiceID, "")
	if want := []string{pastDue, inWindow, later, undated, postpartum, request}; !slices.Equal(ids, want) {
		t.Fatalf("current = %v, want %v", ids, want)
	}
	if want := []string{onCall, onCall, dueLater, ongoing, ongoing, notYet}; !slices.Equal(groups, want) {
		t.Fatalf("current groups = %v, want %v", groups, want)
	}

	ids, groups = careGroups(t, srv.URL, session, practiceID, "?all=true")
	if want := []string{pastDue, inWindow, later, undated, postpartum, request, noWork, ended}; !slices.Equal(ids, want) {
		t.Fatalf("everyone = %v, want %v", ids, want)
	}
	if want := []string{onCall, onCall, dueLater, ongoing, ongoing, notYet, notYet, past}; !slices.Equal(groups, want) {
		t.Fatalf("everyone groups = %v, want %v", groups, want)
	}

	ids, groups = careGroups(t, srv.URL, session, practiceID, "?care=past")
	if !slices.Equal(ids, []string{ended}) || !slices.Equal(groups, []string{past}) {
		t.Fatalf("past = %v %v, want only the ended care", ids, groups)
	}
}

func TestListHandler_RefusesACareItDoesNotKnow(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "staff-care-refused", []string{ownerRole}, "employee")
	srv, session := newServer(t, db, "staff-care-refused")
	defer srv.Close()

	response := authedGet(t, session, srv.URL+"/api/practices/"+practiceID+"/clients?care=yesterday")
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400", response.StatusCode)
	}
}

func TestListHandler_NamesWhatNeedsSomeoneOnACardAndFiltersByIt(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Needs You Practice")
	const ownerUID = "staff-needs-you-owner"
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, ownerUID, []string{ownerRole}, "employee")

	covered := func(name string) (clientID, engagementID string) {
		clientID, engagementID = testdb.SeedEngagementInStatus(t, db, practiceID, name, "", "active")
		testdb.SeedGrantedAttachment(t, db, engagementID, ownerID)
		return clientID, engagementID
	}
	fine, _ := covered("Fine")
	noDoula, _ := testdb.SeedEngagementInStatus(t, db, practiceID, "No Doula", "", "active")
	reply, replyEngagement := covered("Reply")
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO messages (engagement_id, sender_type, sender_id, body) VALUES ($1, 'client', $2, 'Hello')`,
		replyEngagement, reply); err != nil {
		t.Fatalf("seed message: %v", err)
	}
	answered, answeredEngagement := covered("Answered")
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO messages (engagement_id, sender_type, sender_id, body, created_at) VALUES ($1, 'client', $2, 'Hello', now() - interval '1 hour'), ($1, 'staff', $3, 'Hi', now())`,
		answeredEngagement, answered, ownerID); err != nil {
		t.Fatalf("seed messages: %v", err)
	}
	gap, gapEngagement := covered("Gap")
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_coverage_gaps (engagement_id, staff_id, starts_at, ends_at, created_by)
		 VALUES ($1, $2, now() + interval '1 day', now() + interval '2 days', $2)`,
		gapEngagement, ownerID); err != nil {
		t.Fatalf("seed gap: %v", err)
	}
	stretched := func(name, startsIn, endsIn string) string {
		clientID, engagementID := covered(name)
		if _, err := db.Admin.ExecContext(t.Context(),
			`WITH p AS (SELECT id, timezone AS tz, (now() AT TIME ZONE timezone)::date AS today FROM practices WHERE id = $1),
			      s AS (INSERT INTO on_call_stretches (practice_id, attachment_id, first_day, last_day)
			            SELECT p.id, ea.id, p.today + n, p.today + n
			              FROM p, engagement_attachments ea, unnest(ARRAY[2, 4]) n WHERE ea.engagement_id = $2)
			 INSERT INTO engagement_coverage_gaps (engagement_id, staff_id, starts_at, ends_at, created_by)
			 SELECT $2, $3, (p.today + $4::interval) AT TIME ZONE p.tz, (p.today + $5::interval) AT TIME ZONE p.tz, $3 FROM p`,
			practiceID, engagementID, ownerID, startsIn, endsIn); err != nil {
			t.Fatalf("seed stretches and gap: %v", err)
		}
		return clientID
	}
	offDay := stretched("Off Day", "3 days 8 hours", "4 days 8 hours")
	ownDay := stretched("Own Day", "4 days 8 hours", "5 days 8 hours")
	ownNight := stretched("Own Night", "3 days 2 hours", "3 days 4 hours")
	unsigned, unsignedEngagement := covered("Unsigned")
	seedClientContract(t, db, unsignedEngagement, "sent")
	signed, signedEngagement := covered("Signed")
	seedClientContract(t, db, signedEngagement, contractSigned)
	overdue, overdueEngagement := covered("Overdue")
	seedLateInvoice(t, db, practiceID, overdueEngagement)
	request := testdb.SeedNamedClient(t, db, practiceID, "Request", "")
	seedPendingRequest(t, db, practiceID, request, ownerID, "birth")
	visit, visitEngagement := covered("Visit")
	soon := time.Now().UTC().Add(48 * time.Hour).Truncate(time.Second)
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO visits (engagement_id, staff_id, scheduled_at) VALUES ($1, $2, $3), ($1, $2, $4), ($1, $2, $5)`,
		visitEngagement, ownerID, soon.Add(72*time.Hour), soon, time.Now().UTC().Add(-48*time.Hour)); err != nil {
		t.Fatalf("seed visits: %v", err)
	}

	srv, session := newServer(t, db, ownerUID)
	defer srv.Close()

	byID := map[string]string{}
	var visitAt *time.Time
	for _, item := range readClients(t, srv.URL, session, practiceID, "").Items {
		byID[item.ClientID] = string(item.Attention)
		if item.ClientID == visit {
			visitAt = item.NextVisitAt
		}
	}
	want := map[string]string{
		fine: "", noDoula: "no-doula", reply: "reply", answered: "", gap: gapped, offDay: "", ownDay: gapped, ownNight: gapped,
		unsigned: "unsigned", signed: "", overdue: "overdue", request: "request", visit: "",
	}
	for id, attention := range want {
		if got, ok := byID[id]; !ok || got != attention {
			t.Errorf("attention of %s = %q (listed %v), want %q", id, got, ok, attention)
		}
	}
	if visitAt == nil || !visitAt.Equal(soon) {
		t.Fatalf("next visit = %v, want %v, the soonest still to come", visitAt, soon)
	}

	wantExactly(t, "needs you", listWith(t, srv.URL, session, practiceID, "?needs=true"), noDoula, reply, gap, ownDay, ownNight, unsigned, overdue, request)
	wantExactly(t, "needs you, mine", listWith(t, srv.URL, session, practiceID, "?needs=true&mine=true"), reply, gap, ownDay, ownNight, unsigned, overdue, request)
	if got := readClients(t, srv.URL, session, practiceID, "?needs=true"); got.ClientCount == nil || *got.ClientCount != 8 {
		t.Fatalf("count = %v, want 8", got.ClientCount)
	}
}

func TestListHandler_NeedsYouHoldsNoMoneyForAContractorAndOnlyHerOwnEngagements(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Needs Contractor Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "staff-needs-contractor-owner", []string{ownerRole}, "employee")
	contractorID := testdb.SeedContractorAtPractice(t, db, practiceID, "staff-needs-contractor")

	overdue, overdueEngagement := testdb.SeedEngagementInStatus(t, db, practiceID, "Overdue", "", "active")
	testdb.SeedGrantedAttachment(t, db, overdueEngagement, contractorID)
	seedLateInvoice(t, db, practiceID, overdueEngagement)

	// Hers on one Engagement; a Message waits on another she cannot open.
	mixed, hers := testdb.SeedEngagementInStatus(t, db, practiceID, "Mixed", "", "active")
	testdb.SeedGrantedAttachment(t, db, hers, contractorID)
	other := seedEngagementForClient(t, db, mixed, practiceID, "active", "postpartum")
	testdb.SeedGrantedAttachment(t, db, other, ownerID)
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO messages (engagement_id, sender_type, sender_id, body) VALUES ($1, 'client', $2, 'Hello')`,
		other, mixed); err != nil {
		t.Fatalf("seed message: %v", err)
	}

	srv, session := newServer(t, db, "staff-needs-contractor")
	defer srv.Close()

	for _, item := range readClients(t, srv.URL, session, practiceID, "").Items {
		if item.Attention != "" {
			t.Errorf("%s attention = %q, want none: money and another Engagement's Message are not hers", item.ClientID, item.Attention)
		}
	}
	wantExactly(t, "needs you", listWith(t, srv.URL, session, practiceID, "?needs=true"))
	_ = overdue
}

// TestListHandler_AMessageToAnswerCountsOnlyForItsOwnStaff is #4590: the
// Clients list says "reply", and lists a Client under Needs you for it, by
// the Overview's rule. An employed Doula still sees the Client.
func TestListHandler_AMessageToAnswerCountsOnlyForItsOwnStaff(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Needs Reply Practice")
	testdb.SeedStaffAtPractice(t, db, practiceID, "staff-reply-owner", []string{ownerRole}, "employee")
	testdb.SeedStaffAtPractice(t, db, practiceID, "staff-reply-admin", []string{adminRole}, "contractor")
	onID := testdb.SeedStaffAtPractice(t, db, practiceID, "staff-reply-on", []string{doulaRole}, "employee")
	testdb.SeedStaffAtPractice(t, db, practiceID, "staff-reply-off", []string{doulaRole}, "employee")
	clientID, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Reply", "", "active")
	testdb.SeedGrantedAttachment(t, db, engagementID, onID)
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO messages (engagement_id, sender_type, sender_id, body) VALUES ($1, 'client', $2, 'Hello')`,
		engagementID, clientID); err != nil {
		t.Fatalf("seed message: %v", err)
	}

	for uid, isTheirs := range map[string]bool{
		"staff-reply-owner": true, "staff-reply-admin": true, "staff-reply-on": true, "staff-reply-off": false,
	} {
		t.Run(uid, func(t *testing.T) {
			srv, session := newServer(t, db, uid)
			defer srv.Close()
			wantAttention, wantListed := "", []string{}
			if isTheirs {
				wantAttention, wantListed = "reply", []string{clientID}
			}
			items := readClients(t, srv.URL, session, practiceID, "").Items
			if len(items) != 1 || string(items[0].Attention) != wantAttention {
				t.Errorf("list = %+v, want the one Client with attention %q", items, wantAttention)
			}
			wantExactly(t, "needs you", listWith(t, srv.URL, session, practiceID, "?needs=true"), wantListed...)
		})
	}
}

func seedLateInvoice(t *testing.T, db *testdb.DB, practiceID, engagementID string) {
	t.Helper()
	invoice := seedClientInvoice(t, db, practiceID, seedClientContract(t, db, engagementID, contractSigned), "open", 5000)
	if _, err := db.Admin.ExecContext(t.Context(), `UPDATE invoices SET due_at = now() - interval '5 days' WHERE id = $1`, invoice); err != nil {
		t.Fatalf("make invoice late: %v", err)
	}
}
