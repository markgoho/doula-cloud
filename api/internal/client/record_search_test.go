package client_test

import (
	"fmt"
	"net/http"
	"slices"
	"strings"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	familySmith = "Smith"
	querySmith  = "smith"
)

type person struct{ Given, Family, Preferred, DOB, Email, Phone string }

func (c *cast) seedPerson(t *testing.T, p person) (clientID string) {
	t.Helper()
	if err := c.DB.Admin.QueryRowContext(t.Context(),
		`INSERT INTO clients (practice_id, given_name, family_name, preferred_name, date_of_birth, email, phone)
		 VALUES ($1, $2, NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, '')::date, NULLIF($6, ''), NULLIF($7, '')) RETURNING id`,
		c.PracticeID, p.Given, p.Family, p.Preferred, p.DOB, p.Email, p.Phone,
	).Scan(&clientID); err != nil {
		t.Fatalf("seed person: %v", err)
	}
	return clientID
}

func (c *cast) search(t *testing.T, srv string, session string, req client.SearchRequest) client.SearchResponse {
	t.Helper()
	resp := authedJSON(t, session, http.MethodPost, srv+"/api/practices/"+c.PracticeID+"/clients/search", req)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	return reqtest.Decode[client.SearchResponse](t, resp)
}

func ids(matches []client.SearchMatch) []string {
	out := make([]string, len(matches))
	for i, m := range matches {
		out[i] = m.ID
	}
	return out
}

func TestSearchHandler_NameBoxMatchesEveryWordInAnyOrderFoldingCaseAccentsAndPunctuation(t *testing.T) {
	c := newCast(t)
	camille := c.seedPerson(t, person{Given: givenCamille, Family: familyBoyd, Preferred: preferredMillie})
	zoe := c.seedPerson(t, person{Given: "Zoë", Family: "Lindqvist"})
	maryKate := c.seedPerson(t, person{Given: "Mary-Kate", Family: "O'Neil"})
	c.seedPerson(t, person{Given: "Bethany", Family: "Kroll"})

	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	for query, want := range map[string]string{
		"Boyd, Camille":    camille,
		"boyd camille":     camille,
		"camille  boyd":    camille,
		"Millie Boyd":      camille,
		"MILLIE":           camille,
		"zoe lind":         zoe,
		"ZOË":              zoe,
		"mary kate oneil":  maryKate,
		"o neil, mary":     maryKate,
		"marykate o'neil.": maryKate,
	} {
		got := c.search(t, srv.URL, session, client.SearchRequest{Name: query})
		if len(got.Matches) == 0 || got.Matches[0].ID != want {
			t.Errorf("name %q: matches = %v, want %s first", query, ids(got.Matches), want)
		}
	}
}

func TestSearchHandler_RanksEveryWordFirstThenMoreBoxesThenName(t *testing.T) {
	c := newCast(t)
	both := c.seedPerson(t, person{Given: givenCamille, Family: familyBoyd, DOB: sampleDOB})
	nameOnly := c.seedPerson(t, person{Given: givenCamille, Family: familyBoyd})
	partial := c.seedPerson(t, person{Given: givenCamille, Family: "Archer", DOB: sampleDOB})
	other := c.seedPerson(t, person{Given: "Anne", Family: familyBoyd})
	c.seedPerson(t, person{Given: "Zed", Family: "Unrelated"})

	srv, session := c.serve(t, c.AdminUID)
	defer srv.Close()
	got := c.search(t, srv.URL, session, client.SearchRequest{Name: "Camille Boyd", DateOfBirth: sampleDOB})
	if want := []string{both, nameOnly, partial, other}; !slices.Equal(ids(got.Matches), want) {
		t.Fatalf("order = %v, want %v: every box and word first, then more boxes, then more Name words found, then name", ids(got.Matches), want)
	}
	if !slices.Equal(got.Matches[0].Matched, []client.SearchBox{orderName, factDOB}) || !got.Matches[0].MatchedLegalName {
		t.Fatalf("first = %+v, want both boxes and the legal name", got.Matches[0])
	}
	if !slices.Equal(got.Matches[1].Matched, []client.SearchBox{orderName}) || got.Matches[1].PartialName {
		t.Fatalf("second = %+v, want the name only, in full", got.Matches[1])
	}
	if !slices.Equal(got.Matches[2].Matched, []client.SearchBox{factDOB}) || !got.Matches[2].PartialName {
		t.Fatalf("third = %+v, want the date of birth and part of the name", got.Matches[2])
	}
	if got.Matches[3].Matched == nil || len(got.Matches[3].Matched) != 0 || !got.Matches[3].PartialName {
		t.Fatalf("fourth = %+v, want no box in full and part of the name", got.Matches[3])
	}
}

