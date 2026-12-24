package main

import (
	"encoding/json/v2"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/activityopen"
	"doula-cloud/api/internal/activitypage"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/engagement"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/testdb"
)

// Each read an Activity entry opens is the route actually mounted, with
// the roles it is mounted with (#3623): activityopen asks those roles, so
// a mount that changes its roles fails here until the two agree.
func TestTargetRoutes_MatchTheMounts(t *testing.T) {
	_, registry, _ := routes(testDeps())
	for _, want := range activityopen.Routes() {
		i := slices.IndexFunc(registry, func(r staffauth.GatedRoute) bool {
			return r.Method == http.MethodGet && r.Pattern == want.Pattern
		})
		if i < 0 {
			t.Errorf("%s is not a mounted GET", want.Pattern)
			continue
		}
		if !slices.Equal(registry[i].Roles, want.Roles) {
			t.Errorf("%s is mounted for %v, activityopen asks %v", want.Pattern, registry[i].Roles, want.Roles)
		}
	}
}

const (
	sealedMemberID = "ZZ99999Z"
	sealedReason   = "sentinel reason text"
)

type walkBook struct {
	practiceID, engagementID, clientID, requestID, memberID string
	ids                                                     map[string]string
}

// TestActivityOpens_EveryActionOpensAReadThatAnswers writes one entry of
// every action the catalog decides, reads the Practice's Activity as four
// readers, and follows every entry that opens something to the read its
// page makes: each answers 200 (#3623). For the Owner, every action that
// opens something does.
func TestActivityOpens_EveryActionOpensAReadThatAnswers(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-walks-activity"
	practiceID, ownerID := testdb.SeedStaffAtNewPractice(t, db, ownerUID, []string{roleOwner}, "employee")
	b := seedWalkBook(t, db, practiceID)
	testdb.SeedStaffAtPractice(t, db, practiceID, "admin-walks-activity", []string{"admin"}, "employee")
	testdb.SeedStaffAtPractice(t, db, practiceID, "doula-walks-activity", []string{roleDoula}, "employee")
	contractorID := testdb.SeedContractorAtPractice(t, db, practiceID, "contractor-walks-activity")
	testdb.SeedGrantedAttachment(t, db, b.engagementID, contractorID)

	for _, action := range activity.Actions() {
		subject, id := b.subjectOf(action)
		diff, _ := json.Marshal(b.ids)
		if subject != activity.SubjectEngagement {
			diff = nil
		}
		if slices.Contains(sealedActions, activity.EngagementAction(action)) {
			b.recordSealed(t, db, ownerID, activity.EngagementAction(action))
			continue
		}
		testdb.SeedActivityWithDiff(t, db, practiceID, subject, id, action, activity.StaffActor(ownerID), diff)
	}

	srv := walkServer(t, db, ownerUID)

	for _, uid := range []string{ownerUID, "admin-walks-activity", "doula-walks-activity", "contractor-walks-activity"} {
		session := reqtest.Session(authntest.SeedSessionWithSecondFactor(t, db.App, uid, true))
		entries := readWholeFeed(t, srv.URL, practiceID, session)
		opened := map[string]bool{}
		for _, entry := range entries {
			if entry.Opens == nil {
				continue
			}
			opened[entry.Action] = true
			url := srv.URL + fillRoute(t, entry.Opens, practiceID)
			resp := reqtest.Get(t, url, session)
			if resp.StatusCode != http.StatusOK {
				t.Errorf("%s: %s opens %s, which answers %d: %v", uid, entry.Action, url, resp.StatusCode, apierrtest.Decode(t, resp))
			}
			_ = resp.Body.Close()
		}
		if uid != ownerUID {
			continue
		}
		for _, action := range activity.Actions() {
			subject, _ := b.subjectOf(action)
			kind, _ := activity.KindOf(subject, action)
			if kind.Opens != activity.TargetNothing && !opened[action] {
				t.Errorf("Owner: %s opens nothing, want %s", action, kind.Opens)
			}
		}
	}
}

var sealedActions = append([]activity.EngagementAction{
	activity.ActionEligibilityOverride, activity.ActionEligibilityChecked,
	activity.ActionPayerRecorded, activity.ActionPayerChanged, activity.ActionPayerEnded,
}, testdb.SealedClaimActions...)

func (b walkBook) recordSealed(t *testing.T, db *testdb.DB, staffID string, action activity.EngagementAction) {
	t.Helper()
	diff := map[string]any{"memberId": sealedMemberID, "reason": sealedReason, "after": map[string]any{"kind": "tricare", "memberId": sealedMemberID}}
	for key, id := range b.ids {
		diff[key] = id
	}
	tx := db.BeginAs(t, testdb.Practice(b.practiceID))
	defer func() { _ = tx.Rollback() }()
	if err := engagement.RecordSealedFact(t.Context(), tx, b.practiceID, b.engagementID, activity.StaffActor(staffID), action, diff); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
}

