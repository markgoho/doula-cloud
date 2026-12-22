package client_test

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func (c *cast) activityPage(t *testing.T, uid, clientID, cursor string) (int, client.RecordActivityPage, string) {
	t.Helper()
	srv, session := c.serve(t, uid)
	defer srv.Close()
	path := "/clients/" + clientID + "/activity"
	if cursor != "" {
		path += "?cursor=" + url.QueryEscape(cursor)
	}
	resp := authedGet(t, session, c.url(srv, path))
	defer resp.Body.Close()
	body := string(reqtest.ReadBody(t, resp))
	var page client.RecordActivityPage
	if resp.StatusCode == http.StatusOK {
		if err := json.Unmarshal([]byte(body), &page); err != nil {
			t.Fatalf("decode: %v", err)
		}
	}
	return resp.StatusCode, page, body
}

func (c *cast) editVia(t *testing.T, uid, clientID string, rec client.Record) {
	t.Helper()
	srv, session := c.serve(t, uid)
	defer srv.Close()
	resp := authedJSON(t, session, http.MethodPut, c.url(srv, "/clients/"+clientID), client.EditRequest{Record: rec, Override: true})
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)
}

func TestActivityHandler_SaysWhichFactsChangedAndNeverTheirValues(t *testing.T) {
	c := newCast(t)
	seedFieldTemplate(t, c.DB, c.PracticeID, `[{"id":"doc","label":"Doctor","type":"text","order":1,"archived":false},{"id":"clinic","label":"Clinic","type":"text","order":2,"archived":false}]`)
	srv, session := c.serve(t, c.OwnerUID)
	id := c.createVia(t, srv.URL, session, client.CreateRequest{GivenName: givenCamille, FamilyName: familyBoyd, Phone: phone0142, FieldValues: jsontext.Value(`{"doc":"Dr. Quillfeather","clinic":"Same"}`)})
	srv.Close()
	c.editVia(t, c.AdminUID, id, client.Record{GivenName: "Camilla", FamilyName: familyBoyd, Phone: phone0199, AddressLocality: cityRochester, FieldValues: jsontext.Value(`{"doc":"Dr. Wrenfield","clinic":"Same"}`)})

	status, page, body := c.activityPage(t, c.EmployeeUID, id, "")
	if status != http.StatusOK || len(page.Items) != 2 {
		t.Fatalf("status %d items %d, want the edit and the creation", status, len(page.Items))
	}
	for _, leaked := range []string{givenCamille, "Camilla", phoneTail0142, phoneTail0199, cityRochester, "Quillfeather", "Wrenfield", `"from"`, `"to"`} {
		if strings.Contains(body, leaked) {
			t.Fatalf("the read carries %q: values do not leave the database", leaked)
		}
	}
	edit, created := page.Items[0], page.Items[1]
	if edit.Event != eventUpdated || edit.ActorKind != actorStaff || edit.ActorName != "Test Staff "+c.AdminUID || edit.ActorStaffID != c.AdminID || edit.At.IsZero() {
		t.Fatalf("edit = %+v", edit)
	}
	if want := []string{factGivenNameKey, factPhone, factLocality}; !slices.Equal(edit.Changed, []string{factGivenNameKey, factPhone, factLocality}) {
		t.Fatalf("changed = %v, want %v", edit.Changed, want)
	}
	if !slices.Equal(edit.ChangedQuestions, []string{labelDoctor}) {
		t.Fatalf("changed questions = %v, want Doctor", edit.ChangedQuestions)
	}
	if created.Event != eventCreated || !slices.Equal(created.Changed, []string{factGivenNameKey, "familyName", factPhone}) || !slices.Equal(created.ChangedQuestions, []string{labelClinic, labelDoctor}) {
		t.Fatalf("created = %+v", created)
	}
}

