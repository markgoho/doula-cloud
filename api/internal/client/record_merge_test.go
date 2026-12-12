package client_test

import (
	"encoding/json/v2"
	"fmt"
	"net/http"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func (c *cast) seedPair(t *testing.T, label string, collide bool) (source, other string) {
	t.Helper()
	sourceEmail, otherEmail := fmt.Sprintf("a-%s@example.com", label), fmt.Sprintf("b-%s@example.com", label)
	if collide {
		otherEmail = sourceEmail
	}
	source, sourceEngagement := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, "Aa"+label, sourceEmail, stateActive)
	other, otherEngagement := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, "Bb"+label, otherEmail, stateActive)
	for _, engagement := range []string{sourceEngagement, otherEngagement} {
		testdb.SeedGrantedAttachment(t, c.DB, engagement, c.AttachedID)
	}
	return source, other
}

func (c *cast) mergeStatus(t *testing.T, uid, source, other string) int {
	t.Helper()
	srv, session := c.serve(t, uid)
	defer srv.Close()
	resp := authedJSON(t, session, http.MethodPost, c.url(srv, "/clients/"+source+"/merge"), client.MergeRequest{GivenName: "Aa", OtherClientID: other})
	defer resp.Body.Close()
	return resp.StatusCode
}

func (c *cast) previewStatus(t *testing.T, uid, source, other string) (int, client.MergePreview) {
	t.Helper()
	srv, session := c.serve(t, uid)
	defer srv.Close()
	resp := authedGet(t, session, c.url(srv, "/clients/"+source+"/merge-preview?other="+other))
	defer resp.Body.Close()
	var out client.MergePreview
	if resp.StatusCode == http.StatusOK {
		out = reqtest.Decode[client.MergePreview](t, resp)
	}
	return resp.StatusCode, out
}

func TestMergeHandler_JoiningUnlinkedRecordsIsForAnOwnerOrAnAdminOnly(t *testing.T) {
	c := newCast(t)
	want := map[string]int{
		ownerRole: http.StatusOK, adminRole: http.StatusOK, castEmployee: http.StatusForbidden,
		castAttached: http.StatusForbidden, castUnattached: http.StatusNotFound,
	}
	for i, reader := range c.readers() {
		t.Run(reader.Name, func(t *testing.T) {
			source, other := c.seedPair(t, fmt.Sprintf("unlinked%d", i), false)
			if got := c.mergeStatus(t, reader.UID, source, other); got != want[reader.Name] {
				t.Fatalf("status = %d, want %d", got, want[reader.Name])
			}
		})
	}
}

func TestMergeHandler_AnyReaderWhoMayEditJoinsThePairHerOwnEditTurnedUp(t *testing.T) {
	c := newCast(t)
	want := map[string]int{
		ownerRole: http.StatusOK, adminRole: http.StatusOK, castEmployee: http.StatusOK,
		castAttached: http.StatusOK, castUnattached: http.StatusNotFound,
	}
	for i, reader := range c.readers() {
		t.Run(reader.Name, func(t *testing.T) {
			source, other := c.seedPair(t, fmt.Sprintf("linked%d", i), true)
			body := client.MergeRequest{GivenName: "Aa" + fmt.Sprintf("linked%d", i), Email: fmt.Sprintf("a-linked%d@example.com", i), OtherClientID: other}
			srv, session := c.serve(t, reader.UID)
			defer srv.Close()
			resp := authedJSON(t, session, http.MethodPost, c.url(srv, "/clients/"+source+"/merge"), body)
			defer resp.Body.Close()
			if resp.StatusCode != want[reader.Name] {
				t.Fatalf("status = %d, want %d", resp.StatusCode, want[reader.Name])
			}
		})
	}
}

