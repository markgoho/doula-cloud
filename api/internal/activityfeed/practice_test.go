package activityfeed_test

import (
	"encoding/json/v2"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/activityfeed"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/testdb"
)

// TestPracticeHandler_SpansEverySubjectKindNewestFirst proves AC1: the
// practice-scoped feed reads across every subject kind (not just one, the
// way client.DetailHandler's own mergedHistory reads one), newest first.
func TestPracticeHandler_SpansEverySubjectKindNewestFirst(t *testing.T) {
	db := testdb.New(t)
	const identityUID = "owner-feed-spans-kinds"
	practiceID := testdb.SeedPractice(t, db, "Feed Spans Kinds Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, identityUID, []string{ownerRole}, employeeType)
	clientID, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Feed Client", "feed-spans-kinds@example.com", "active")

	testdb.SeedActivity(t, db, practiceID, activity.SubjectClient, clientID, "created", activity.StaffActor(ownerID))
	testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, engagementID, string(activity.ActionEngagementCreated), activity.StaffActor(ownerID))
	testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, engagementID, string(activity.ActionVisitLogged), activity.StaffActor(ownerID))

	got := readFeed(t, db, identityUID, practiceID)
	if len(got.Items) != 3 {
		t.Fatalf("Items = %d, want 3 (one per subject kind written)", len(got.Items))
	}
	// Newest first: the last seeded row (visit_logged) leads.
	if got.Items[0].Action != string(activity.ActionVisitLogged) {
		t.Fatalf("Items[0].Action = %q, want %q (newest first)", got.Items[0].Action, activity.ActionVisitLogged)
	}
	if got.Items[0].SubjectKind != activity.SubjectEngagement || got.Items[0].SubjectID != engagementID {
		t.Fatalf("Items[0] subject = %s/%s, want %s/%s", got.Items[0].SubjectKind, got.Items[0].SubjectID, activity.SubjectEngagement, engagementID)
	}
	if got.Items[2].SubjectKind != activity.SubjectClient {
		t.Fatalf("Items[2].SubjectKind = %q, want %q (oldest last)", got.Items[2].SubjectKind, activity.SubjectClient)
	}
	if got.Items[0].ActorName != "" && got.Items[0].ActorKind != "staff" {
		t.Fatalf("ActorKind = %q, want staff", got.Items[0].ActorKind)
	}
}

// TestPracticeHandler_ResolvesActorNameForEveryActorKind proves the feed
// never leaves a reader to resolve a bare actor id herself, for all three
// of ADR-0022's actor kinds -- not only the Staff-actor case the other
// tests above already exercise.
func TestPracticeHandler_ResolvesActorNameForEveryActorKind(t *testing.T) {
	db := testdb.New(t)
	const identityUID = "owner-feed-actor-names"
	practiceID := testdb.SeedPractice(t, db, "Feed Actor Names Practice")
	testdb.SeedStaffAtPractice(t, db, practiceID, identityUID, []string{ownerRole}, employeeType)
	clientID, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Amara", "feed-actor-names@example.com", "active")
	// #2111: this feed sets every Client at the Practice side by side, so a
	// Client actor reads her full name in Who, the same words the row's
	// own subject name reads (#2095), and two Amaras who both sign read
	// apart.
	if _, err := db.Admin.ExecContext(t.Context(),
		`UPDATE clients SET family_name = 'Brooks' WHERE id = $1`, clientID,
	); err != nil {
		t.Fatalf("seed family_name: %v", err)
	}

	testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, engagementID, string(activity.ActionContractSigned), activity.ClientActor(clientID))
	testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, engagementID, string(activity.ActionOfferSent), activity.SystemActor())

	got := readFeed(t, db, identityUID, practiceID)
	if len(got.Items) != 2 {
		t.Fatalf("Items = %+v, want 2", got.Items)
	}
	byAction := map[string]activityfeed.Entry{}
	for _, entry := range got.Items {
		byAction[entry.Action] = entry
	}
	if got := byAction[string(activity.ActionContractSigned)]; got.ActorKind != "client" || got.ActorName != "Amara Brooks" {
		t.Fatalf("client actor = %+v, want kind=client name=Amara Brooks", got)
	}
	if got := byAction[string(activity.ActionOfferSent)]; got.ActorKind != "system" || got.ActorName != activity.SystemActorName {
		t.Fatalf("system actor = %+v, want kind=system name=%q", got, activity.SystemActorName)
	}
}