// A sealed entry written before two merges still opens its Claim and says who
// pays, the feed's whole response holds nothing else of it, and after the
// Erasure of the record that is left it opens and says nothing (#3985).
func TestActivityOpens_SealedEntriesThroughMergesAndErasure(t *testing.T) {
	db := testdb.New(t)
	const ownerUID = "owner-merges-activity"
	practiceID, ownerID := testdb.SeedStaffAtNewPractice(t, db, ownerUID, []string{roleOwner}, "employee")
	b := walkBook{practiceID: practiceID}
	var records []string
	for i, email := range []string{"third@example.com", "second@example.com", "first@example.com"} {
		clientID, engagementID := testdb.SeedNamedEngagement(t, db, practiceID, "Merge Client", email)
		if _, err := db.Admin.ExecContext(t.Context(), `UPDATE clients SET created_at = make_date(2024 + $2, 1, 1) WHERE id = $1`, clientID, i); err != nil {
			t.Fatal(err)
		}
		records = append(records, clientID)
		b.engagementID = engagementID
	}
	survivorID, middleID, absorbedID := records[0], records[1], records[2]
	claimID := testdb.SeedClaim(t, db, practiceID, b.engagementID)
	b.ids = map[string]string{activity.DiffKeyClaimID: claimID}
	b.recordSealed(t, db, ownerID, activity.ActionPayerRecorded)
	b.recordSealed(t, db, ownerID, activity.ActionClaimSubmitted)

	srv := walkServer(t, db, ownerUID)
	session := reqtest.Session(authntest.SeedSessionWithSecondFactor(t, db.App, ownerUID, true))
	clientURL := srv.URL + "/api/practices/" + practiceID + "/clients/"
	contractorID := testdb.SeedContractorAtPractice(t, db, practiceID, "contractor-merges-activity")
	testdb.SeedGrantedAttachment(t, db, b.engagementID, contractorID)
	contractorSession := reqtest.Session(authntest.SeedSessionWithSecondFactor(t, db.App, "contractor-merges-activity", true))

	feed := func(session reqtest.Option) string {
		resp := reqtest.Get(t, srv.URL+"/api/practices/"+practiceID+"/activity", session)
		defer func() { _ = resp.Body.Close() }()
		body, err := io.ReadAll(resp.Body)
		if err != nil || resp.StatusCode != http.StatusOK {
			t.Fatalf("feed: %d, %v", resp.StatusCode, err)
		}
		return string(body)
	}
	wantClaim := func(when string) {
		t.Helper()
		for who, body := range map[string]string{"the Owner": feed(session), "a contractor Doula": feed(contractorSession)} {
			for _, want := range []string{claimID, "TRICARE"} {
				if !strings.Contains(body, want) {
					t.Errorf("%s, %s: the feed has no %q: %s", when, who, want, body)
				}
			}
		}
	}
	wantClaim("before the merges")
	for _, merge := range [][2]string{{absorbedID, middleID}, {middleID, survivorID}} {
		reqtest.ExpectStatus(t, http.MethodPost, clientURL+merge[0]+"/merge", http.StatusOK, session,
			reqtest.JSON(client.MergeRequest{GivenName: "Merge Client", OtherClientID: merge[1]}))
	}

	wantClaim("after two merges")
	before := feed(contractorSession) + feed(session)
	refuse := func(body string, leaks ...string) {
		t.Helper()
		for _, leak := range leaks {
			if strings.Contains(body, leak) {
				t.Errorf("the feed holds %q: %s", leak, body)
			}
		}
	}
	refuse(before, sealedMemberID, sealedReason, `"enc"`)

	reqtest.ExpectStatus(t, http.MethodPost, clientURL+survivorID+"/erasure", http.StatusOK, session)
	refuse(feed(session), sealedMemberID, sealedReason, `"enc"`, claimID, "TRICARE")
}

func walkServer(t *testing.T, db *testdb.DB, ownerUID string) *httptest.Server {
	t.Helper()
	deps := testDeps()
	deps.DB = db.App
	deps.AccountManager = &authntest.FakeAccountManager{}
	deps.Verifier = authntest.Verifier{UID: ownerUID, AuthTime: time.Now()} //nolint:forbidigo // #773: a test's recent sign-in, not a production request path
	mux, _, _ := routes(deps)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return srv
}