func TestSearchHandler_NamesAPreferredNameMatchAsNotTheLegalName(t *testing.T) {
	c := newCast(t)
	c.seedPerson(t, person{Given: givenCamille, Family: familyBoyd, Preferred: preferredMillie})
	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	got := c.search(t, srv.URL, session, client.SearchRequest{Name: preferredMillie})
	if len(got.Matches) != 1 || got.Matches[0].MatchedLegalName {
		t.Fatalf("matches = %+v, want one that did not match on her legal name", got.Matches)
	}
}

func TestSearchHandler_CapsAtTwentyAndCountsTheRest(t *testing.T) {
	c := newCast(t)
	for i := range 23 {
		c.seedPerson(t, person{Given: fmt.Sprintf("Pat%02d", i), Family: familySmith})
	}
	srv, session := c.serve(t, c.EmployeeUID)
	defer srv.Close()
	got := c.search(t, srv.URL, session, client.SearchRequest{Name: querySmith})
	if len(got.Matches) != 20 || got.MoreCount != 3 {
		t.Fatalf("got %d matches and %d more, want 20 and 3", len(got.Matches), got.MoreCount)
	}
	if got.Matches[0].GivenName != "Pat00" {
		t.Fatalf("first = %q, want name order", got.Matches[0].GivenName)
	}
}

func TestSearchHandler_NextCursorWalksTheRestWithoutRepeatsOrGaps(t *testing.T) {
	c := newCast(t)
	for i := range 45 {
		c.seedPerson(t, person{Given: fmt.Sprintf("Pat%02d", i), Family: familySmith})
	}
	srv, session := c.serve(t, c.EmployeeUID)
	defer srv.Close()
	req := client.SearchRequest{Name: querySmith}
	var seen []string
	var pages []int
	for range 4 {
		got := c.search(t, srv.URL, session, req)
		seen = append(seen, ids(got.Matches)...)
		pages = append(pages, len(got.Matches))
		if got.NextCursor == nil {
			if got.MoreCount != 0 {
				t.Fatalf("last page says %d more", got.MoreCount)
			}
			break
		}
		req.Cursor = *got.NextCursor
	}
	if !slices.Equal(pages, []int{20, 20, 5}) {
		t.Fatalf("page sizes = %v, want [20 20 5]", pages)
	}
	if len(slices.Compact(slices.Sorted(slices.Values(seen)))) != 45 {
		t.Fatalf("saw %d distinct Clients over the pages, want 45", len(slices.Compact(slices.Sorted(slices.Values(seen)))))
	}
}

func (c *cast) seedSmiths(t *testing.T, n int) []string {
	t.Helper()
	made := make([]string, n)
	for i := range n {
		made[i] = c.seedPerson(t, person{Given: fmt.Sprintf("Pat%02d", i), Family: familySmith})
	}
	return made
}