func TestMergePreview_IsForAnOwnerOrAnAdminUnlessThePairIsLinked(t *testing.T) {
	c := newCast(t)
	unlinked := map[string]int{
		ownerRole: http.StatusOK, adminRole: http.StatusOK, castEmployee: http.StatusForbidden,
		castAttached: http.StatusForbidden, castUnattached: http.StatusNotFound,
	}
	linked := map[string]int{
		ownerRole: http.StatusOK, adminRole: http.StatusOK, castEmployee: http.StatusOK,
		castAttached: http.StatusOK, castUnattached: http.StatusNotFound,
	}
	source, other := c.seedPair(t, "prevunlinked", false)
	linkedSource, linkedOther := c.seedPair(t, "prevlinked", true)
	for _, reader := range c.readers() {
		t.Run(reader.Name, func(t *testing.T) {
			if got, _ := c.previewStatus(t, reader.UID, source, other); got != unlinked[reader.Name] {
				t.Errorf("unlinked pair: status = %d, want %d", got, unlinked[reader.Name])
			}
			if got, _ := c.previewStatus(t, reader.UID, linkedSource, linkedOther); got != linked[reader.Name] {
				t.Errorf("linked pair: status = %d, want %d", got, linked[reader.Name])
			}
		})
	}
}

func TestMergePreview_RefusesBadInputInTheMergesOwnWords(t *testing.T) {
	c := newCast(t)
	source, other := c.seedPair(t, "bad", true)
	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	for name, tc := range map[string]struct {
		query string
		want  int
	}{
		"no other":       {"", http.StatusBadRequest},
		"malformed":      {"?other=nope", http.StatusBadRequest},
		"itself":         {"?other=" + source, http.StatusConflict},
		"not a record":   {"?other=00000000-0000-0000-0000-000000000000", http.StatusNotFound},
		"another record": {"?other=" + other, http.StatusOK},
	} {
		resp := authedGet(t, session, c.url(srv, "/clients/"+source+"/merge-preview"+tc.query))
		_ = resp.Body.Close()
		if resp.StatusCode != tc.want {
			t.Errorf("%s: status = %d, want %d", name, resp.StatusCode, tc.want)
		}
	}
}