func TestActivityHandler_SaysWhichFactsAndAnswersWereBlankBefore(t *testing.T) {
	c := newCast(t)
	seedFieldTemplate(t, c.DB, c.PracticeID, `[{"id":"doc","label":"Doctor","type":"text","order":1,"archived":false},{"id":"clinic","label":"Clinic","type":"text","order":2,"archived":false}]`)
	srv, session := c.serve(t, c.OwnerUID)
	id := c.createVia(t, srv.URL, session, client.CreateRequest{GivenName: givenCamille, Phone: phone0142, FieldValues: jsontext.Value(`{"doc":"Dr. Quillfeather"}`)})
	srv.Close()
	c.editVia(t, c.AdminUID, id, client.Record{GivenName: givenCamille, Phone: phone0199, DateOfBirth: sampleDOB, FieldValues: jsontext.Value(`{"doc":"Dr. Wrenfield","clinic":"Same"}`)})

	_, page, _ := c.activityPage(t, c.EmployeeUID, id, "")
	edit := page.Items[0]
	if !slices.Equal(edit.Changed, []string{factDOB, factPhone}) || !slices.Equal(edit.Added, []string{factDOB}) {
		t.Fatalf("changed %v added %v, want the date of birth added and the phone changed", edit.Changed, edit.Added)
	}
	if !slices.Equal(edit.ChangedQuestions, []string{labelClinic, labelDoctor}) || !slices.Equal(edit.AddedQuestions, []string{labelClinic}) {
		t.Fatalf("questions %v added %v, want Clinic added and Doctor changed", edit.ChangedQuestions, edit.AddedQuestions)
	}
	if edit.Moved != nil {
		t.Fatalf("moved = %+v, want nothing moved by a save", edit.Moved)
	}
}

func TestActivityHandler_SaysWhichFactsAndAnswersTheSaveCleared(t *testing.T) {
	c := newCast(t)
	seedFieldTemplate(t, c.DB, c.PracticeID, `[{"id":"doc","label":"Doctor","type":"text","order":1,"archived":false},{"id":"clinic","label":"Clinic","type":"text","order":2,"archived":false}]`)
	srv, session := c.serve(t, c.OwnerUID)
	id := c.createVia(t, srv.URL, session, client.CreateRequest{GivenName: givenCamille, Phone: phone0142, DateOfBirth: sampleDOB, FieldValues: jsontext.Value(`{"doc":"Dr. Quillfeather","clinic":"Same"}`)})
	srv.Close()
	c.editVia(t, c.AdminUID, id, client.Record{GivenName: givenCamille, DateOfBirth: "1990-02-02", FieldValues: jsontext.Value(`{"doc":"Dr. Wrenfield","clinic":""}`)})

	_, page, _ := c.activityPage(t, c.EmployeeUID, id, "")
	edit := page.Items[0]
	if !slices.Equal(edit.Changed, []string{factDOB, factPhone}) || !slices.Equal(edit.Removed, []string{factPhone}) || len(edit.Added) != 0 {
		t.Fatalf("changed %v removed %v added %v, want the phone removed and the date of birth changed", edit.Changed, edit.Removed, edit.Added)
	}
	if !slices.Equal(edit.ChangedQuestions, []string{labelClinic, labelDoctor}) || !slices.Equal(edit.RemovedQuestions, []string{labelClinic}) || len(edit.AddedQuestions) != 0 {
		t.Fatalf("questions %v removed %v added %v, want Clinic removed and Doctor changed", edit.ChangedQuestions, edit.RemovedQuestions, edit.AddedQuestions)
	}
}