func TestSearchHandler_NextCursorSurvivesItsRowLeavingTheResults(t *testing.T) {
	const erase = `UPDATE clients SET erased_at = now(), erased_by_kind = 'system' WHERE id = $1`
	const join = `UPDATE clients SET merged_into = (SELECT id FROM clients WHERE given_name = 'Pat00'), merged_at = now() WHERE id = $1`
	for _, tc := range []struct {
		name      string
		total     int
		statement string
		gone      int
		wantFrom  int
	}{
		{name: eventErased, total: 30, statement: erase, gone: 19, wantFrom: 20},
		{name: "joined", total: 30, statement: join, gone: 19, wantFrom: 20},
		{name: "nothing after it", total: 21, statement: erase, gone: 20, wantFrom: 21},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := newCast(t)
			smiths := c.seedSmiths(t, tc.total)
			srv, session := c.serve(t, c.EmployeeUID)
			defer srv.Close()
			first := c.search(t, srv.URL, session, client.SearchRequest{Name: querySmith})
			if first.NextCursor == nil {
				t.Fatal("first page has no cursor")
			}
			for _, id := range smiths[19 : tc.gone+1] {
				if _, err := c.DB.Admin.ExecContext(t.Context(), tc.statement, id); err != nil {
					t.Fatalf("remove the cursor's row: %v", err)
				}
			}
			second := c.search(t, srv.URL, session, client.SearchRequest{Name: querySmith, Cursor: *first.NextCursor})
			if want := smiths[tc.wantFrom:]; !slices.Equal(ids(second.Matches), want) || second.NextCursor != nil || second.MoreCount != 0 {
				t.Fatalf("second page = %v, want %v: the rows after the removed one, none repeated, none skipped", ids(second.Matches), want)
			}
		})
	}
}

func ownerSearchingForBoyd(t *testing.T) (c *cast, base, session string, stop func()) {
	t.Helper()
	c = newCast(t)
	c.seedPerson(t, person{Given: givenCamille, Family: familyBoyd})
	srv, session := c.serve(t, c.OwnerUID)
	return c, srv.URL, session, srv.Close
}

func TestSearchHandler_RefusesACursorThatIsNotOneItMinted(t *testing.T) {
	c, base, session, stop := ownerSearchingForBoyd(t)
	defer stop()
	for _, cursor := range []string{"!!not base64!!", "bm90LWEtY2xpZW50", "e30", "eyJvIjoic2VhcmNoIiwiayI6WyJ4Il0sImlkIjoiYSJ9", "eyJvIjoic2VhcmNoIiwiayI6WyJ0cnVlIiwieCIsIjEiLCJhIiwiYiJdLCJpZCI6ImEifQ"} {
		resp := authedJSON(t, session, http.MethodPost, base+"/api/practices/"+c.PracticeID+"/clients/search", client.SearchRequest{Name: familyBoyd, Cursor: cursor})
		reqtest.RequireStatus(t, resp, http.StatusBadRequest)
		if err := resp.Body.Close(); err != nil {
			t.Fatal(err)
		}
	}
}

func TestSearchHandler_PhoneIsFoundInAnyShapeItWasStoredOrTyped(t *testing.T) {
	c := newCast(t)
	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	created := c.createVia(t, srv.URL, session, client.CreateRequest{GivenName: givenDana, Phone: "(585) 555-0142"})
	legacy := c.seedPerson(t, person{Given: "Rosalind", Phone: "585-555-0133"})
	local := c.seedPerson(t, person{Given: "Local", Phone: phoneTail0100})

	for typed, want := range map[string]string{
		"585.555.0142":     created,
		"1 585 555 0142":   created,
		"+1 (585) 5550142": created,
		"5855550133":       legacy,
		"555 0100":         local,
	} {
		got := c.search(t, srv.URL, session, client.SearchRequest{Phone: typed})
		if len(got.Matches) != 1 || got.Matches[0].ID != want || !slices.Equal(got.Matches[0].Matched, []client.SearchBox{factPhone}) {
			t.Errorf("phone %q: matches = %+v, want only %s on the phone", typed, got.Matches, want)
		}
	}
}

