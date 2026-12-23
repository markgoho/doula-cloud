package client_test

import (
	"database/sql"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/authntest"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	noteWords      = "She wanted the lights low and her sister in the room."
	noteWordsLater = "Asked for the water tub next time."
	noteIDPath     = "/"
	noteRemoved    = "note_removed"
	noteAdded      = "note_added"
	noteHello      = "hello"
	noteChanged    = "note_changed"
)

func (c *cast) notesClient(t *testing.T) string {
	t.Helper()
	clientID, engagementID := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, givenCamille+" "+familyBoyd, "camille-notes@example.com", stateActive)
	testdb.SeedGrantedAttachment(t, c.DB, engagementID, c.AttachedID)
	return clientID
}

func (c *cast) noteCall(t *testing.T, uid, method, clientID, tail string, body any, opts ...reqtest.Option) (int, []byte) {
	t.Helper()
	srv, session := c.serve(t, uid)
	defer srv.Close()
	opts = append([]reqtest.Option{reqtest.Session(session)}, opts...)
	if body != nil {
		opts = append(opts, reqtest.JSON(body))
	}
	resp := reqtest.Do(t, method, c.url(srv, "/clients/"+clientID+"/notes"+tail), opts...)
	defer resp.Body.Close()
	return resp.StatusCode, reqtest.ReadBody(t, resp)
}

func (c *cast) addNote(t *testing.T, uid, clientID, text string) client.Note {
	t.Helper()
	status, raw := c.noteCall(t, uid, http.MethodPost, clientID, "", client.NoteRequest{Body: text})
	if status != http.StatusCreated {
		t.Fatalf("add note status %d: %s", status, raw)
	}
	var n client.Note
	if err := json.Unmarshal(raw, &n); err != nil {
		t.Fatalf("decode note: %v", err)
	}
	return n
}

func (c *cast) notesPage(t *testing.T, uid, clientID, cursor string) (int, client.NotesPage, string) {
	t.Helper()
	tail := ""
	if cursor != "" {
		tail = "?cursor=" + url.QueryEscape(cursor)
	}
	status, raw := c.noteCall(t, uid, http.MethodGet, clientID, tail, nil)
	var page client.NotesPage
	if status == http.StatusOK {
		if err := json.Unmarshal(raw, &page); err != nil {
			t.Fatalf("decode notes: %v", err)
		}
	}
	return status, page, string(raw)
}

func TestNotes_EveryoneWhoReachesTheClientReadsAndWrites_NobodyElseDoes(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)

	for _, reader := range c.readers() {
		t.Run(reader.Name, func(t *testing.T) {
			reaches := reader.Name != castUnattached
			status, raw := c.noteCall(t, reader.UID, http.MethodPost, id, "", client.NoteRequest{Body: noteWords})
			wantWrite, wantRead := http.StatusCreated, http.StatusOK
			if !reaches {
				wantWrite, wantRead = http.StatusNotFound, http.StatusNotFound
			}
			if status != wantWrite {
				t.Fatalf("write status %d, want %d: %s", status, wantWrite, raw)
			}
			readStatus, page, body := c.notesPage(t, reader.UID, id, "")
			if readStatus != wantRead {
				t.Fatalf("read status %d, want %d", readStatus, wantRead)
			}
			if reaches && !strings.Contains(body, noteWords) {
				t.Fatalf("read lost the note: %s", body)
			}
			if !reaches && (len(page.Items) != 0 || strings.Contains(body, noteWords)) {
				t.Fatalf("an unattached contractor read %s", body)
			}
		})
	}
	if got := testdb.Scalar[int](t, c.DB.Admin, `SELECT count(*) FROM client_notes WHERE client_id = $1`, id); got != 4 {
		t.Fatalf("stored notes = %d, want the four who reach her", got)
	}
}