// TestPracticeHandler_BatchOverflowStillPaginatesCorrectly forces
// practiceBatchSize's own "+1 sentinel" (fetchPage's doc comment) rather
// than only practicePageSize's: enough rows that a single raw batch query
// cannot hold them all, so hasMore must come from the sentinel row rather
// than from anything examined in-loop.
func TestPracticeHandler_BatchOverflowStillPaginatesCorrectly(t *testing.T) {
	db := testdb.New(t)
	const identityUID = "owner-feed-batch-overflow"
	practiceID := testdb.SeedPractice(t, db, "Feed Batch Overflow Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, identityUID, []string{ownerRole}, employeeType)
	_, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Client", "feed-batch-overflow@example.com", "active")

	const total = 125 // > practiceBatchSize (120), to force the sentinel row
	for range total {
		testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, engagementID, string(activity.ActionVisitLogged), activity.StaffActor(ownerID))
	}

	srv, session := newServer(t, db, identityUID)
	defer srv.Close()

	seen := 0
	cursor := ""
	for page := range 10 {
		url := srv.URL + "/api/practices/" + practiceID + "/activity"
		if cursor != "" {
			url += "?cursor=" + cursor
		}
		resp := authedGet(t, session, url)
		var got activityfeed.ListResponse
		if err := json.UnmarshalRead(resp.Body, &got); err != nil {
			t.Fatalf("decode page %d: %v", page, err)
		}
		_ = resp.Body.Close()
		seen += len(got.Items)
		if !got.HasMore {
			if seen != total {
				t.Fatalf("terminal page reached after %d items, want %d", seen, total)
			}
			return
		}
		if got.NextCursor == nil {
			t.Fatalf("page %d: hasMore=true but NextCursor is nil", page)
		}
		cursor = *got.NextCursor
	}
	t.Fatalf("did not reach a terminal page within 10 requests; saw %d of %d items", seen, total)
}

func TestPracticeHandler_InvalidCursorRejected(t *testing.T) {
	db := testdb.New(t)
	const identityUID = "owner-feed-bad-cursor"
	practiceID := testdb.SeedPractice(t, db, "Feed Bad Cursor Practice")
	testdb.SeedStaffAtPractice(t, db, practiceID, identityUID, []string{ownerRole}, employeeType)

	srv, session := newServer(t, db, identityUID)
	defer srv.Close()

	resp := authedGet(t, session, srv.URL+"/api/practices/"+practiceID+"/activity?cursor=not!valid!base64!")
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", resp.StatusCode, http.StatusBadRequest)
	}
}

// TestPracticeHandler_EmptyPracticeHasNoActivity proves the zero-data
// case renders an empty page rather than an error -- the hub's own
// "nothing has happened yet" state.
func TestPracticeHandler_EmptyPracticeHasNoActivity(t *testing.T) {
	db := testdb.New(t)
	const identityUID = "owner-feed-empty"
	practiceID := testdb.SeedPractice(t, db, "Feed Empty Practice")
	testdb.SeedStaffAtPractice(t, db, practiceID, identityUID, []string{ownerRole}, employeeType)

	got := readFeed(t, db, identityUID, practiceID)
	if len(got.Items) != 0 || got.HasMore || got.NextCursor != nil {
		t.Fatalf("got %+v, want an empty, terminal page", got)
	}
}

// TestPracticeHandler_UnregisteredSubjectKindNeverAppears proves the
// other half of AC2 outside a page boundary: a subject kind #485's
// registry has no Rule for is refused by the gate itself, not by any filter this
// package adds -- the row simply never survives fetchPage's loop.
func TestPracticeHandler_UnregisteredSubjectKindNeverAppears(t *testing.T) {
	db := testdb.New(t)
	const identityUID = "owner-feed-unregistered-kind"
	practiceID := testdb.SeedPractice(t, db, "Feed Unregistered Kind Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, identityUID, []string{ownerRole}, employeeType)
	_, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Feed Client", "feed-unregistered-kind@example.com", "active")

	seedUnregistered(t, db, practiceID, ownerID)
	testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, engagementID, string(activity.ActionEngagementCreated), activity.StaffActor(ownerID))

	got := readFeed(t, db, identityUID, practiceID)
	if len(got.Items) != 1 || got.Items[0].SubjectKind != activity.SubjectEngagement {
		t.Fatalf("Items = %+v, want exactly one engagement row (unregistered_kind has no Rule)", got.Items)
	}
}

