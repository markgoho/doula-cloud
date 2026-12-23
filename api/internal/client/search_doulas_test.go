package client_test

import (
	"slices"
	"testing"

	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/testdb"
)

// TestSearchHandler_NamesTheDoulasTheClientRecordNames proves (#4231) that
// search and the Client record name the same Doulas on completed care.
func TestSearchHandler_NamesTheDoulasTheClientRecordNames(t *testing.T) {
	const firstEnd, secondEnd = "2026-03-01T15:00:00Z", "2026-04-01T15:00:00Z"
	for name, tc := range map[string]struct {
		seed      func(t *testing.T, c *cast, engagementID string)
		wantNamed bool
	}{
		"a Doula who held it when it completed": {func(t *testing.T, c *cast, id string) {
			t.Helper()
			c.endAttachment(t, id, c.EmployeeID, endedWithCompletion, firstEnd)
		}, true},
		"a Doula taken off before it completed": {func(t *testing.T, c *cast, id string) {
			t.Helper()
			c.endAttachment(t, id, c.EmployeeID, "taken_off", firstEnd)
		}, false},
		"a Doula who has left the Practice": {func(t *testing.T, c *cast, id string) {
			t.Helper()
			c.endAttachment(t, id, c.EmployeeID, endedWithCompletion, firstEnd)
			testdb.EndMembership(t, c.DB, c.PracticeID, c.EmployeeID, c.OwnerID)
		}, true},
		"a Doula who has left and deleted their login": {func(t *testing.T, c *cast, id string) {
			t.Helper()
			c.endAttachment(t, id, c.EmployeeID, endedWithCompletion, firstEnd)
			testdb.EndMembership(t, c.DB, c.PracticeID, c.EmployeeID, c.OwnerID)
			testdb.RedactDeletedLogin(t, c.DB, c.EmployeeID)
		}, false},
		"care completed twice": {func(t *testing.T, c *cast, id string) {
			t.Helper()
			c.endAttachment(t, id, c.EmployeeID, endedWithCompletion, firstEnd)
			c.endAttachment(t, id, c.EmployeeID, endedWithCompletion, secondEnd)
		}, true},
	} {
		t.Run(name, func(t *testing.T) {
			c := newCast(t)
			clientID, engagementID := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, "Reena", "reena@example.com", stateCompleted)
			tc.seed(t, c, engagementID)
			c.endAttachment(t, engagementID, c.OwnerID, endedWithCompletion, firstEnd)

			var record []string
			for _, d := range c.detailOf(t, c.OwnerUID, clientID).Engagements[0].Doulas {
				record = append(record, d.Name)
			}
			srv, session := c.serve(t, c.OwnerUID)
			defer srv.Close()
			got := c.search(t, srv.URL, session, client.SearchRequest{Name: "reena"})
			if len(got.Matches) != 1 || got.Matches[0].LatestCare == nil {
				t.Fatalf("matches = %+v, want the one Client with care", got.Matches)
			}
			names := got.Matches[0].LatestCare.DoulaNames
			t.Logf("search %v, record %v", names, record)
			if !slices.Equal(names, record) {
				t.Errorf("search names %v, the Client record %v", names, record)
			}
			if !slices.Contains(names, "Test Staff "+c.OwnerUID) || slices.Contains(names, "Test Staff "+c.EmployeeUID) != tc.wantNamed {
				t.Errorf("search names %v, want the Owner, and the other Doula: %v", names, tc.wantNamed)
			}
		})
	}
}