func TestNotes_CreateAnswersWithTheNoteTheScreenNeedsAndDecidesWhatTheReaderMayDo(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)

	mine := c.addNote(t, c.EmployeeUID, id, "  "+noteWords+"  ")
	if mine.ID == "" || mine.Body != noteWords || mine.AuthorID != c.EmployeeID || mine.AuthorName != "Test Staff "+c.EmployeeUID || mine.CreatedAt.IsZero() || mine.ChangedAt != nil || !mine.CanChange || !mine.CanRemove {
		t.Fatalf("created = %+v", mine)
	}

	for _, tc := range []struct {
		name, uid              string
		wantChange, wantRemove bool
	}{
		{ownerRole, c.OwnerUID, false, true},
		{adminRole, c.AdminUID, false, true},
		{castEmployee, c.EmployeeUID, true, true},
		{castAttached, c.AttachedUID, false, false},
	} {
		_, page, _ := c.notesPage(t, tc.uid, id, "")
		if len(page.Items) != 1 || page.Items[0].CanChange != tc.wantChange || page.Items[0].CanRemove != tc.wantRemove {
			t.Fatalf("%s sees %+v, want change %v remove %v", tc.name, page.Items, tc.wantChange, tc.wantRemove)
		}
	}
}

func TestNotes_BodyIsOneToFourThousandCharactersAfterTrimming(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)

	for name, tc := range map[string]struct {
		body string
		want int
	}{
		"empty":                {"", http.StatusBadRequest},
		"only spaces":          {" \n\t ", http.StatusBadRequest},
		"4001 characters":      {strings.Repeat("a", 4001), http.StatusBadRequest},
		"4000 characters":      {strings.Repeat("a", 4000), http.StatusCreated},
		"4000 wide characters": {strings.Repeat("é", 4000), http.StatusCreated},
		"padded to the limit":  {"  " + strings.Repeat("b", 4000) + "  ", http.StatusCreated},
		"one character":        {"x", http.StatusCreated},
	} {
		t.Run(name, func(t *testing.T) {
			status, raw := c.noteCall(t, c.OwnerUID, http.MethodPost, id, "", client.NoteRequest{Body: tc.body})
			if status != tc.want {
				t.Fatalf("status %d, want %d: %.200s", status, tc.want, raw)
			}
			if status == http.StatusBadRequest && (!strings.Contains(string(raw), `"body"`) || !strings.Contains(string(raw), ".")) {
				t.Fatalf("a refusal names the field and says what to do: %s", raw)
			}
		})
	}
	n := c.addNote(t, c.OwnerUID, id, noteWords)
	status, raw := c.noteCall(t, c.OwnerUID, http.MethodPatch, id, noteIDPath+n.ID, client.NoteRequest{Body: strings.Repeat("a", 4001)})
	if status != http.StatusBadRequest || !strings.Contains(string(raw), "4000") {
		t.Fatalf("change over the limit = %d %s, want a 400 naming the limit", status, raw)
	}
	status, _ = c.noteCall(t, c.OwnerUID, http.MethodPatch, id, noteIDPath+n.ID, client.NoteRequest{Body: "  "})
	if status != http.StatusBadRequest {
		t.Fatalf("change to nothing = %d, want 400", status)
	}
}

func TestNotes_BodyIsSealedAtRestAndNeverLeavesInTheActivity(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)
	n := c.addNote(t, c.OwnerUID, id, noteWords)
	if status, _ := c.noteCall(t, c.OwnerUID, http.MethodPatch, id, noteIDPath+n.ID, client.NoteRequest{Body: noteWordsLater}); status != http.StatusOK {
		t.Fatalf("change status %d", status)
	}

	stored := testdb.Scalar[string](t, c.DB.Admin, `SELECT body::text FROM client_notes WHERE id = $1`, n.ID)
	if strings.Contains(stored, "lights") || strings.Contains(stored, "water") || !strings.Contains(stored, `"enc"`) {
		t.Fatalf("stored body = %s, want a sealed envelope", stored)
	}
	diffs := testdb.Scalar[string](t, c.DB.Admin,
		`SELECT coalesce(string_agg(diff::text, ' '), '') FROM activity WHERE subject_id = $1 AND action LIKE 'note\_%'`, id)
	if strings.Contains(diffs, "lights") || strings.Contains(diffs, "water") {
		t.Fatalf("activity diffs carry the words: %s", diffs)
	}

	status, page, body := c.activityPage(t, c.EmployeeUID, id, "")
	if status != http.StatusOK {
		t.Fatalf("activity status %d", status)
	}
	if strings.Contains(body, "lights") || strings.Contains(body, "water") {
		t.Fatalf("the Activity read carries the words: %s", body)
	}
	var events []string
	for _, e := range page.Items {
		if strings.HasPrefix(e.Event, "note_") {
			events = append(events, e.Event)
			if e.ActorKind != actorStaff || e.ActorName != "Test Staff "+c.OwnerUID || e.At.IsZero() || len(e.Changed) != 0 || e.Unreadable {
				t.Fatalf("entry = %+v", e)
			}
		}
	}
	if !slices.Equal(events, []string{noteChanged, noteAdded}) {
		t.Fatalf("note events = %v, want the change then the add, newest first", events)
	}
}