func TestSearchHandler_ReturnsLiveClientsAndNeverAnErasedOrMergedOne(t *testing.T) {
	c := newCast(t)
	twin := person{Given: erasedClientName, DOB: sampleDOB, Email: "twin@example.com", Phone: "+15855550188"}
	live, erased, merged := c.seedPerson(t, twin), c.seedPerson(t, twin), c.seedPerson(t, twin)
	onlyErased := c.seedPerson(t, person{Given: "Colette", DOB: "1991-02-03", Email: "colette@example.com", Phone: "+15855550177"})
	// The other columns are left filled, so the read itself has to leave the erased rows out.
	if _, err := c.DB.Admin.ExecContext(t.Context(), `UPDATE clients SET erased_at = now(), erased_by_kind = 'system' WHERE id IN ($1, $2)`, erased, onlyErased); err != nil {
		t.Fatalf("erase: %v", err)
	}
	if _, err := c.DB.Admin.ExecContext(t.Context(), `UPDATE clients SET merged_into = $2, merged_at = now() WHERE id = $1`, merged, live); err != nil {
		t.Fatalf("merge: %v", err)
	}
	for _, reader := range []struct{ name, uid string }{{ownerRole, c.OwnerUID}, {adminRole, c.AdminUID}, {castEmployee, c.EmployeeUID}} {
		t.Run(reader.name, func(t *testing.T) {
			srv, session := c.serve(t, reader.uid)
			defer srv.Close()
			for _, req := range []client.SearchRequest{{Name: eventErased}, {Name: erasedClientName}, {DateOfBirth: twin.DOB}, {Email: twin.Email}, {Phone: twin.Phone}} {
				if got := c.search(t, srv.URL, session, req); !slices.Equal(ids(got.Matches), []string{live}) || got.MoreCount != 0 {
					t.Errorf("search %+v = %v and %d more, want the live Client only", req, ids(got.Matches), got.MoreCount)
				}
			}
			for _, req := range []client.SearchRequest{{Name: "Colette"}, {DateOfBirth: "1991-02-03"}, {Email: "colette@example.com"}, {Phone: "+15855550177"}} {
				if got := c.search(t, srv.URL, session, req); got.Matches == nil || len(got.Matches) != 0 || got.MoreCount != 0 {
					t.Errorf("search %+v = %v and %d more, want nobody", req, ids(got.Matches), got.MoreCount)
				}
			}
		})
	}
}

func TestSearchHandler_PagesStayFullAmongErasedClients(t *testing.T) {
	c := newCast(t)
	smiths := c.seedSmiths(t, 35)
	for i := 0; i < 30; i += 3 {
		if _, err := c.DB.Admin.ExecContext(t.Context(), `UPDATE clients SET erased_at = now(), erased_by_kind = 'system' WHERE id = $1`, smiths[i]); err != nil {
			t.Fatalf("erase: %v", err)
		}
	}
	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	first := c.search(t, srv.URL, session, client.SearchRequest{Name: querySmith})
	if len(first.Matches) != 20 || first.MoreCount != 5 || first.NextCursor == nil {
		t.Fatalf("first page = %d matches and %d more, want a full 20 and 5", len(first.Matches), first.MoreCount)
	}
	second := c.search(t, srv.URL, session, client.SearchRequest{Name: querySmith, Cursor: *first.NextCursor})
	if len(second.Matches) != 5 || second.MoreCount != 0 || second.NextCursor != nil {
		t.Fatalf("second page = %d matches and %d more, want the last 5", len(second.Matches), second.MoreCount)
	}
}

