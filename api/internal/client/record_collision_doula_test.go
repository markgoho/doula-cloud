package client_test

import (
	"encoding/json/v2"
	"net/http"
	"slices"
	"testing"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

const (
	sharedEmail = "shared@example.com"
	givenWren   = "Wren"
)

func (c *cast) collide(t *testing.T, uid, editingID string, req client.EditRequest) client.EditConflict {
	t.Helper()
	srv, session := c.serve(t, uid)
	defer srv.Close()
	return requireEditConflict(t, session, c.url(srv, "/clients/"+editingID), req)
}

func requireEditConflict(t *testing.T, session, url string, req client.EditRequest) client.EditConflict {
	t.Helper()
	resp := authedJSON(t, session, http.MethodPut, url, req)
	defer resp.Body.Close()
	reqtest.RequireStatus(t, resp, http.StatusConflict)
	var out client.EditConflictResponse
	if err := json.UnmarshalRead(resp.Body, &out); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if out.Code != apierr.CodeConflict {
		t.Fatalf("code = %q, want %q", out.Code, apierr.CodeConflict)
	}
	return out.Conflict
}

func TestEditHandler_AMatchedRecordNamesEveryDoulaWhoHeldItsCare(t *testing.T) {
	c := newCast(t)
	other, finished := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, "Reese", sharedEmail, stateCompleted)
	open := seedEngagementForClient(t, c.DB, other, c.PracticeID, stateActive, kindPostpartum)
	testdb.SeedGrantedAttachment(t, c.DB, open, c.EmployeeID)
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_attachments (engagement_id, staff_id, origin, attached_by, ended_at, ended_by, ended_reason)
		 VALUES ($1, $2, 'granted', $2, now(), $2, 'engagement_completed')`, finished, c.OwnerID,
	); err != nil {
		t.Fatalf("seed ended attachment: %v", err)
	}
	single, singleEngagement := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, "Reena", "reena@example.com", stateActive)
	testdb.SeedGrantedAttachment(t, c.DB, singleEngagement, c.OwnerID)
	bare := seedClientFull(t, c.DB, c.PracticeID, "Reeve", "Osei", "reeve@example.com", "")
	editing := seedClientFull(t, c.DB, c.PracticeID, givenWren, testFletcher, "", "")
	typed := func(email string) client.EditRequest {
		return client.EditRequest{GivenName: givenWren, FamilyName: testFletcher, Email: email}
	}

	got := c.collide(t, c.OwnerUID, editing, typed(sharedEmail))
	if len(got.Matches) != 1 || got.Matches[0].ID != other {
		t.Fatalf("matches = %+v, want the one record sharing the email", got.Matches)
	}
	if want := []string{"Test Staff " + c.EmployeeUID, "Test Staff " + c.OwnerUID}; !slices.Equal(got.Matches[0].CareDoulaNames, want) {
		t.Fatalf("care Doulas = %v, want %v: the latest care's first, each once", got.Matches[0].CareDoulaNames, want)
	}

	one := c.collide(t, c.OwnerUID, editing, typed("reena@example.com"))
	if len(one.Matches) != 1 || one.Matches[0].ID != single || !slices.Equal(one.Matches[0].CareDoulaNames, []string{"Test Staff " + c.OwnerUID}) {
		t.Fatalf("matches = %+v, want the single piece of care's Doula named too", one.Matches)
	}

	none := c.collide(t, c.OwnerUID, editing, typed("reeve@example.com"))
	if len(none.Matches) != 1 || none.Matches[0].ID != bare || none.Matches[0].CareDoulaNames != nil {
		t.Fatalf("matches = %+v, want no Doula names for a record with no care", none.Matches)
	}
}

func TestEditHandler_ASubstitutionStopNamesTheMatchedRecordsDoula(t *testing.T) {
	c := newCast(t)
	_, engagement := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, testNadia, "nadia@example.com", stateActive)
	testdb.SeedGrantedAttachment(t, c.DB, engagement, c.EmployeeID)
	if _, err := c.DB.Admin.ExecContext(t.Context(), `UPDATE clients SET family_name = $2 WHERE practice_id = $1 AND given_name = $3`, c.PracticeID, testHaddad, testNadia); err != nil {
		t.Fatalf("set family name: %v", err)
	}
	editing := seedClientFull(t, c.DB, c.PracticeID, "Sarah", "Beck", "", "")

	got := c.collide(t, c.OwnerUID, editing, client.EditRequest{GivenName: testNadia, FamilyName: testHaddad})
	if !got.Substitution || len(got.Matches) != 1 || !slices.Equal(got.Matches[0].CareDoulaNames, []string{"Test Staff " + c.EmployeeUID}) {
		t.Fatalf("response = %+v, want the substitution stop to name the matched record's Doula", got)
	}
}

func TestEditHandler_AContractorIsNotToldWhoCaresForAnotherRecord(t *testing.T) {
	c := newCast(t)
	other, engagement := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, "Reese", sharedEmail, stateActive)
	testdb.SeedGrantedAttachment(t, c.DB, engagement, c.EmployeeID)
	editing, mine := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, givenWren, "wren@example.com", stateActive)
	testdb.SeedGrantedAttachment(t, c.DB, mine, c.AttachedID)

	got := c.collide(t, c.AttachedUID, editing, client.EditRequest{GivenName: givenWren, Email: sharedEmail})
	if len(got.Matches) != 1 || got.Matches[0].ID != other || got.Matches[0].CareDoulaNames != nil {
		t.Fatalf("matches = %+v, want the match without its Doulas: a contractor may not search or list Clients she is not attached to", got.Matches)
	}
}