func TestNotes_OnlyTheAuthorChangesHerNoteAndItSaysItWasChanged(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)
	n := c.addNote(t, c.EmployeeUID, id, noteWords)

	for _, uid := range []string{c.OwnerUID, c.AdminUID, c.AttachedUID} {
		status, _ := c.noteCall(t, uid, http.MethodPatch, id, noteIDPath+n.ID, client.NoteRequest{Body: "rewritten"})
		if status != http.StatusForbidden {
			t.Fatalf("%s changing another's note = %d, want 403", uid, status)
		}
	}
	if status, _ := c.noteCall(t, c.StrangerUID, http.MethodPatch, id, noteIDPath+n.ID, client.NoteRequest{Body: "rewritten"}); status != http.StatusNotFound {
		t.Fatalf("an unattached contractor changing it = %d, want 404", status)
	}
	_, page, _ := c.notesPage(t, c.OwnerUID, id, "")
	if page.Items[0].Body != noteWords || page.Items[0].ChangedAt != nil {
		t.Fatalf("a refused change altered the note: %+v", page.Items[0])
	}

	status, raw := c.noteCall(t, c.EmployeeUID, http.MethodPatch, id, noteIDPath+n.ID, client.NoteRequest{Body: noteWordsLater})
	var changed client.Note
	if err := json.Unmarshal(raw, &changed); status != http.StatusOK || err != nil {
		t.Fatalf("author's change = %d %s", status, raw)
	}
	if changed.Body != noteWordsLater || changed.ChangedAt == nil || changed.ChangedAt.Before(changed.CreatedAt) || !changed.CreatedAt.Equal(n.CreatedAt) || changed.ID != n.ID {
		t.Fatalf("changed = %+v", changed)
	}
	if status, _ := c.noteCall(t, c.EmployeeUID, http.MethodPatch, id, noteIDPath+"00000000-0000-4000-8000-000000000000", client.NoteRequest{Body: "x"}); status != http.StatusNotFound {
		t.Fatalf("a note that is not there = %d, want 404", status)
	}
	if status, _ := c.noteCall(t, c.EmployeeUID, http.MethodPatch, id, noteIDPath+"nope", client.NoteRequest{Body: "x"}); status != http.StatusBadRequest {
		t.Fatalf("a malformed id = %d, want 400", status)
	}
}

func TestNotes_AuthorOwnerAndAdminRemoveAndNobodyElseDoes(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)

	for _, tc := range []struct {
		name, remover string
		want          int
	}{
		{"the author", c.EmployeeUID, http.StatusNoContent},
		{ownerRole, c.OwnerUID, http.StatusNoContent},
		{adminRole, c.AdminUID, http.StatusNoContent},
		{"another employed Doula", c.EmployeeUID, http.StatusForbidden},
		{castAttached, c.AttachedUID, http.StatusForbidden},
		{castUnattached, c.StrangerUID, http.StatusNotFound},
	} {
		t.Run(tc.name, func(t *testing.T) {
			author := c.OwnerUID
			if tc.name == "the author" {
				author = c.EmployeeUID
			}
			n := c.addNote(t, author, id, noteWords)
			if status, raw := c.noteCall(t, tc.remover, http.MethodDelete, id, noteIDPath+n.ID, nil); status != tc.want {
				t.Fatalf("status %d, want %d: %s", status, tc.want, raw)
			}
			_, page, _ := c.notesPage(t, c.OwnerUID, id, "")
			gone := !slices.ContainsFunc(page.Items, func(x client.Note) bool { return x.ID == n.ID })
			if gone != (tc.want == http.StatusNoContent) {
				t.Fatalf("note gone from the read = %v after %d", gone, tc.want)
			}
		})
	}
	status, _ := c.noteCall(t, c.OwnerUID, http.MethodDelete, id, noteIDPath+"00000000-0000-4000-8000-000000000000", nil)
	if status != http.StatusNotFound {
		t.Fatalf("removing a note that is gone = %d, want 404", status)
	}
	_, page, _ := c.activityPage(t, c.OwnerUID, id, "")
	removed := 0
	for _, e := range page.Items {
		if e.Event == noteRemoved {
			removed++
		}
	}
	if removed != 3 {
		t.Fatalf("note_removed entries = %d, want 3", removed)
	}
}