// TestPracticeHandler_PracticeScopedRowVisibleToOwnerAndAdminOnly proves
// #1255's AC1 and AC4 against both of the ticket's own examples -- the
// MFA-required switch and a whole-Practice export -- seeded from two
// different write sites (staffauth, export) rather than one convenient
// case, so AC1's "a Practice-scoped event ... appears in the
// practice-wide activity feed" is proven for both, not just one. Table-
// driven over the three roles, the same shape export_test.go's own
// TestHandler_RefusesEveryRoleButOwner uses. An Owner and an Admin see
// both rows and carry no SubjectName -- their subject is the Practice
// the reader is already inside, never a record to name -- and a Doula
// sees neither, the same population as a Membership row.
func TestPracticeHandler_PracticeScopedRowVisibleToOwnerAndAdminOnly(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Feed Practice Scoped Practice")
	const ownerUID = "owner-feed-practice-scoped"
	const adminUID = "admin-feed-practice-scoped"
	const doulaUID = "doula-feed-practice-scoped"
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, ownerUID, []string{ownerRole}, employeeType)
	testdb.SeedStaffAtPractice(t, db, practiceID, adminUID, []string{adminRole}, employeeType)
	testdb.SeedStaffAtPractice(t, db, practiceID, doulaUID, []string{doulaRole}, employeeType)

	testdb.SeedActivity(t, db, practiceID, activity.SubjectPractice, practiceID, "mfa_required_enabled", activity.StaffActor(ownerID))
	testdb.SeedActivity(t, db, practiceID, activity.SubjectPractice, practiceID, "practice_data_exported", activity.StaffActor(ownerID))

	cases := []struct {
		name        string
		uid         string
		wantActions map[string]bool
	}{
		{"owner sees both", ownerUID, map[string]bool{"mfa_required_enabled": true, "practice_data_exported": true}},
		{"admin sees both", adminUID, map[string]bool{"mfa_required_enabled": true, "practice_data_exported": true}},
		{"doula sees none", doulaUID, map[string]bool{}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			srv, session := newServer(t, db, tc.uid)
			defer srv.Close()
			resp := authedGet(t, session, srv.URL+"/api/practices/"+practiceID+"/activity")
			defer resp.Body.Close()
			var got activityfeed.ListResponse
			if err := json.UnmarshalRead(resp.Body, &got); err != nil {
				t.Fatalf("decode: %v", err)
			}
			if len(got.Items) != len(tc.wantActions) {
				t.Fatalf("Items = %+v, want %d row(s): %v", got.Items, len(tc.wantActions), tc.wantActions)
			}
			for _, item := range got.Items {
				if !tc.wantActions[item.Action] {
					t.Errorf("unexpected Action %q in Items %+v", item.Action, got.Items)
				}
				if item.SubjectName != "" {
					t.Errorf("Items SubjectName = %q, want empty -- subject_id is the reader's own practice", item.SubjectName)
				}
			}
		})
	}
}

// TestPracticeHandler_MoneyTierAppliedPerRow proves ADR-0008's money tier
// (as amended by #282) is enforced row by row in the cross-subject feed
// (via activitygate.CanSeeAction): a
// contractor Doula sees an ordinary Engagement event but never an
// Invoice one. An employed Doula no longer excludes money rows at all
// under #282, so the contractor -- not the employee -- is the population
// that still proves this row-level enforcement.
func TestPracticeHandler_MoneyTierAppliedPerRow(t *testing.T) {
	db := testdb.New(t)
	const contractorUID = "contractor-feed-money-tier"
	practiceID := testdb.SeedPractice(t, db, "Feed Money Tier Practice")
	contractorID := testdb.SeedContractorAtPractice(t, db, practiceID, contractorUID)
	_, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Feed Client", "feed-money-tier@example.com", "active")
	testdb.SeedGrantedAttachment(t, db, engagementID, contractorID)

	testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, engagementID, string(activity.ActionVisitLogged), activity.StaffActor(contractorID))
	for _, action := range []activity.EngagementAction{
		activity.ActionInvoiceRaised, activity.ActionSuperbillVoided, activity.ActionPaymentRefunded,
		activity.ActionInvoiceVoided, activity.ActionInvoiceWrittenOff, activity.ActionInvoiceMedicaidOverride,
		activity.ActionContractorFeePaid, activity.ActionContractorFeePaymentReversed,
		activity.ActionContractPriced, activity.ActionContractAmountOverridden, activity.ActionContractAmountRepriced,
	} {
		testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, engagementID, string(action), activity.StaffActor(contractorID))
	}
	testdb.SeedActivity(t, db, practiceID, activity.SubjectPractice, practiceID, string(activity.ActionPracticeRateChanged), activity.StaffActor(contractorID))

	got := readFeed(t, db, contractorUID, practiceID)
	if len(got.Items) != 1 || got.Items[0].Action != string(activity.ActionVisitLogged) {
		t.Fatalf("Items = %+v, want exactly the non-money visit_logged row", got.Items)
	}
}