func TestMergePreview_SaysWhatTheMergeThenDoes(t *testing.T) {
	c := newCast(t)
	source, sourceEngagement := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, givenCamille, "camille@example.com", stateActive)
	other, _ := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, givenCamille, "millie@example.com", stateActive)
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`UPDATE clients SET created_at = '2020-01-01', phone = '+15855550142', address_locality = 'Rochester' WHERE id = $1`, source); err != nil {
		t.Fatalf("source: %v", err)
	}
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`UPDATE clients SET family_name = 'Boyd', address_locality = 'Brockport', field_values = '{"f1":"Dr. Joined"}' WHERE id = $1`, other); err != nil {
		t.Fatalf("other: %v", err)
	}
	seedEngagementForClient(t, c.DB, other, c.PracticeID, stateActive, kindPostpartum)
	seedPendingRequest(t, c.DB, c.PracticeID, other, c.OwnerID, kindBirth)
	seedPendingOutboxRow(t, c.DB, other)
	seedAcceptedPortalUser(t, c.DB, other)
	seedFieldTemplate(t, c.DB, c.PracticeID, `[{"id":"f1","label":"Doctor","type":"text","archived":false,"position":1}]`)
	_ = sourceEngagement

	status, preview := c.previewStatus(t, c.OwnerUID, source, other)
	if status != http.StatusOK {
		t.Fatalf("preview status = %d", status)
	}
	if preview.KeptClientID != source || preview.JoinedClientID != other || !preview.OpenRecordIsKept {
		t.Fatalf("preview kept %s joined %s open-is-kept %v, want the older, attached record kept", preview.KeptClientID, preview.JoinedClientID, preview.OpenRecordIsKept)
	}
	facts := map[string]client.MergeFact{}
	for _, f := range preview.Facts {
		facts[f.Key] = f
	}
	if f := facts[factLocality]; f.Value != cityRochester || f.From != fromKeptKey {
		t.Fatalf("addressLocality = %+v, want the kept record's value to stand", f)
	}
	if f := facts[factPhone]; f.Value != "+15855550142" || f.From != "kept" {
		t.Fatalf("phone = %+v, want the kept record's, joined holds none", f)
	}
	if f := facts["familyName"]; f.Value != familyBoyd || f.From != fromJoinedKey {
		t.Fatalf("familyName = %+v", f)
	}
	if f := facts[factDOB]; f.Value != "" || f.From != "" {
		t.Fatalf("dateOfBirth = %+v, want blank from neither", f)
	}
	if len(preview.Questions) != 1 || preview.Questions[0].Label != labelDoctor {
		t.Fatalf("questions = %+v, want the Practice's question", preview.Questions)
	}
	if preview.Moves.Engagements != 2 || preview.Moves.EngagementRequests != 1 || preview.Moves.PortalAccounts != 1 || preview.Moves.RevokedInvitations != 1 || !preview.WaitingInviteRevoked {
		t.Fatalf("moves = %+v waiting=%v", preview.Moves, preview.WaitingInviteRevoked)
	}

	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	detailResp := authedGet(t, session, c.url(srv, "/clients/"+source))
	defer detailResp.Body.Close()
	onFile := reqtest.Decode[client.DetailResponse](t, detailResp).Record
	resp := authedJSON(t, session, http.MethodPost, c.url(srv, "/clients/"+source+"/merge"), client.MergeRequest{Record: onFile, OtherClientID: other})
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusOK)
	merged := reqtest.Decode[client.MergeResponse](t, resp)
	if merged.ID != preview.KeptClientID || merged.MergedFrom != preview.JoinedClientID {
		t.Fatalf("merge kept %s joined %s, preview said %s and %s", merged.ID, merged.MergedFrom, preview.KeptClientID, preview.JoinedClientID)
	}
	if merged.Moved != preview.Moves {
		t.Fatalf("merge moved %+v, preview said %+v", merged.Moved, preview.Moves)
	}
	mergedFacts := map[string]string{
		"givenName": merged.GivenName, "familyName": merged.FamilyName, "preferredName": merged.PreferredName,
		factDOB: merged.DateOfBirth, "email": merged.Email, "phone": merged.Phone,
		"addressLine1": merged.AddressLine1, "addressLine2": merged.AddressLine2, "addressLocality": merged.AddressLocality,
		"addressRegion": merged.AddressRegion, "addressPostalCode": merged.AddressPostalCode,
	}
	if len(preview.Facts) != len(mergedFacts) {
		t.Fatalf("preview has %d facts, want %d", len(preview.Facts), len(mergedFacts))
	}
	for _, f := range preview.Facts {
		if got, ok := mergedFacts[f.Key]; !ok || got != f.Value {
			t.Errorf("%s: merge holds %q, preview said %q", f.Key, got, f.Value)
		}
	}
	var mergedAnswers map[string]string
	if err := json.Unmarshal(merged.FieldValues, &mergedAnswers); err != nil {
		t.Fatalf("merged answers: %v", err)
	}
	for _, q := range preview.Questions {
		var said string
		_ = json.Unmarshal(q.Value, &said)
		if mergedAnswers[q.FieldID] != said || q.From != fromJoinedKey {
			t.Errorf("%s: merge holds %q, preview said %q from %q", q.Label, mergedAnswers[q.FieldID], said, q.From)
		}
	}
}

func TestMergePreview_NamesTwoPendingRequestsOfOneKind(t *testing.T) {
	c := newCast(t)
	source, other := c.seedPair(t, "pending", true)
	seedPendingRequest(t, c.DB, c.PracticeID, source, c.OwnerID, kindBirth)
	seedPendingRequest(t, c.DB, c.PracticeID, other, c.OwnerID, kindBirth)
	status, preview := c.previewStatus(t, c.OwnerUID, source, other)
	if status != http.StatusOK || preview.PendingRequestKind != kindBirth {
		t.Fatalf("status %d pending %q, want 200 and birth", status, preview.PendingRequestKind)
	}
}

func TestMergePreview_SaysAKeptRecordsWaitingInviteIsWithdrawnWhenTheAddressChanges(t *testing.T) {
	c := newCast(t)
	source, _ := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, givenCamille, "", stateActive)
	other := testdb.SeedNamedClient(t, c.DB, c.PracticeID, givenCamille, "millie@example.com")
	seedPendingOutboxRow(t, c.DB, source)
	status, preview := c.previewStatus(t, c.OwnerUID, source, other)
	if status != http.StatusOK || !preview.OpenRecordIsKept || !preview.WaitingInviteRevoked || preview.Moves.RevokedInvitations != 0 {
		t.Fatalf("status %d preview %+v, want the open record's own invite withdrawn by the new address", status, preview)
	}
}