func TestNotes_PageThirtyNewestFirst(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)
	for i := range 31 {
		n := c.addNote(t, c.OwnerUID, id, fmt.Sprintf("note %d", i))
		if _, err := c.DB.Admin.ExecContext(t.Context(),
			`UPDATE client_notes SET created_at = '2025-03-01T10:00:00Z'::timestamptz + make_interval(mins => $2) WHERE id = $1`, n.ID, i); err != nil {
			t.Fatalf("backdate: %v", err)
		}
	}
	status, first, _ := c.notesPage(t, c.AdminUID, id, "")
	if status != http.StatusOK || len(first.Items) != 30 || !first.HasMore || first.NextCursor == nil || first.Items[0].Body != "note 30" || first.Items[29].Body != "note 1" {
		t.Fatalf("first page = %d items, more %v, first %q", len(first.Items), first.HasMore, first.Items[0].Body)
	}
	pagecursortest.RequireTimeAndID(t, first.NextCursor, first.Items[29].CreatedAt, first.Items[29].ID)
	_, second, _ := c.notesPage(t, c.AdminUID, id, *first.NextCursor)
	if len(second.Items) != 1 || second.HasMore || second.NextCursor != nil || second.Items[0].Body != "note 0" {
		t.Fatalf("second page = %+v", second)
	}
	if status, _, _ := c.notesPage(t, c.AdminUID, id, "not-a-cursor"); status != http.StatusBadRequest {
		t.Fatalf("a bad cursor = %d, want 400", status)
	}
}

func TestNotes_APortalSessionAndAnotherPracticesStaffAreRefused(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)
	c.addNote(t, c.OwnerUID, id, noteWords)

	scene := fixture.Practice(t, c.DB)
	person := fixture.Client(t, c.DB, scene, fixture.WithPortalLogin())
	portal := authntest.SeedSession(t, c.DB.App, person.PortalUID)
	srv, _ := c.serve(t, c.OwnerUID)
	for _, method := range []string{http.MethodGet, http.MethodPost} {
		resp := reqtest.Do(t, method, c.url(srv, "/clients/"+id+"/notes"), reqtest.Session(portal), reqtest.JSON(client.NoteRequest{Body: noteHello}))
		body := string(reqtest.ReadBody(t, resp))
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized && resp.StatusCode != http.StatusForbidden || strings.Contains(body, noteWords) {
			t.Fatalf("portal %s = %d %s", method, resp.StatusCode, body)
		}
	}

	_, _ = testdb.SeedStaffAtNewPractice(t, c.DB, "other-practice-owner", []string{ownerRole}, "employee")
	for _, method := range []string{http.MethodGet, http.MethodPost} {
		status, raw := c.noteCall(t, "other-practice-owner", method, id, "", client.NoteRequest{Body: noteHello})
		if status == http.StatusOK || status == http.StatusCreated || strings.Contains(string(raw), noteWords) {
			t.Fatalf("another Practice's %s = %d %s", method, status, raw)
		}
	}
	if got := testdb.Scalar[int](t, c.DB.Admin, `SELECT count(*) FROM client_notes WHERE client_id = $1`, id); got != 1 {
		t.Fatalf("notes = %d, want only the one written", got)
	}
}