func TestActivityHandler_NamesNoAnswerWhenASaveChangedNone(t *testing.T) {
	c := newCast(t)
	seedFieldTemplate(t, c.DB, c.PracticeID, `[{"id":"hdr","label":"Birth setting","type":"section_header","order":1,"archived":false},{"id":"doc","label":"Doctor","type":"text","order":2,"archived":false},{"id":"clinic","label":"Clinic","type":"text","order":3,"archived":false}]`)
	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	id := c.createVia(t, srv.URL, session, client.CreateRequest{GivenName: givenCamille, FieldValues: jsontext.Value(`{"doc":"Dr. Quillfeather"}`)})

	c.editVia(t, c.AdminUID, id, client.Record{GivenName: givenCamille, AddressLine2: "Apt 2", FieldValues: jsontext.Value(`{ "hdr": "", "doc": "Dr. Quillfeather", "clinic": "  ", "multi": [] }`)})

	_, page, _ := c.activityPage(t, c.EmployeeUID, id, "")
	edit := page.Items[0]
	if edit.Event != eventUpdated || !slices.Equal(edit.Changed, []string{"addressLine2"}) || len(edit.ChangedQuestions) != 0 {
		t.Fatalf("edit = %+v, want only addressLine2 changed and no answer named", edit)
	}
	var diff map[string]jsontext.Value
	if err := json.Unmarshal(readClientEventDiff(t, c.DB, id, eventUpdated), &diff); err != nil {
		t.Fatalf("unmarshal diff: %v", err)
	}
	if _, ok := diff["fieldValues"]; ok {
		t.Fatalf("diff = %v, want no fieldValues entry when no answer changed", diff)
	}

	c.editVia(t, c.AdminUID, id, client.Record{GivenName: givenCamille, AddressLine2: "Apt 2", FieldValues: jsontext.Value(`{"hdr":"x","doc":"Dr. Quillfeather","clinic":"Same"}`)})
	_, page, _ = c.activityPage(t, c.EmployeeUID, id, "")
	if got := page.Items[0].ChangedQuestions; !slices.Equal(got, []string{labelClinic}) {
		t.Fatalf("changed questions = %v, want Clinic only: a section header is not a question", got)
	}
}

func TestActivityHandler_SaysANoLongerAskedQuestionAndAnUnreadableEntry(t *testing.T) {
	c := newCast(t)
	srv, session := c.serve(t, c.OwnerUID)
	id := c.createVia(t, srv.URL, session, client.CreateRequest{GivenName: givenCamille, FieldValues: jsontext.Value(`{"gone":"x"}`)})
	srv.Close()
	testdb.SeedActivityWithDiff(t, c.DB, c.PracticeID, activity.SubjectClient, id, eventUpdated, activity.StaffActor(c.OwnerID), jsontext.Value(`{"erased":true}`))

	_, page, _ := c.activityPage(t, c.OwnerUID, id, "")
	var created, unreadable *client.RecordActivityEntry
	for i := range page.Items {
		switch page.Items[i].Event {
		case eventCreated:
			created = &page.Items[i]
		case eventUpdated:
			unreadable = &page.Items[i]
		}
	}
	if created == nil || !slices.Equal(created.ChangedQuestions, []string{"A question this Practice no longer asks"}) {
		t.Fatalf("created = %+v", created)
	}
	if unreadable == nil || !unreadable.Unreadable || len(unreadable.Changed) != 0 {
		t.Fatalf("unreadable = %+v", unreadable)
	}
}

func TestActivityHandler_PagesThirtyNewestFirstAcrossActivityAndRequests(t *testing.T) {
	c := newCast(t)
	srv, session := c.serve(t, c.OwnerUID)
	id := c.createVia(t, srv.URL, session, client.CreateRequest{GivenName: givenCamille})
	srv.Close()
	for i := range 31 {
		c.editVia(t, c.OwnerUID, id, client.Record{GivenName: fmt.Sprintf("Camille%d", i)})
	}
	seedRefusedRequest(t, c.DB, c.PracticeID, id, c.OwnerID, kindBirth)
	seedPendingRequest(t, c.DB, c.PracticeID, id, c.OwnerID, kindPostpartum)
	const total = 1 + 31 + 2 + 1

	status, first, _ := c.activityPage(t, c.AdminUID, id, "")
	if status != http.StatusOK || len(first.Items) != 30 || !first.HasMore || first.NextCursor == nil {
		t.Fatalf("first page = %d items, hasMore %v, cursor %v", len(first.Items), first.HasMore, first.NextCursor)
	}
	pagecursortest.RequireTimeAndID(t, first.NextCursor, first.Items[29].At, first.Items[29].ID)
	_, second, _ := c.activityPage(t, c.AdminUID, id, *first.NextCursor)
	if len(second.Items) != total-30 || second.HasMore || second.NextCursor != nil {
		t.Fatalf("second page = %d items, hasMore %v", len(second.Items), second.HasMore)
	}
	seen := map[string]bool{}
	var last time.Time
	for _, e := range slices.Concat(first.Items, second.Items) {
		if seen[e.ID] {
			t.Fatalf("entry %s appears on two pages", e.ID)
		}
		seen[e.ID] = true
		if !last.IsZero() && e.At.After(last) {
			t.Fatalf("entry at %v follows one at %v: newest first", e.At, last)
		}
		last = e.At
	}
	events := map[string]int{}
	for _, e := range slices.Concat(first.Items, second.Items) {
		events[e.Event]++
	}
	if events["request_asked"] != 2 || events["request_refused"] != 1 || events[eventCreated] != 1 || events[eventUpdated] != 31 {
		t.Fatalf("events = %v", events)
	}
}

