package client_test

import (
	"encoding/json/jsontext"
	"strings"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
)

func TestActivityHandler_ContractorReadKeepsAnUnreadableDiffUnreadable(t *testing.T) {
	c := newCast(t)
	f := c.seedStanding(t)
	testdb.SeedActivityWithDiff(t, c.DB, c.PracticeID, activity.SubjectClient, f.ClientID, eventUpdated, activity.StaffActor(c.OwnerID), jsontext.Value(`{"erased":true}`))

	_, page, _ := c.activityPage(t, c.AttachedUID, f.ClientID, "")
	var seen bool
	for _, entry := range page.Items {
		if entry.Event == eventUpdated {
			seen = true
			if !entry.Unreadable || len(entry.Changed) != 0 {
				t.Fatalf("entry = %+v, want it unreadable and naming no fact", entry)
			}
		}
	}
	if !seen {
		t.Fatal("Activity lost the unreadable event")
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
	if _, sent := raw["history"]; sent {
		t.Fatal("the detail read carries history, want it only on the Activity read")
	}

	_, page, body := c.activityPage(t, c.AttachedUID, f.ClientID, "")
	var events int
	for _, entry := range page.Items {
		if entry.Request == nil {
			events++
			continue
		}
		if entry.Request.EngagementID == nil || *entry.Request.EngagementID != f.Open {
			t.Errorf("Activity carries a request on %v, which she is not attached to", entry.Request.EngagementID)
		}
	}
	if strings.Contains(body, secretEmail) {
		t.Fatal("Activity carries the value an edit wrote: a contractor reads which facts changed, never their values")
	}
	if events == 0 {
		t.Fatal("Activity lost the events themselves: she still reads who changed what, and when")
	}
}