func TestNotes_AnotherPracticesOwnerWorkingUnderHerOwnPracticeReachesNothingOfThisClients(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)
	n := c.addNote(t, c.OwnerUID, id, noteWords)
	otherPractice, _ := testdb.SeedStaffAtNewPractice(t, c.DB, "stranger-owner", []string{ownerRole}, "employee")

	srv, session := c.serve(t, "stranger-owner")
	base := srv.URL + "/api/practices/" + otherPractice + "/clients/" + id + "/notes"
	for _, tc := range []struct{ method, path string }{
		{http.MethodGet, base},
		{http.MethodPost, base},
		{http.MethodPatch, base + "/" + n.ID},
		{http.MethodDelete, base + "/" + n.ID},
	} {
		resp := reqtest.Do(t, tc.method, tc.path, reqtest.Session(session), reqtest.JSON(client.NoteRequest{Body: noteHello}))
		body := string(reqtest.ReadBody(t, resp))
		_ = resp.Body.Close()
		if strings.Contains(body, noteWords) || resp.StatusCode == http.StatusCreated || resp.StatusCode == http.StatusNoContent {
			t.Fatalf("%s = %d %s", tc.method, resp.StatusCode, body)
		}
	}
	_, page, _ := c.notesPage(t, c.OwnerUID, id, "")
	if len(page.Items) != 1 || page.Items[0].Body != noteWords || page.Items[0].ChangedAt != nil {
		t.Fatalf("this Practice's notes after the other's attempts = %+v", page.Items)
	}
}

func TestNotes_ARefusedRequestAnswers400Or409WhereItShould(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)

	if status, _ := c.noteCall(t, c.OwnerUID, http.MethodPost, id, "", map[string]any{"body": 7}); status != http.StatusBadRequest {
		t.Fatalf("a body that is not text = %d, want 400", status)
	}
	if status, _, _ := c.notesPage(t, c.OwnerUID, id, pagecursor.Encode(time.Now(), "not-a-uuid")); status != http.StatusBadRequest {
		t.Fatalf("a cursor naming no note = %d, want 400", status)
	}

	erased := testdb.SeedNamedClient(t, c.DB, c.PracticeID, "Gone", "")
	mine := c.rawNote(t, erased, c.OwnerID)
	fixture.EraseClient(t, c.DB, erased)
	if status, _ := c.noteCall(t, c.OwnerUID, http.MethodPatch, erased, "/"+mine, client.NoteRequest{Body: "again"}); status != http.StatusConflict {
		t.Fatalf("changing a note on an erased record = %d, want 409", status)
	}
}

func TestNotes_APostWithTheSameKeyAddsOneNote(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)
	key := reqtest.Header("Idempotency-Key", "22222222-2222-4222-8222-222222222222")
	for range 2 {
		if status, raw := c.noteCall(t, c.OwnerUID, http.MethodPost, id, "", client.NoteRequest{Body: noteWords}, key); status != http.StatusCreated {
			t.Fatalf("status %d: %s", status, raw)
		}
	}
	if got := testdb.Scalar[int](t, c.DB.Admin, `SELECT count(*) FROM client_notes WHERE client_id = $1`, id); got != 1 {
		t.Fatalf("notes = %d, want 1", got)
	}
}

func TestNotes_AFormerColleaguesNoteStaysAndSaysSo(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)
	n := c.addNote(t, c.EmployeeUID, id, noteWords)
	testdb.RemoveMembership(t, c.DB, c.EmployeeID)

	_, page, _ := c.notesPage(t, c.OwnerUID, id, "")
	if len(page.Items) != 1 || page.Items[0].ID != n.ID || page.Items[0].Body != noteWords || page.Items[0].AuthorID != c.EmployeeID || page.Items[0].AuthorName != activity.DepartedStaffName {
		t.Fatalf("page = %+v", page.Items)
	}
}