func TestActivityHandler_PagesCleanlyWhenACursorLandsOnARequestEntry(t *testing.T) {
	c := newCast(t)
	id := testdb.SeedNamedClient(t, c.DB, c.PracticeID, givenCamille, "camille@example.com")
	for i := range 3 {
		seedRefusedRequest(t, c.DB, c.PracticeID, id, c.OwnerID, []string{kindBirth, kindPostpartum, kindBirth}[i])
	}
	for range 3 {
		testdb.SeedActivityWithDiff(t, c.DB, c.PracticeID, activity.SubjectClient, id, eventUpdated, activity.StaffActor(c.OwnerID), jsontext.Value(`{"erased":true}`))
	}
	all := 9
	var got []string
	cursor := ""
	for range 20 {
		_, page, _ := c.activityPage(t, c.OwnerUID, id, cursor)
		for _, e := range page.Items {
			got = append(got, e.ID)
		}
		if page.NextCursor == nil {
			break
		}
		cursor = *page.NextCursor
	}
	if len(got) != all || len(slices.Compact(slices.Sorted(slices.Values(got)))) != all {
		t.Fatalf("entries = %v, want %d distinct", got, all)
	}

	cursorOnRequest := pagecursor.Encode(time.Now(), "r:00000000-0000-0000-0000-000000000000:a")
	if status, page, _ := c.activityPage(t, c.OwnerUID, id, cursorOnRequest); status != http.StatusOK || len(page.Items) != all {
		t.Fatalf("a request cursor in the future: status %d items %d, want all %d", status, len(page.Items), all)
	}
	pastRequest := pagecursor.Encode(time.Now().Add(-time.Hour), "r:00000000-0000-0000-0000-000000000000:a")
	if status, page, _ := c.activityPage(t, c.OwnerUID, id, pastRequest); status != http.StatusOK || len(page.Items) != 0 {
		t.Fatalf("status %d items %d, want nothing older than an hour ago", status, len(page.Items))
	}
}

func TestActivityHandler_RefusesAMalformedCursor(t *testing.T) {
	c := newCast(t)
	id := testdb.SeedNamedClient(t, c.DB, c.PracticeID, givenCamille, "camille@example.com")
	for name, cursor := range map[string]string{
		"not base64":   "%%%",
		badUUIDText:    pagecursor.Encode(time.Now(), "nope"),
		"no separator": "bm9wZQ==",
	} {
		if status, _, _ := c.activityPage(t, c.OwnerUID, id, cursor); status != http.StatusBadRequest {
			t.Errorf("%s: status = %d, want 400", name, status)
		}
	}
}

