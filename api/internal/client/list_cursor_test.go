package client_test

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/apierrtest"
	"doula-cloud/api/internal/client"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/pagecursortest"
	"doula-cloud/api/internal/testdb"
)

// TestListHandler_ACursorHoldsPHISoTheGETRefusesOne decodes the cursor every
// order gives, which holds a due date or a Client's name, and requires the GET
// to refuse it and the POST to take it (#4011).
func TestListHandler_ACursorHoldsPHISoTheGETRefusesOne(t *testing.T) {
	db := testdb.New(t)
	practiceID, _ := testdb.SeedStaffAtNewPractice(t, db, "staff-owner-cursor-url", []string{ownerRole}, "employee")
	const dueDate = "2027-05-04"
	for i := range 31 {
		_, engagementID := testdb.SeedEngagementInStatus(t, db, practiceID, fmt.Sprintf("Cursor %02d", i), "", "active")
		setDueDate(t, db, engagementID, dueDate)
	}
	srv, session := newServer(t, db, "staff-owner-cursor-url")
	defer srv.Close()

	due := pagecursor.TimeKey(time.Date(2027, 5, 4, 0, 0, 0, 0, time.UTC))
	for order, keys := range map[string]func(last client.ListItem) []string{
		"":            func(client.ListItem) []string { return []string{due} },
		orderName:     func(client.ListItem) []string { return []string{"cursor 29"} },
		orderNameDesc: func(client.ListItem) []string { return []string{"cursor 01"} },
		orderOwed:     func(client.ListItem) []string { return []string{"0", due} },
	} {
		t.Run("order="+order, func(t *testing.T) {
			first := readClients(t, srv.URL, session, practiceID, "?order="+order)
			last := first.Items[len(first.Items)-1]
			pagecursortest.RequireKeyed(t, first.NextCursor, pagecursor.Keyed{Order: order, Keys: keys(last), ID: last.ClientID})

			resp := authedGet(t, session, srv.URL+"/api/practices/"+practiceID+"/clients?order="+order+"&cursor="+*first.NextCursor)
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusBadRequest {
				t.Fatalf("GET with a cursor = %d, want 400", resp.StatusCode)
			}
			apierrtest.RequireCode(t, resp, apierr.CodeCursorInURL)

			second := listByNameResponse(t, srv.URL, session, practiceID, client.ListRequest{Order: order, Cursor: *first.NextCursor})
			if len(second.Items) != 1 || second.HasMore {
				t.Fatalf("second page = %d items, hasMore %v, want the last one", len(second.Items), second.HasMore)
			}
		})
	}

	overdue := readClients(t, srv.URL, session, practiceID, "?order="+orderOverdue)
	if status := listStatus(t, srv.URL, session, practiceID, "?order="+orderOverdue+"&cursor="+*overdue.NextCursor); status != http.StatusBadRequest {
		t.Errorf("GET order=overdue with a cursor = %d, want 400", status)
	}
	held, err := pagecursor.DecodeKeyed(*overdue.NextCursor, orderOverdue)
	if err != nil || len(held.Keys) != 2 || held.Keys[1] != due {
		t.Errorf("the overdue cursor holds %+v (%v), want the overdue day and the due date", held, err)
	}
}