func TestNotes_ErasingTheClientErasesHerNotes(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)
	c.addNote(t, c.OwnerUID, id, noteWords)
	c.addNote(t, c.EmployeeUID, id, noteWordsLater)

	srv, session := c.serve(t, c.OwnerUID)
	resp := authedJSON(t, session, http.MethodPost, c.url(srv, "/clients/"+id+"/erasure"), nil)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)

	if got := testdb.Scalar[int](t, c.DB.Admin, `SELECT count(*) FROM client_notes WHERE client_id = $1`, id); got != 0 {
		t.Fatalf("notes after erasure = %d, want 0", got)
	}
	scope := testdb.Scalar[string](t, c.DB.Admin, `SELECT diff::text FROM activity WHERE subject_id = $1 AND action = 'erased'`, id)
	if !strings.Contains(scope, `"notes": 2`) {
		t.Fatalf("erasure scope = %s, want the count of notes erased", scope)
	}
	status, page, _ := c.notesPage(t, c.OwnerUID, id, "")
	if status != http.StatusOK || len(page.Items) != 0 {
		t.Fatalf("an erased Client's notes = %d %+v", status, page)
	}
	if status, _ := c.noteCall(t, c.OwnerUID, http.MethodPost, id, "", client.NoteRequest{Body: "again"}); status != http.StatusConflict {
		t.Fatalf("adding a note to an erased record = %d, want 409", status)
	}
}

func TestNotes_AMergeKeepsBothRecordsNotesOnTheKeptRecordAndThePreviewCountsThem(t *testing.T) {
	c := newCast(t)
	kept := c.notesClient(t)
	joined := testdb.SeedNamedClient(t, c.DB, c.PracticeID, givenCamille, familyBoyd)
	c.addNote(t, c.OwnerUID, kept, noteWords)
	c.addNote(t, c.EmployeeUID, joined, noteWordsLater)
	c.addNote(t, c.AdminUID, joined, "A third, from the other record.")

	srv, session := c.serve(t, c.OwnerUID)
	preview := reqtest.Expect[client.MergePreview](t, http.MethodGet, c.url(srv, "/clients/"+kept+"/merge-preview?other="+joined), http.StatusOK, reqtest.Session(session))
	if preview.KeptClientID != kept || preview.Moves.Notes != 2 {
		t.Fatalf("preview kept %s moves %+v, want 2 notes moving to %s", preview.KeptClientID, preview.Moves, kept)
	}

	merged := reqtest.Expect[client.MergeResponse](t, http.MethodPost, c.url(srv, "/clients/"+kept+"/merge"), http.StatusOK,
		reqtest.Session(session), reqtest.JSON(client.MergeRequest{OtherClientID: joined, GivenName: givenCamille, FamilyName: familyBoyd}))
	if merged.ID != kept || merged.Moved.Notes != 2 {
		t.Fatalf("merge kept %s moved %+v", merged.ID, merged.Moved)
	}

	_, page, _ := c.notesPage(t, c.OwnerUID, kept, "")
	var bodies []string
	for _, n := range page.Items {
		bodies = append(bodies, n.Body)
	}
	slices.Sort(bodies)
	if want := []string{"A third, from the other record.", noteWordsLater, noteWords}; !slices.Equal(bodies, want) {
		t.Fatalf("kept record's notes = %q, want %q", bodies, want)
	}
	if got := testdb.Scalar[int](t, c.DB.Admin, `SELECT count(*) FROM client_notes WHERE client_id = $1`, joined); got != 0 {
		t.Fatalf("notes left on the absorbed record = %d", got)
	}
}

func (c *cast) rawNote(t *testing.T, clientID, staffID string) (id string) {
	t.Helper()
	if err := c.DB.Admin.QueryRowContext(t.Context(),
		`INSERT INTO client_notes (practice_id, client_id, sealed_under_client_id, author_staff_id, body, created_at)
		 VALUES ($1, $2, $2, $3, '{"v":1,"enc":"x"}', now()) RETURNING id`,
		c.PracticeID, clientID, staffID).Scan(&id); err != nil {
		t.Fatalf("seed note: %v", err)
	}
	return id
}