func TestActivityHandler_ShapesRequestEntriesToTheReader(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	seedPendingRequest(t, c.DB, c.PracticeID, f.ClientID, c.OwnerID, kindPostpartum)
	seedRefusedRequest(t, c.DB, c.PracticeID, f.ClientID, c.OwnerID, kindBirth)
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_requests (practice_id, client_id, kind, requested_by, state, decided_by, decided_at, engagement_id)
		 VALUES ($1, $2, 'birth', $3, 'approved', $3, now(), $4)`,
		c.PracticeID, f.ClientID, c.OwnerID, f.Open); err != nil {
		t.Fatalf("seed approved: %v", err)
	}
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_requests (practice_id, client_id, kind, requested_by, state, decided_by, decided_at, engagement_id)
		 VALUES ($1, $2, 'postpartum', $3, 'approved', $3, now(), $4)`,
		c.PracticeID, f.ClientID, c.OwnerID, f.Finished); err != nil {
		t.Fatalf("seed approved: %v", err)
	}

	counts := func(uid string) (status, requests int, decided []client.RecordActivityEntry) {
		status, page, _ := c.activityPage(t, uid, f.ClientID, "")
		for _, e := range page.Items {
			if e.Request != nil {
				requests++
			}
			if e.Event == "request_refused" || e.Event == "request_approved" {
				decided = append(decided, e)
			}
		}
		return status, requests, decided
	}
	for _, uid := range []string{c.OwnerUID, c.AdminUID, c.EmployeeUID} {
		if status, requests, decided := counts(uid); status != http.StatusOK || requests != 7 || len(decided) != 3 {
			t.Fatalf("%s: status %d requests %d decided %d, want every request: 4 asked... 7 entries", uid, status, requests, len(decided))
		}
	}
	status, requests, decided := counts(c.AttachedUID)
	if status != http.StatusOK || requests != 2 || len(decided) != 1 || decided[0].Request.EngagementID == nil || *decided[0].Request.EngagementID != f.Open {
		t.Fatalf("attached contractor: status %d requests %d decided %+v, want only the request on the care she is attached to", status, requests, decided)
	}
	if status, _, _ := counts(c.StrangerUID); status != http.StatusNotFound {
		t.Fatalf("unattached contractor: status = %d, want 404", status)
	}

	_, _, ownerDecided := counts(c.OwnerUID)
	var refused *client.RecordActivityEntry
	for i := range ownerDecided {
		if ownerDecided[i].Event == "request_refused" {
			refused = &ownerDecided[i]
		}
	}
	if refused == nil || refused.Request.Reason == nil || *refused.Request.Reason != "not now" || refused.Request.DecidedByName == nil || refused.Request.Kind != kindBirth || refused.ActorName != "Test Staff "+c.OwnerUID || refused.ActorStaffID != c.OwnerID {
		t.Fatalf("refused = %+v, want its kind, who decided and why", refused)
	}
}

func TestActivityHandler_ReadsJoinedRecordsEntriesAndSaysWhichRecord(t *testing.T) {
	c := newCast(t)
	source, other := c.seedPair(t, "act", true)
	c.editVia(t, c.OwnerUID, other, client.Record{GivenName: "Bb", Email: "b-act@example.com"})
	if status := c.mergeStatus(t, c.OwnerUID, source, other); status != http.StatusOK {
		t.Fatalf("merge status = %d", status)
	}
	var kept, joined string
	if err := c.DB.Admin.QueryRowContext(t.Context(), `SELECT id FROM clients WHERE merged_into IS NULL AND id IN ($1, $2)`, source, other).Scan(&kept); err != nil {
		t.Fatalf("kept: %v", err)
	}
	joined = other
	if kept == other {
		joined = source
	}

	status, page, _ := c.activityPage(t, c.OwnerUID, kept, "")
	if status != http.StatusOK {
		t.Fatalf("status = %d", status)
	}
	events := map[string]bool{}
	fromJoined := 0
	for _, e := range page.Items {
		events[e.Event] = true
		if e.Event == fromJoinedKey && (e.Moved == nil || e.Moved.Engagements != 1) {
			t.Fatalf("join entry = %+v, want it to name the one piece of care that moved", e)
		}
		if e.FromMergedRecord != nil {
			if *e.FromMergedRecord != joined {
				t.Fatalf("fromMergedRecord = %s, want %s", *e.FromMergedRecord, joined)
			}
			fromJoined++
		}
	}
	if !events[fromJoinedKey] || !events["absorbed"] || fromJoined == 0 {
		t.Fatalf("events = %v fromJoined = %d, want the join, the absorbing, and entries from the joined record", events, fromJoined)
	}
}