// TestPracticeHandler_ContractorPageBoundaryNeverLeaksForbiddenRows is
// AC2's own proof: "a test proves a subject kind a reader may not see
// never appears, including on a page boundary." A contractor attached to
// one Engagement only pages through a feed mixing her own allowed rows
// with another Engagement's forbidden ones and an unregistered subject
// kind's rows -- interleaved so the raw batch's own page cut (30 allowed
// items collected) does not necessarily land on an allowed row. Every
// row is given a distinct synthetic action so the union of both pages can
// be checked for an exact set match: no forbidden row, no duplicate, no
// skipped allowed row.
func TestPracticeHandler_ContractorPageBoundaryNeverLeaksForbiddenRows(t *testing.T) {
	db := testdb.New(t)
	const contractorUID = "contractor-feed-page-boundary"
	practiceID := testdb.SeedPractice(t, db, "Feed Page Boundary Practice")
	contractorID := testdb.SeedContractorAtPractice(t, db, practiceID, contractorUID)
	_, allowedEngagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Allowed Client", "feed-boundary-allowed@example.com", "active")
	_, forbiddenEngagementID := testdb.SeedEngagementInStatus(t, db, practiceID, "Forbidden Client", "feed-boundary-forbidden@example.com", "active")
	testdb.SeedGrantedAttachment(t, db, allowedEngagementID, contractorID)

	// Interleaved, oldest to newest: two allowed rows, then one not-allowed
	// row (alternating forbidden-Engagement and unregistered-kind),
	// repeated, with a further run of not-allowed rows at the very end.
	// The feed itself reads newest-first, so this same sequence comes back
	// reversed -- which puts several not-allowed rows at the very head of
	// page 1 (many raw rows examined before the first is collected) and
	// lands the exact 30-allowed-item cut mid-run rather than cleanly on
	// an allowed row, the case #486 AC2 actually asks a test to prove:
	// "including on a page boundary." Seeding every not-allowed row at one
	// end (as an earlier version of this test did) never exercises either.
	const allowedTotal = 35 // activityPageSize (30) + 5, to force a second page
	allowedSeeded, notAllowedSeeded := 0, 0
	seedNotAllowed := func() {
		if notAllowedSeeded%2 == 0 {
			testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, forbiddenEngagementID, string(activity.ActionVisitLogged), activity.StaffActor(contractorID))
		} else {
			seedUnregistered(t, db, practiceID, contractorID)
		}
		notAllowedSeeded++
	}
	for allowedSeeded < allowedTotal {
		for range 2 {
			if allowedSeeded == allowedTotal {
				break
			}
			testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, allowedEngagementID, string(activity.ActionVisitLogged), activity.StaffActor(contractorID))
			allowedSeeded++
		}
		seedNotAllowed()
	}
	for range 5 {
		seedNotAllowed()
	}

	srv, session := newServer(t, db, contractorUID)
	defer srv.Close()

	firstResp := authedGet(t, session, srv.URL+"/api/practices/"+practiceID+"/activity")
	defer firstResp.Body.Close()
	var first activityfeed.PracticeListResponse
	if err := json.UnmarshalRead(firstResp.Body, &first); err != nil {
		t.Fatalf("decode first page: %v", err)
	}
	if len(first.Items) != 30 || !first.HasMore || first.NextCursor == nil {
		t.Fatalf("first page = %d items, hasMore=%v, cursor=%v; want 30/true/non-nil",
			len(first.Items), first.HasMore, first.NextCursor)
	}

	pagecursortest.RequireTimeAndID(t, first.NextCursor, time.Time{}, "")
	secondResp := authedGet(t, session, srv.URL+"/api/practices/"+practiceID+"/activity?cursor="+*first.NextCursor)
	defer secondResp.Body.Close()
	var second activityfeed.PracticeListResponse
	if err := json.UnmarshalRead(secondResp.Body, &second); err != nil {
		t.Fatalf("decode second page: %v", err)
	}
	if second.HasMore || second.NextCursor != nil {
		t.Fatalf("second page hasMore=%v, cursor=%v; want false/nil", second.HasMore, second.NextCursor)
	}

	got := map[string]bool{}
	for _, entry := range append(first.Items, second.Items...) {
		if entry.SubjectID != allowedEngagementID {
			t.Fatalf("forbidden row leaked: %+v", entry)
		}
		if got[entry.ID] {
			t.Fatalf("duplicate row across pages: %+v", entry)
		}
		got[entry.ID] = true
	}
	if len(got) != allowedTotal {
		t.Fatalf("union of both pages has %d allowed rows, want %d: %v", len(got), allowedTotal, got)
	}
}

