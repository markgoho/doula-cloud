package client_test

import (
	"slices"
	"testing"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/testdb"
)

func staffNamed(uid string) string { return "Test Staff " + uid }

func bothNamed(c *cast) []string { return []string{staffNamed(c.EmployeeUID), staffNamed(c.OwnerUID)} }

// TestSearchHandler_NamesTheDoulasTheClientRecordNames proves (#4231) that
// search and the Client record name the same Doulas on completed care.
func TestSearchHandler_NamesTheDoulasTheClientRecordNames(t *testing.T) {
	const firstEnd, secondEnd = "2026-03-01T15:00:00Z", "2026-04-01T15:00:00Z"
	for name, tc := range map[string]struct {
		seed func(t *testing.T, c *cast, engagementID string)
		want func(c *cast) []string
	}{
		"a Doula who held it when it completed": {func(t *testing.T, c *cast, id string) {
			t.Helper()
			c.endAttachment(t, id, c.EmployeeID, endedWithCompletion, firstEnd)
		}, bothNamed},
		"a Doula taken off before it completed": {func(t *testing.T, c *cast, id string) {
			t.Helper()
			c.endAttachment(t, id, c.EmployeeID, "taken_off", firstEnd)
		}, func(c *cast) []string { return []string{staffNamed(c.OwnerUID)} }},
		"a Doula who has left the Practice": {func(t *testing.T, c *cast, id string) {
			t.Helper()
			c.endAttachment(t, id, c.EmployeeID, endedWithCompletion, firstEnd)
			testdb.EndMembership(t, c.DB, c.PracticeID, c.EmployeeID, c.OwnerID)
		}, bothNamed},
		"a Doula who has left and deleted their login": {func(t *testing.T, c *cast, id string) {
			t.Helper()
			c.endAttachment(t, id, c.EmployeeID, endedWithCompletion, firstEnd)
			testdb.EndMembership(t, c.DB, c.PracticeID, c.EmployeeID, c.OwnerID)
			testdb.RedactDeletedLogin(t, c.DB, c.EmployeeID)
		}, func(c *cast) []string { return []string{staffNamed(c.OwnerUID), activity.DepartedStaffName} }},
		"care completed twice": {func(t *testing.T, c *cast, id string) {
			t.Helper()
			c.endAttachment(t, id, c.EmployeeID, endedWithCompletion, firstEnd)
			c.endAttachment(t, id, c.EmployeeID, endedWithCompletion, secondEnd)
		}, bothNamed},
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
			if !slices.Equal(names, record) {
				t.Errorf("search names %v, the Client record %v", names, record)
			}
			if want := tc.want(c); !slices.Equal(names, want) {
				t.Errorf("search names %v, want %v", names, want)
			}
		})
	}
}

// TestSearchHandler_CountsFormerColleaguesByPersonAcrossCare proves (#4259)
// that two Doulas who read as the same words stay two, and one on both pieces
// of care stays one.
func TestSearchHandler_CountsFormerColleaguesByPersonAcrossCare(t *testing.T) {
	const ended = "2026-03-01T15:00:00Z"
	c := newCast(t)
	clientID, first := testdb.SeedEngagementInStatus(t, c.DB, c.PracticeID, "Reena", "reena@example.com", stateCompleted)
	second := seedEngagementForClient(t, c.DB, clientID, c.PracticeID, stateCompleted, kindPostpartum)
	c.endAttachment(t, first, c.EmployeeID, endedWithCompletion, ended)
	c.endAttachment(t, second, c.EmployeeID, endedWithCompletion, ended)
	c.endAttachment(t, second, c.AttachedID, endedWithCompletion, ended)
	for _, gone := range []string{c.EmployeeID, c.AttachedID} {
		testdb.EndMembership(t, c.DB, c.PracticeID, gone, c.OwnerID)
		testdb.RedactDeletedLogin(t, c.DB, gone)
	}

	srv, session := c.serve(t, c.OwnerUID)
	defer srv.Close()
	got := c.search(t, srv.URL, session, client.SearchRequest{Name: "reena"}).Matches[0].CareDoulaNames
	if want := []string{activity.DepartedStaffName, activity.DepartedStaffName}; !slices.Equal(got, want) {
		t.Fatalf("care Doulas = %v, want %v", got, want)
	}
}