func seedWalkBook(t *testing.T, db *testdb.DB, practiceID string) walkBook {
	t.Helper()
	b := walkBook{practiceID: practiceID}
	b.clientID, b.engagementID = testdb.SeedNamedEngagement(t, db, practiceID, "Walk Client", "walk@example.com")
	b.memberID = testdb.SeedStaffAtPractice(t, db, practiceID, "member-walks-activity", []string{roleDoula}, "employee")
	testdb.Scalar[string](t, db.Admin,
		`INSERT INTO contract_templates (practice_id, prose) VALUES ($1, 'Walk') RETURNING id`, practiceID)
	for _, plan := range []string{string(activity.TargetCarePlan), string(activity.TargetBirthPlan)} {
		testdb.Scalar[string](t, db.Admin,
			`INSERT INTO plan_templates (practice_id, plan_type, fields) VALUES ($1, $2::plan_type, '[]'::jsonb) RETURNING id`, practiceID, plan)
	}
	contract := testdb.Scalar[string](t, db.Admin,
		`INSERT INTO contracts (engagement_id, status, prose, amount_cents) VALUES ($1, 'draft', 'Walk', 75000) RETURNING id`, b.engagementID)
	b.ids = map[string]string{
		activity.DiffKeyContractID: contract,
		activity.DiffKeyInvoiceID: testdb.Scalar[string](t, db.Admin,
			`INSERT INTO invoices (practice_id, contract_id, stripe_payment_intent_id, status, amount_cents, reference, due_at, billing_mode)
			 VALUES ($1, $2, gen_random_uuid()::text, 'open', 75000, 'INV-1', now(), 'stripe') RETURNING id`, practiceID, contract),
		activity.DiffKeyVisitID: testdb.Scalar[string](t, db.Admin,
			`INSERT INTO visits (engagement_id, staff_id) VALUES ($1, $2) RETURNING id`, b.engagementID, b.memberID),
		activity.DiffKeySuperbillID: testdb.Scalar[string](t, db.Admin,
			`INSERT INTO superbills (practice_id, engagement_id) VALUES ($1, $2) RETURNING id`, practiceID, b.engagementID),
		activity.DiffKeyClaimID: testdb.SeedClaim(t, db, practiceID, b.engagementID),
	}
	for _, plan := range []string{string(activity.TargetCarePlan), string(activity.TargetBirthPlan)} {
		testdb.Scalar[string](t, db.Admin,
			`INSERT INTO plan_instances (engagement_id, plan_type, fields, changed_at) VALUES ($1, $2::plan_type, '[]'::jsonb, now()) RETURNING id`, b.engagementID, plan)
	}
	b.requestID = testdb.Scalar[string](t, db.Admin,
		`INSERT INTO consultation_requests (practice_id, name, email, dedupe_digest, received_at) VALUES ($1, 'Ada', 'ada@example.com', repeat('a', 64), now()) RETURNING id`, practiceID)
	return b
}

// subjectOf is the subject the catalog writes action about, and this
// book's record of that kind.
func (b walkBook) subjectOf(action string) (kind, id string) {
	for kind, id := range map[string]string{
		activity.SubjectEngagement:          b.engagementID,
		activity.SubjectClient:              b.clientID,
		activity.SubjectConsultationRequest: b.requestID,
		activity.SubjectMembership:          b.memberID,
		activity.SubjectPractice:            b.practiceID,
		activity.SubjectPlanTemplate:        b.practiceID,
		activity.SubjectClientFieldTemplate: b.practiceID,
	} {
		if _, ok := activity.KindOf(kind, action); ok {
			return kind, id
		}
	}
	return "", ""
}

func readWholeFeed(t *testing.T, base, practiceID string, session reqtest.Option) []activityfeed.PracticeEntry {
	t.Helper()
	var all []activityfeed.PracticeEntry
	url := base + "/api/practices/" + practiceID + "/activity"
	for {
		page := reqtest.Expect[activityfeed.PracticeListResponse](t, http.MethodGet, url, http.StatusOK, session)
		all = append(all, page.Items...)
		if !page.HasMore {
			return all
		}
		url = base + "/api/practices/" + practiceID + "/activity?cursor=" + *page.NextCursor
	}
}

// fillRoute is the read o opens, with its ids in place.
func fillRoute(t *testing.T, o *activitypage.Opens, practiceID string) string {
	t.Helper()
	r, ok := activityopen.RouteOf(o.Kind, o.Section)
	if !ok {
		t.Fatalf("no route for %+v", o)
	}
	planType := string(o.Kind)
	if o.Kind == activity.TargetSettings {
		planType = o.Section
	}
	return strings.NewReplacer(
		"{practiceId}", practiceID, "{engagementId}", o.EngagementID, "{clientId}", o.ClientID,
		"{superbillId}", o.SuperbillID, "{claimId}", o.ClaimID, "{requestId}", o.RequestID,
		"{staffId}", o.StaffID, "{planType}", planType,
	).Replace(r.Pattern)
}