// TestPracticeHandler_ReadsPastABatchTheReaderMayNotSee is a contractor whose
// one entry is older than a whole batch of other people's: the first page
// holds it, rather than nothing and a cursor.
func TestPracticeHandler_ReadsPastABatchTheReaderMayNotSee(t *testing.T) {
	db := testdb.New(t)
	const contractorUID = "contractor-feed-refused-batch"
	practiceID := testdb.SeedPractice(t, db, "Feed Refused Batch Practice")
	contractorID := testdb.SeedContractorAtPractice(t, db, practiceID, contractorUID)
	_, hers := testdb.SeedEngagementInStatus(t, db, practiceID, "Hers", "feed-refused-hers@example.com", "active")
	_, others := testdb.SeedEngagementInStatus(t, db, practiceID, "Others", "feed-refused-others@example.com", "active")
	testdb.SeedGrantedAttachment(t, db, hers, contractorID)

	testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, hers, string(activity.ActionVisitLogged), activity.StaffActor(contractorID))
	for range 125 { // > practiceBatchSize (120)
		testdb.SeedActivity(t, db, practiceID, activity.SubjectEngagement, others, string(activity.ActionVisitLogged), activity.StaffActor(contractorID))
	}

	got := readFeed(t, db, contractorUID, practiceID)
	if len(got.Items) != 1 || got.Items[0].SubjectID != hers {
		t.Fatalf("items = %+v, want the one entry on her Engagement", got.Items)
	}
	if got.HasMore || got.NextCursor != nil {
		t.Fatalf("hasMore = %v, cursor = %v, want the end of the feed", got.HasMore, got.NextCursor)
	}
}

// seedUnregistered writes a row of a subject kind no Rule names, which
// testdb.SeedActivity refuses as the write side does.
func seedUnregistered(t *testing.T, db *testdb.DB, practiceID, staffID string) {
	t.Helper()
	if _, err := db.Admin.ExecContext(t.Context(),
		`INSERT INTO activity (practice_id, subject_kind, subject_id, action, diff, actor_kind, actor_staff_id)
		 VALUES ($1, 'unregistered_kind', $1, 'updated', '{}'::jsonb, 'staff', $2)`, practiceID, staffID); err != nil {
		t.Fatalf("seed unregistered row: %v", err)
	}
}

// TestPracticeHandler_QuestionChangesOpenTheirSettingsPanel is #4385: each
// change to a list of questions is listed for an Owner and an Admin, opens
// that list's Settings panel and says nothing of what was in it.
func TestPracticeHandler_QuestionChangesOpenTheirSettingsPanel(t *testing.T) {
	db := testdb.New(t)
	practiceID := testdb.SeedPractice(t, db, "Feed Questions Practice")
	ownerID := testdb.SeedStaffAtPractice(t, db, practiceID, "owner-feed-questions", []string{ownerRole}, employeeType)
	testdb.SeedStaffAtPractice(t, db, practiceID, "admin-feed-questions", []string{"admin"}, employeeType)
	testdb.SeedStaffAtPractice(t, db, practiceID, "doula-feed-questions", []string{"doula"}, employeeType)

	changes := []struct{ subject, action, section string }{
		{activity.SubjectPlanTemplate, string(activity.ActionCarePlanQuestionsChanged), activity.SectionCarePlanQuestions},
		{activity.SubjectPlanTemplate, string(activity.ActionBirthPlanQuestionsChanged), activity.SectionBirthPlanQuestions},
		{activity.SubjectClientFieldTemplate, string(activity.ActionPracticeQuestionsChanged), activity.SectionPracticeQuestions},
	}
	for _, c := range changes {
		testdb.SeedActivity(t, db, practiceID, c.subject, practiceID, c.action, activity.StaffActor(ownerID))
	}

	for _, uid := range []string{"owner-feed-questions", "admin-feed-questions"} {
		got := readPage(t, db, uid, "/api/practices/"+practiceID+"/activity")
		if len(got.Items) != len(changes) {
			t.Fatalf("%s reads %d entries, want %d", uid, len(got.Items), len(changes))
		}
		for i, c := range changes {
			item := got.Items[len(changes)-1-i]
			if item.Action != c.action || item.ActorName == "" || item.Facts != nil ||
				item.Opens == nil || item.Opens.Section != c.section {
				t.Errorf("%s: entry = %+v, want %s opening %s with no facts", uid, item, c.action, c.section)
			}
		}
	}
	if got := readFeed(t, db, "doula-feed-questions", practiceID); len(got.Items) != 0 {
		t.Errorf("a Doula reads %+v, want none", got.Items)
	}
}