func TestSearchHandler_SaysTheLatestCareAndItsDoula(t *testing.T) {
	c := newCast(t)
	clientID, finished := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, "Reese", "reese@example.com", stateCompleted)
	open := seedEngagementForClient(t, c.DB, clientID, c.PracticeID, stateActive, kindPostpartum)
	testdb.SeedGrantedAttachment(t, c.DB, open, c.EmployeeID)
	testdb.SeedGrantedAttachment(t, c.DB, finished, c.OwnerID)
	none := testdb.SeedNamedClient(t, c.DB, c.PracticeID, "Reeve", "reeve@example.com")
	onlyFinished, onlyFinishedEngagement := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, "Reena", "reena@example.com", stateCompleted)
	for _, row := range []struct{ staff, reason string }{{c.OwnerID, "engagement_completed"}, {c.EmployeeID, "taken_off"}} {
		if _, err := c.DB.Admin.ExecContext(t.Context(),
			`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason)
			 VALUES ($1, $2, 'granted', $2, now(), $2, $3)`, onlyFinishedEngagement, row.staff, row.reason,
		); err != nil {
			t.Fatalf("seed ended attachment: %v", err)
		}
	}

	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	got := c.search(t, srv.URL, session, client.SearchRequest{Name: "ree"})
	byID := map[string]client.SearchMatch{}
	for _, m := range got.Matches {
		byID[m.ID] = m
	}
	care := byID[clientID].LatestCare
	if care == nil || care.Kind != kindPostpartum || care.State != stateActive || !slices.Equal(care.DoulaNames, []string{"Test Staff " + c.EmployeeUID}) {
		t.Fatalf("latest care = %+v, want the open postpartum with the employed Doula", care)
	}
	if len(byID[clientID].Engagements) != 2 {
		t.Fatalf("engagements = %+v, want the summaries kept", byID[clientID].Engagements)
	}
	if byID[none].LatestCare != nil {
		t.Fatalf("latest care = %+v, want none for a Client with no care", byID[none].LatestCare)
	}
	if end := byID[onlyFinished].LatestCare; end == nil || end.State != stateCompleted || !slices.Equal(end.DoulaNames, []string{"Test Staff " + c.OwnerUID}) {
		t.Fatalf("latest care = %+v, want the finished one with the Doula who held it at the end, not the one taken off", end)
	}
}

func TestSearchHandler_NamesEveryDoulaWhoHeldAnyOfHerCareAndTheWorkThatWaits(t *testing.T) {
	c := newCast(t)
	clientID, finished := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, "Nadine", "nadine@example.com", stateCompleted)
	open := seedEngagementForClient(t, c.DB, clientID, c.PracticeID, stateActive, kindPostpartum)
	testdb.SeedGrantedAttachment(t, c.DB, open, c.EmployeeID)
	for _, row := range []struct{ staff, engagement string }{{c.OwnerID, finished}, {c.EmployeeID, finished}} {
		if _, err := c.DB.Admin.ExecContext(t.Context(),
			`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason)
			 VALUES ($1, $2, 'granted', $2, now(), $2, 'engagement_completed')`, row.engagement, row.staff,
		); err != nil {
			t.Fatalf("seed ended attachment: %v", err)
		}
	}
	seedPendingRequest(t, c.DB, c.PracticeID, clientID, c.OwnerID, kindBirth)
	single, singleEngagement := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, "Nadia", "nadia@example.com", stateActive)
	testdb.SeedGrantedAttachment(t, c.DB, singleEngagement, c.OwnerID)

	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	got := c.search(t, srv.URL, session, client.SearchRequest{Name: "nadi"})
	byID := map[string]client.SearchMatch{}
	for _, m := range got.Matches {
		byID[m.ID] = m
	}
	want := []string{"Test Staff " + c.EmployeeUID, "Test Staff " + c.OwnerUID}
	if names := byID[clientID].CareDoulaNames; !slices.Equal(names, want) {
		t.Fatalf("care Doulas = %v, want %v: the latest care's first, each once", names, want)
	}
	if kinds := byID[clientID].WaitingRequestKinds; !slices.Equal(kinds, []engagementkind.Kind{kindBirth}) {
		t.Fatalf("waiting requests = %v, want the pending birth request", kinds)
	}
	if one := byID[single]; one.CareDoulaNames != nil || one.WaitingRequestKinds != nil {
		t.Fatalf("one piece of care with nothing waiting = %+v, want neither list set", one)
	}
}