func TestNotes_RLSRefusesWhatTheHandlerRefuses(t *testing.T) {
	c := newCast(t)
	id := c.notesClient(t)
	byEmployee := c.rawNote(t, id, c.EmployeeID)

	as := func(t *testing.T, staffID string) *testdbTx {
		return &testdbTx{t: t, tx: c.DB.BeginAs(t, testdb.Practice(c.PracticeID), testdb.Staff(staffID))}
	}

	t.Run("an unattached contractor sees no note and writes none", func(t *testing.T) {
		tx := as(t, c.StrangerID)
		defer tx.done()
		if got := tx.count(`SELECT count(*) FROM client_notes`); got != 0 {
			t.Fatalf("sees %d notes", got)
		}
		tx.mustRefuseInsert(c.PracticeID, id, c.StrangerID)
	})
	t.Run("an author cannot be written as someone else", func(t *testing.T) {
		tx := as(t, c.EmployeeID)
		defer tx.done()
		tx.mustRefuseInsert(c.PracticeID, id, c.OwnerID)
	})
	t.Run("another Practice's session sees nothing", func(t *testing.T) {
		otherPractice, otherStaff := testdb.SeedStaffAtNewPractice(t, c.DB, "rls-other-owner", []string{ownerRole}, "employee")
		tx := &testdbTx{t: t, tx: c.DB.BeginAs(t, testdb.Practice(otherPractice), testdb.Staff(otherStaff))}
		defer tx.done()
		if got := tx.count(`SELECT count(*) FROM client_notes`); got != 0 {
			t.Fatalf("sees %d notes", got)
		}
		tx.mustRefuseInsert(c.PracticeID, id, otherStaff)
	})
	t.Run("only the author changes a note", func(t *testing.T) {
		if got := as(t, c.OwnerID).affectedAndDone(`UPDATE client_notes SET changed_at = now() WHERE id = $1`, byEmployee); got != 0 {
			t.Fatalf("an Owner changed another's note: %d rows", got)
		}
		if got := as(t, c.EmployeeID).affectedAndDone(`UPDATE client_notes SET changed_at = now() WHERE id = $1`, byEmployee); got != 1 {
			t.Fatalf("the author changed %d rows, want 1", got)
		}
	})
	t.Run("a contractor holding no seat cannot remove another's note", func(t *testing.T) {
		if got := as(t, c.AttachedID).affectedAndDone(`DELETE FROM client_notes WHERE id = $1`, byEmployee); got != 0 {
			t.Fatalf("removed %d rows", got)
		}
	})
	t.Run("an Admin removes any note", func(t *testing.T) {
		if got := as(t, c.AdminID).affectedAndDone(`DELETE FROM client_notes WHERE id = $1`, byEmployee); got != 1 {
			t.Fatalf("removed %d rows, want 1", got)
		}
	})
	t.Run("a note cannot be added to an erased record", func(t *testing.T) {
		erased := testdb.SeedNamedClient(t, c.DB, c.PracticeID, "Gone", "")
		fixture.EraseClient(t, c.DB, erased)
		tx := as(t, c.OwnerID)
		defer tx.done()
		tx.mustRefuseInsert(c.PracticeID, erased, c.OwnerID)
	})
}

type testdbTx struct {
	t  *testing.T
	tx *sql.Tx
}

func (x *testdbTx) count(query string, args ...any) int {
	x.t.Helper()
	var n int
	if err := x.tx.QueryRowContext(x.t.Context(), query, args...).Scan(&n); err != nil {
		x.t.Fatalf("count: %v", err)
	}
	return n
}

func (x *testdbTx) affected(query string, args ...any) int64 {
	x.t.Helper()
	res, err := x.tx.ExecContext(x.t.Context(), query, args...)
	if err != nil {
		x.t.Fatalf("exec: %v", err)
	}
	n, _ := res.RowsAffected()
	return n
}

func (x *testdbTx) done() { _ = x.tx.Rollback() }

func (x *testdbTx) affectedAndDone(query string, args ...any) int64 {
	x.t.Helper()
	defer x.done()
	return x.affected(query, args...)
}

func (x *testdbTx) mustRefuseInsert(practiceID, clientID, authorID string) {
	x.t.Helper()
	if _, err := x.tx.ExecContext(x.t.Context(),
		`INSERT INTO client_notes (practice_id, client_id, sealed_under_client_id, author_staff_id, body, created_at) VALUES ($1, $2, $2, $3, '{}', now())`,
		practiceID, clientID, authorID); err == nil {
		x.t.Fatal("the policy let the write through")
	}
}
