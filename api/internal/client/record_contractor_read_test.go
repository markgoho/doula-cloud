package client_test

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"strings"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestDetailHandler_ContractorReadKeepsAnUnreadableDiffUnreadable(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	testdb.SeedActivityWithDiff(t, c.DB, c.PracticeID, activity.SubjectClient, f.ClientID, eventUpdated, activity.StaffActor(c.OwnerID), jsontext.Value(`{"erased":true}`))

	raw := c.rawDetail(t, c.AttachedUID, f.ClientID)
	history, _ := raw["history"].([]any)
	var seen bool
	for _, entry := range history {
		row, _ := entry.(map[string]any)
		if event, ok := row["clientEvent"].(map[string]any); ok && event["eventType"] == eventUpdated {
			seen = true
			if diff, _ := event["diff"].(map[string]any); diff["erased"] != true || len(diff) != 1 {
				t.Fatalf("diff = %v, want only the erased marker", event["diff"])
			}
		}
	}
	if !seen {
		t.Fatal("history lost the unreadable event")
	}
}

const secretEmail = "after-the-edit@example.com"

var moneyWords = []string{orderOwed, "overdue", "cents", "amount", "invoice", "fee", "price", "paid", "balance"}

func moneyKeys(node any, path string) []string {
	var found []string
	switch v := node.(type) {
	case map[string]any:
		for key, child := range v {
			lower := strings.ToLower(key)
			for _, word := range moneyWords {
				if strings.Contains(lower, word) {
					found = append(found, path+"."+key)
					break
				}
			}
			found = append(found, moneyKeys(child, path+"."+key)...)
		}
	case []any:
		for _, child := range v {
			found = append(found, moneyKeys(child, path+"[]")...)
		}
	}
	return found
}

func (c *cast) rawDetail(t *testing.T, uid, clientID string) map[string]any {
	t.Helper()
	return readDetail(t, c, uid, clientID, reqtest.Decode[map[string]any])
}

func TestDetailHandler_ContractorReadCarriesNoMoneyUnderAnyKeyAndAHistoryShapedForHer(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	c.editVia(t, c.OwnerUID, f.ClientID, client.Record{GivenName: givenCamille, FamilyName: familyBoyd, Email: secretEmail})
	seedPendingRequest(t, c.DB, c.PracticeID, f.ClientID, c.OwnerID, kindBirth)
	if _, err := c.DB.Admin.ExecContext(t.Context(),
		`INSERT INTO engagement_requests (practice_id, client_id, kind, requested_by, state, decided_by, decided_at, engagement_id)
		 VALUES ($1, $2, 'birth', $3, 'approved', $3, now(), $4), ($1, $2, 'postpartum', $3, 'approved', $3, now(), $5)`,
		c.PracticeID, f.ClientID, c.OwnerID, f.Open, f.Finished); err != nil {
		t.Fatalf("seed approved: %v", err)
	}

	raw := c.rawDetail(t, c.AttachedUID, f.ClientID)

	if keys := moneyKeys(raw, ""); len(keys) != 0 {
		t.Fatalf("a contractor's read carries money-named keys: %v", keys)
	}

	history, _ := raw["history"].([]any)
	for _, entry := range history {
		row, _ := entry.(map[string]any)
		request, isRequest := row["engagementRequest"].(map[string]any)
		if !isRequest {
			continue
		}
		if request["engagementId"] != f.Open {
			t.Errorf("history carries a request on %v, which she is not attached to", request["engagementId"])
		}
	}
	if encoded, _ := json.Marshal(history); strings.Contains(string(encoded), secretEmail) {
		t.Fatal("history carries the value an edit wrote: a contractor reads which facts changed, never their values")
	}
	var events int
	for _, entry := range history {
		row, _ := entry.(map[string]any)
		if event, ok := row["clientEvent"].(map[string]any); ok {
			events++
			if diff, isMap := event["diff"].(map[string]any); isMap {
				for _, value := range diff {
					if _, nested := value.(map[string]any); nested {
						t.Errorf("event diff %v carries before/after values", diff)
					}
				}
			}
		}
	}
	if events == 0 {
		t.Fatal("history lost the events themselves: she still reads who changed what, and when")
	}
}