func TestSearchHandler_AMatchCarriesOnlyWhatAResultLineShows(t *testing.T) {
	c := newCast(t)
	id := c.seedPerson(t, person{Given: givenCamille, Family: familyBoyd, Preferred: preferredMillie, DOB: sampleDOB, Email: "camille@example.com", Phone: "+15855550123"})
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`UPDATE clients SET address_line1 = '12 Elm St', address_locality = 'Rochester', field_values = '{"due":"soon"}'::jsonb WHERE id = $1`, id,
	); err != nil {
		t.Fatalf("seed address: %v", err)
	}
	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()

	resp := authedJSON(t, session, http.MethodPost, srv.URL+"/api/practices/"+c.PracticeID+"/clients/search", client.SearchRequest{Name: "Camille Boyd"})
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	got := reqtest.Decode[struct {
		Matches []map[string]any `json:"matches"`
	}](t, resp)
	if len(got.Matches) != 1 {
		t.Fatalf("matches = %v, want her alone", got.Matches)
	}
	for key := range strings.FieldsSeq("email phone dateOfBirth addressLine1 addressLine2 addressLocality addressRegion addressPostalCode fieldValues") {
		if _, has := got.Matches[0][key]; has {
			t.Errorf("match carries %q, which no result line shows", key)
		}
	}
	for key := range strings.FieldsSeq("id givenName familyName preferredName createdAt engagements matched") {
		if _, has := got.Matches[0][key]; !has {
			t.Errorf("match lacks %q, which a result line reads", key)
		}
	}
}

func TestSearchHandler_IgnoresAMalformedDateOfBirthAndNothingTyped(t *testing.T) {
	c, base, session, stop := ownerSearchingForBoyd(t)
	defer stop()
	if got := c.search(t, base, session, client.SearchRequest{Name: "nobody"}); got.Matches == nil || len(got.Matches) != 0 || got.MoreCount != 0 {
		t.Fatalf("got %+v, want an empty list and nothing more", got)
	}
	if got := c.search(t, base, session, client.SearchRequest{DateOfBirth: "not a date"}); len(got.Matches) != 0 {
		t.Fatalf("matches = %v, want none", ids(got.Matches))
	}
	if got := c.search(t, base, session, client.SearchRequest{Name: " , ", Phone: "ext"}); len(got.Matches) != 0 {
		t.Fatalf("matches = %v, want none for nothing to look for", ids(got.Matches))
	}
	if got := c.search(t, base, session, client.SearchRequest{Name: familyBoyd, DateOfBirth: "garbled"}); len(got.Matches) != 1 {
		t.Fatalf("matches = %v, want the name still found", ids(got.Matches))
	}
}

func TestSearchHandler_RefusesEveryContractorAndAdmitsEveryoneElse(t *testing.T) {
	c := newCast(t)
	c.seedPerson(t, person{Given: givenCamille, Family: familyBoyd})
	want := map[string]int{
		ownerRole: http.StatusOK, adminRole: http.StatusOK, castEmployee: http.StatusOK,
		castAttached: http.StatusForbidden, castUnattached: http.StatusForbidden,
	}
	for _, reader := range c.readers() {
		t.Run(reader.Name, func(t *testing.T) {
			srv, session := c.serve(t, reader.UID)
			defer srv.Close()
			resp := authedJSON(t, session, http.MethodPost, srv.URL+"/api/practices/"+c.PracticeID+"/clients/search", client.SearchRequest{Name: familyBoyd})
			defer resp.Body.Close()
			reqtest.RequireStatus(t, resp, want[reader.Name])
		})
	}
}

func (c *cast) createVia(t *testing.T, base, session string, req client.CreateRequest) string {
	t.Helper()
	resp := authedJSON(t, session, http.MethodPost, base+"/api/practices/"+c.PracticeID+"/clients", req)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusCreated)
	var id string
	if err := c.DB.Admin.QueryRowContext(t.Context(), `SELECT id FROM clients WHERE practice_id = $1 AND given_name = $2`, c.PracticeID, req.GivenName).Scan(&id); err != nil {
		t.Fatalf("read created: %v", err)
	}
	return id
}
